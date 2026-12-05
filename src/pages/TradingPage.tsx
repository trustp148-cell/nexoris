import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { newRecordId, useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { db } from '../lib/firebase';
import { uploadUserFile } from '../lib/api';
import { addDecimal, computeBaseAmount, subDecimal } from '../engines/finance';
import {
  calculateTradePnl,
  computeTradingAnalytics,
  evaluatePropAccountHealth,
  getDefaultInstrumentSpec,
  type AssetCategory,
  type TradeDirection,
} from '../engines/trading';
import { getUserLocalDateString } from '../engines/habits';
import type {
  FinancialAccountItem,
  TradeItem,
  TradingAccountItem,
  TradingCashflowItem,
} from '../types/nexoris';

export const TradingPage: React.FC = () => {
  const { user, timezone, baseCurrency } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: accounts, createItem: createTradingAccount, updateItem: updateTradingAccount } =
    useUserCollection<TradingAccountItem>('tradingAccounts', 100);
  const { items: trades, createItem: createTrade } = useUserCollection<TradeItem>('trades', 500);
  const { items: cashflows } = useUserCollection<TradingCashflowItem>('tradingCashflows', 200);
  const { items: finAccounts } = useUserCollection<FinancialAccountItem>('financialAccounts', 100);

  const [tab, setTab] = useState<'dashboard' | 'live' | 'prop' | 'journal' | 'analytics'>('dashboard');
  const [selectedAnalyticsCurrency, setSelectedAnalyticsCurrency] = useState('');
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [closeTradeTarget, setCloseTradeTarget] = useState<TradeItem | null>(null);
  const [cashflowModalOpen, setCashflowModalOpen] = useState(false);

  // Account Form
  const [accName, setAccName] = useState('');
  const [accMode, setAccMode] = useState<'live' | 'prop_firm'>('live');
  const [broker, setBroker] = useState('');
  const [accCurrency, setAccCurrency] = useState('USD');
  const [startingBalance, setStartingBalance] = useState('10000');
  const [propFirmName, setPropFirmName] = useState('');
  const [propStage, setPropStage] = useState<'challenge' | 'passed' | 'funded' | 'breached'>('challenge');
  const [dailyLossLimit, setDailyLossLimit] = useState('500');
  const [maxOverallLoss, setMaxOverallLoss] = useState('1000');
  const [profitTarget, setProfitTarget] = useState('800');

  // Trade Form
  const [trAccountId, setTrAccountId] = useState('');
  const [assetCategory, setAssetCategory] = useState<AssetCategory>('forex');
  const [pair, setPair] = useState('EURUSD');
  const [direction, setDirection] = useState<TradeDirection>('buy');
  const [entryPrice, setEntryPrice] = useState('');
  const [exitPrice, setExitPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [positionSize, setPositionSize] = useState('0.10');
  const [quoteToAccountRateInput, setQuoteToAccountRateInput] = useState('');
  const [commission, setCommission] = useState('0');
  const [swap, setSwap] = useState('0');
  const [otherFees, setOtherFees] = useState('0');
  const [strategy, setStrategy] = useState('Price Action');
  const [notes, setNotes] = useState('');
  const [screenshots, setScreenshots] = useState<string[]>([]);

  // Partial/Full Close state
  const [closeExitPrice, setCloseExitPrice] = useState('');
  const [closeSize, setCloseSize] = useState('');

  // Cashflow / Withdrawal->Finance Sync Form
  const [cfAccountId, setCfAccountId] = useState('');
  const [cfType, setCfType] = useState<'deposit' | 'withdrawal' | 'fee'>('withdrawal');
  const [cfAmount, setCfAmount] = useState('');
  const [cfFinAccountId, setCfFinAccountId] = useState('');
  const [cfFinanceFxRate, setCfFinanceFxRate] = useState('');

  // Never add P/L or starting capital across different account currencies.
  // Analytics are scoped to one currency and can be switched when accounts differ.
  const analyticsCurrencies = useMemo(
    () => Array.from(new Set(accounts.map((account) => account.currency.toUpperCase()))).sort(),
    [accounts],
  );
  const analyticsCurrency = analyticsCurrencies.includes(selectedAnalyticsCurrency)
    ? selectedAnalyticsCurrency
    : analyticsCurrencies[0] || 'USD';
  const analytics = useMemo(() => {
    const accountIds = new Set(
      accounts
        .filter((account) => account.currency.toUpperCase() === analyticsCurrency)
        .map((account) => account.id),
    );
    const currencyTrades = trades.filter((trade) => accountIds.has(trade.tradingAccountId));
    const startCap = accounts
      .filter((account) => account.currency.toUpperCase() === analyticsCurrency)
      .reduce((sum, account) => sum + Number(account.startingBalance || 0), 0);
    return computeTradingAnalytics(currencyTrades, startCap.toFixed(2));
  }, [trades, accounts, analyticsCurrency]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const start = Number(startingBalance || 0).toFixed(2);
    await createTradingAccount(
      {
        name: accName.trim(),
        accountMode: accMode,
        broker: broker.trim() || 'Broker',
        currency: accCurrency.toUpperCase(),
        startingBalance: start,
        currentBalance: start,
        currentEquity: start,
        propFirmName: accMode === 'prop_firm' ? propFirmName.trim() : undefined,
        propStage: accMode === 'prop_firm' ? propStage : undefined,
        dailyLossLimit: accMode === 'prop_firm' ? dailyLossLimit : undefined,
        maxOverallLoss: accMode === 'prop_firm' ? maxOverallLoss : undefined,
        profitTarget: accMode === 'prop_firm' ? profitTarget : undefined,
        highWaterMark: start,
        currentDrawdown: '0.00',
        status: 'active',
      },
      { module: 'trading', action: 'account_created', summary: `Created trading account: ${accName.trim()}` },
    );
    setAccName('');
    setAccModalOpen(false);
  };

  const handleCreateTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const acc = accounts.find((a) => a.id === (trAccountId || accounts[0]?.id));
    if (!acc) return;

    const spec = getDefaultInstrumentSpec(pair, assetCategory);
    const quoteRate = Number(quoteToAccountRateInput);
    if (!Number.isFinite(quoteRate) || quoteRate <= 0) {
      window.alert('Enter a valid quote-currency to account-currency conversion rate greater than zero.');
      return;
    }
    const isClosed = Boolean(exitPrice.trim());
    let realizedPnl = '0.00';
    let outcome: TradeItem['outcome'] = 'open';
    if (isClosed) {
      const calc = calculateTradePnl({
        assetCategory,
        direction,
        entryPrice,
        exitPrice,
        positionSize,
        contractSize: spec.contractSize,
        quoteToAccountRate: quoteToAccountRateInput,
        commission,
        swap,
        otherFees,
      });
      realizedPnl = calc.netPnl;
      outcome = calc.outcome;
    }

    const tradeId = await createTrade(
      {
        tradingAccountId: acc.id,
        pair: spec.pair,
        assetCategory,
        direction,
        status: isClosed ? 'closed' : 'open',
        entryPrice,
        exitPrice: isClosed ? exitPrice : undefined,
        stopLoss: stopLoss || undefined,
        takeProfit: takeProfit || undefined,
        positionSize,
        remainingSize: isClosed ? '0' : positionSize,
        contractSize: spec.contractSize,
        quoteToAccountRate: quoteToAccountRateInput,
        commission: commission || '0',
        swap: swap || '0',
        otherFees: otherFees || '0',
        realizedPnl,
        unrealizedPnl: '0',
        strategy: strategy.trim() || undefined,
        outcome,
        openedAt: new Date().toISOString(),
        closedAt: isClosed ? new Date().toISOString() : undefined,
        notes: notes.trim() || undefined,
        screenshots,
      },
      { module: 'trading', action: 'trade_logged', summary: `Logged ${spec.pair} ${direction}` },
    );

    if (isClosed && tradeId) {
      const nextBal = addDecimal(acc.currentBalance, realizedPnl);
      const nextHwm =
        Number(nextBal) > Number(acc.highWaterMark || acc.startingBalance)
          ? nextBal
          : acc.highWaterMark || acc.startingBalance;
      await updateTradingAccount(acc.id, {
        currentBalance: Number(nextBal).toFixed(2),
        currentEquity: Number(nextBal).toFixed(2),
        highWaterMark: Number(nextHwm).toFixed(2),
      });
    }

    setEntryPrice('');
    setExitPrice('');
    setNotes('');
    setScreenshots([]);
    setTradeModalOpen(false);
  };

  const handlePartialOrFullClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !closeTradeTarget) return;
    const acc = accounts.find((a) => a.id === closeTradeTarget.tradingAccountId);
    if (!acc) return;

    const qty = Number(closeSize);
    const rem = Number(closeTradeTarget.remainingSize);
    const originalSize = Number(closeTradeTarget.positionSize);
    const exit = Number(closeExitPrice);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rem) || rem <= 0 ||
        !Number.isFinite(originalSize) || originalSize <= 0 ||
        qty > rem + 1e-10 || !Number.isFinite(exit) || exit <= 0) {
      window.alert('Enter a valid close size and exit price. Close size must be greater than zero and cannot exceed the remaining position.');
      return;
    }
    const closedSize = Math.min(rem, qty).toString();
    const nextRemaining = Math.max(0, rem - Number(closedSize));

    // Allocate stored trade costs in proportion to the size closed so partial exits
    // do not silently omit commission, swap, or other fees.
    const closeFraction = Number(closedSize) / originalSize;
    const allocatedFee = (value?: string) => (Number(value || 0) * closeFraction).toFixed(8);
    const calc = calculateTradePnl({
      assetCategory: closeTradeTarget.assetCategory,
      direction: closeTradeTarget.direction,
      entryPrice: closeTradeTarget.entryPrice,
      exitPrice: closeExitPrice,
      positionSize: closedSize,
      contractSize: closeTradeTarget.contractSize,
      quoteToAccountRate: closeTradeTarget.quoteToAccountRate,
      commission: allocatedFee(closeTradeTarget.commission),
      swap: allocatedFee(closeTradeTarget.swap),
      otherFees: allocatedFee(closeTradeTarget.otherFees),
    });

    const newRealizedTotal = addDecimal(closeTradeTarget.realizedPnl, calc.netPnl);
    const isFullyClosed = nextRemaining <= 0.000001;
    const outcome: TradeItem['outcome'] = !isFullyClosed
      ? 'open'
      : Number(newRealizedTotal) > 0
        ? 'win'
        : Number(newRealizedTotal) < 0
          ? 'loss'
          : 'breakeven';

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid, 'trades', closeTradeTarget.id), {
      status: isFullyClosed ? 'closed' : 'partially_closed',
      exitPrice: closeExitPrice,
      remainingSize: nextRemaining.toString(),
      realizedPnl: newRealizedTotal,
      outcome,
      closedAt: isFullyClosed ? new Date().toISOString() : undefined,
      partialCloses: [
        ...(closeTradeTarget.partialCloses ?? []),
        {
          closedSize,
          exitPrice: closeExitPrice,
          realizedPnl: calc.netPnl,
          closedAt: new Date().toISOString(),
        },
      ],
      updatedAt: serverTimestamp(),
    });
    const nextBal = addDecimal(acc.currentBalance, calc.netPnl);
    const nextHighWaterMark =
      Number(nextBal) > Number(acc.highWaterMark || acc.startingBalance)
        ? nextBal
        : acc.highWaterMark || acc.startingBalance;
    batch.update(doc(db, 'users', user.uid, 'tradingAccounts', acc.id), {
      currentBalance: Number(nextBal).toFixed(2),
      currentEquity: Number(nextBal).toFixed(2),
      highWaterMark: Number(nextHighWaterMark).toFixed(2),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    setCloseTradeTarget(null);
    setCloseExitPrice('');
    setCloseSize('');
  };

  const handleCashflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trAcc = accounts.find((a) => a.id === (cfAccountId || accounts[0]?.id));
    if (!trAcc) return;

    const amountValue = Number(cfAmount);
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      window.alert('Enter a cashflow amount greater than zero.');
      return;
    }

    const cfId = newRecordId();
    const linkedFinAcc =
      cfType === 'withdrawal' && cfFinAccountId
        ? finAccounts.find((fa) => fa.id === cfFinAccountId)
        : undefined;

    if (linkedFinAcc && linkedFinAcc.currency !== trAcc.currency) {
      window.alert('The selected Finance account uses a different currency. Choose an account in the trading account currency or record the payout without linking it.');
      return;
    }
    const financeFxRate = linkedFinAcc
      ? linkedFinAcc.currency === baseCurrency && !cfFinanceFxRate.trim()
        ? '1'
        : cfFinanceFxRate.trim()
      : '1';
    if (linkedFinAcc && (!Number.isFinite(Number(financeFxRate)) || Number(financeFxRate) <= 0)) {
      window.alert(`Enter a valid ${linkedFinAcc.currency} to ${baseCurrency} conversion rate.`);
      return;
    }

    const batch = writeBatch(db);
    let linkedTxId: string | undefined;

    if (linkedFinAcc) {
      linkedTxId = newRecordId();
      batch.set(doc(db, 'users', user.uid, 'transactions', linkedTxId), {
        userId: user.uid,
        accountId: linkedFinAcc.id,
        txType: 'income',
        title: `Trading Payout: ${trAcc.name}`,
        sourceOrPayee: trAcc.broker,
        category: 'Trading Profit',
        amount: Number(cfAmount).toFixed(2),
        currency: linkedFinAcc.currency,
        exchangeRateToBase: financeFxRate,
        baseAmount: computeBaseAmount(Number(cfAmount).toFixed(2), financeFxRate),
        txDate: todayYmd,
        isInternalTransfer: false,
        linkedTradingWithdrawalId: cfId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid, 'financialAccounts', linkedFinAcc.id), {
        currentBalance: addDecimal(linkedFinAcc.currentBalance, cfAmount),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'users', user.uid, 'tradingCashflows', cfId), {
      userId: user.uid,
      tradingAccountId: trAcc.id,
      flowType: cfType,
      amount: Number(cfAmount).toFixed(2),
      currency: trAcc.currency,
      financeAccountId: linkedFinAcc?.id,
      linkedFinanceTxId: linkedTxId,
      recordedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });

    const nextTrBal =
      cfType === 'deposit'
        ? addDecimal(trAcc.currentBalance, cfAmount)
        : subDecimal(trAcc.currentBalance, cfAmount);
    batch.update(doc(db, 'users', user.uid, 'tradingAccounts', trAcc.id), {
      currentBalance: Number(nextTrBal).toFixed(2),
      currentEquity: Number(nextTrBal).toFixed(2),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    setCfAmount('');
    setCashflowModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Trading Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Live & Prop Firm accounts · Forex, Gold & Crypto P/L engine · Payouts linked to Finance.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAccModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Trading Account
          </button>
          <button
            type="button"
            disabled={accounts.length === 0}
            onClick={() => setCashflowModalOpen(true)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
          >
            Deposit / Payout
          </button>
          <button
            type="button"
            disabled={accounts.length === 0}
            onClick={() => setTradeModalOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Trade
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
        {(
          [
            { id: 'dashboard', label: 'Dashboard' },
            { id: 'live', label: 'Live Accounts' },
            { id: 'prop', label: 'Prop Firm Accounts' },
            { id: 'journal', label: 'Trade Journal' },
            { id: 'analytics', label: 'Analytics' },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === tb.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {analyticsCurrencies.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="trading-analytics-currency" className="font-medium text-slate-500">
            Analytics currency
          </label>
          <select
            id="trading-analytics-currency"
            value={analyticsCurrency}
            onChange={(e) => setSelectedAnalyticsCurrency(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {analyticsCurrencies.map((currency) => (
              <option key={currency} value={currency}>{currency}</option>
            ))}
          </select>
        </div>
      )}

      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: `Net Realized P/L (${analyticsCurrency})`, val: analytics.netRealizedPnl },
              { label: 'Win Rate', val: `${analytics.winRatePct}%` },
              { label: 'Profit Factor', val: String(analytics.profitFactor) },
              { label: 'Avg R:R', val: `${analytics.averageRR}R` },
              { label: `Max Drawdown (${analyticsCurrency})`, val: `${analytics.maxDrawdownPct}%` },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="mt-1 text-xl font-display font-bold tabular-nums">{k.val}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Recent Cashflows & Finance Payouts</h2>
            {cashflows.length === 0 ? (
              <p className="text-sm text-slate-500">No deposits or withdrawals recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cashflows.map((cf) => (
                  <div key={cf.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold uppercase">{cf.flowType}</span> · {cf.recordedAt.slice(0, 10)}
                      {cf.linkedFinanceTxId ? ' · Synced to Finance Income' : ''}
                    </div>
                    <div className="font-mono font-semibold tabular-nums">
                      {cf.currency} {cf.amount}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {(tab === 'live' || tab === 'prop') && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts
            .filter((a) => (tab === 'live' ? a.accountMode === 'live' : a.accountMode === 'prop_firm'))
            .map((acc) => {
              const health =
                acc.accountMode === 'prop_firm'
                  ? evaluatePropAccountHealth({
                      startingBalance: acc.startingBalance,
                      currentBalance: acc.currentBalance,
                      highWaterMark: acc.highWaterMark || acc.startingBalance,
                      dailyLossLimit: acc.dailyLossLimit || '0',
                      maxOverallLoss: acc.maxOverallLoss || '0',
                      profitTarget: acc.profitTarget || '0',
                    })
                  : null;
              return (
                <div
                  key={acc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs text-slate-500">
                        {acc.broker} {acc.propFirmName ? `· ${acc.propFirmName}` : ''} · {acc.status}
                      </div>
                      <h3 className="text-base font-semibold">{acc.name}</h3>
                    </div>
                    {acc.accountMode === 'prop_firm' && (
                      <select
                        value={acc.propStage || 'challenge'}
                        onChange={(e) =>
                          void updateTradingAccount(acc.id, {
                            propStage: e.target.value as TradingAccountItem['propStage'],
                            status: e.target.value === 'breached' ? 'breached' : 'active',
                          })
                        }
                        className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="challenge">Challenge</option>
                        <option value="passed">Passed</option>
                        <option value="funded">Funded</option>
                        <option value="breached">Breached</option>
                      </select>
                    )}
                  </div>

                  <div className="text-2xl font-display font-bold tabular-nums">
                    {acc.currency} {acc.currentBalance}
                  </div>

                  {health && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div className="flex justify-between tabular-nums">
                        <span>Profit Target Progress</span>
                        <span>{health.targetProgressPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-600" style={{ width: `${health.targetProgressPct}%` }} />
                      </div>
                      <div className="flex justify-between text-slate-500 tabular-nums">
                        <span>Drawdown: {acc.currency} {health.currentDrawdown}</span>
                        <span>Max Limit: {acc.currency} {acc.maxOverallLoss || '0'}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {tab === 'journal' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {trades.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No trades logged yet.</p>
          ) : (
            trades.map((tr) => (
              <div key={tr.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">
                    {tr.pair} · {tr.direction.toUpperCase()} · {tr.assetCategory}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    Entry {tr.entryPrice} {tr.exitPrice ? `→ Exit ${tr.exitPrice}` : ''} · Size{' '}
                    {tr.positionSize} (Rem {tr.remainingSize}) · {tr.status} ·{' '}
                    {tr.strategy || 'Discretionary'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-sm font-mono font-semibold tabular-nums ${
                      Number(tr.realizedPnl) > 0
                        ? 'text-emerald-600'
                        : Number(tr.realizedPnl) < 0
                          ? 'text-rose-600'
                          : ''
                    }`}
                  >
                    {tr.realizedPnl}
                  </span>
                  {tr.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCloseTradeTarget(tr);
                        setCloseSize(tr.remainingSize);
                        setCloseExitPrice(tr.entryPrice);
                      }}
                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Close / Partial
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Performance by Instrument ({analyticsCurrency})</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byInstrument}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="pair" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="netPnl" name="Net P/L" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Performance by Strategy ({analyticsCurrency})</h2>
            {analytics.byStrategy.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No closed trades yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.byStrategy.map((s) => (
                  <div key={s.strategy} className="py-2.5 flex justify-between text-xs">
                    <span className="font-medium">
                      {s.strategy} ({s.trades} trades · {s.winRatePct}% win)
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{s.netPnl}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Trading Account Modal */}
      <Modal open={accModalOpen} onClose={() => setAccModalOpen(false)} title="Create Trading Account">
        <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Account Name</label>
              <input
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mode</label>
              <select
                value={accMode}
                onChange={(e) => setAccMode(e.target.value as 'live' | 'prop_firm')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="live">Live Personal Account</option>
                <option value="prop_firm">Prop Firm Challenge / Funded</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Broker</label>
              <input
                required
                value={broker}
                onChange={(e) => setBroker(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Currency</label>
              <input
                required
                maxLength={3}
                value={accCurrency}
                onChange={(e) => setAccCurrency(e.target.value.toUpperCase())}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Starting Capital</label>
              <input
                type="number"
                required
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          {accMode === 'prop_firm' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-medium mb-1">Prop Firm</label>
                <input
                  value={propFirmName}
                  onChange={(e) => setPropFirmName(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Stage</label>
                <select
                  value={propStage}
                  onChange={(e) => setPropStage(e.target.value as typeof propStage)}
                  className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="challenge">Challenge</option>
                  <option value="passed">Passed</option>
                  <option value="funded">Funded</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Max Loss</label>
                <input
                  type="number"
                  value={maxOverallLoss}
                  onChange={(e) => setMaxOverallLoss(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Profit Target</label>
                <input
                  type="number"
                  value={profitTarget}
                  onChange={(e) => setProfitTarget(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAccModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Create Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Trade Modal */}
      <Modal open={tradeModalOpen} onClose={() => setTradeModalOpen(false)} title="Log Trade">
        <form onSubmit={(e) => void handleCreateTrade(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Account</label>
              <select
                value={trAccountId || accounts[0]?.id || ''}
                onChange={(e) => setTrAccountId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Asset Category</label>
              <select
                value={assetCategory}
                onChange={(e) => setAssetCategory(e.target.value as AssetCategory)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="forex">Forex (100k contract)</option>
                <option value="gold">Gold XAUUSD (100 oz)</option>
                <option value="crypto">Crypto (1 coin unit)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Pair / Symbol</label>
              <input
                required
                value={pair}
                onChange={(e) => setPair(e.target.value.toUpperCase())}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Direction</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as TradeDirection)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="buy">BUY / Long</option>
                <option value="sell">SELL / Short</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Size (Lots/Coins)</label>
              <input
                type="number"
                step="0.0001"
                required
                value={positionSize}
                onChange={(e) => setPositionSize(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Quote → Account FX Rate (enter 1 if currencies match)</label>
              <input
                type="number"
                min="0.00000001"
                step="any"
                required
                placeholder="e.g. 1.00"
                value={quoteToAccountRateInput}
                onChange={(e) => setQuoteToAccountRateInput(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                aria-label="Quote currency to trading account currency conversion rate"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Entry Price</label>
              <input
                type="number"
                step="any"
                required
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Exit (Optional)</label>
              <input
                type="number"
                step="any"
                value={exitPrice}
                onChange={(e) => setExitPrice(e.target.value)}
                placeholder="Blank = Open"
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stop Loss</label>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Take Profit</label>
              <input
                type="number"
                step="any"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Commission</label>
              <input
                type="number"
                step="any"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Swap</label>
              <input
                type="number"
                step="any"
                value={swap}
                onChange={(e) => setSwap(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fees</label>
              <input
                type="number"
                step="any"
                value={otherFees}
                onChange={(e) => setOtherFees(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Strategy</label>
              <input
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <Upload className="w-3.5 h-3.5" />
              <span>Chart Screenshot ({screenshots.length})</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const uploaded = await uploadUserFile(f);
                  setScreenshots((prev) => [...prev, uploaded.filePath]);
                }}
              />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setTradeModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
                Save Trade
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Partial / Full Close Modal */}
      <Modal
        open={Boolean(closeTradeTarget)}
        onClose={() => setCloseTradeTarget(null)}
        title={`Close / Partial Close: ${closeTradeTarget?.pair || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handlePartialOrFullClose(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Close Size (Max {closeTradeTarget?.remainingSize})
              </label>
              <input
                type="number"
                step="any"
                required
                value={closeSize}
                onChange={(e) => setCloseSize(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Exit Price</label>
              <input
                type="number"
                step="any"
                required
                value={closeExitPrice}
                onChange={(e) => setCloseExitPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCloseTradeTarget(null)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Apply Close
            </button>
          </div>
        </form>
      </Modal>

      {/* Deposit / Payout Modal */}
      <Modal
        open={cashflowModalOpen}
        onClose={() => setCashflowModalOpen(false)}
        title="Trading Deposit / Withdrawal"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCashflow(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Trading Account</label>
            <select
              value={cfAccountId || accounts[0]?.id || ''}
              onChange={(e) => setCfAccountId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency} {a.currentBalance})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Flow Type</label>
              <select
                value={cfType}
                onChange={(e) => setCfType(e.target.value as 'deposit' | 'withdrawal' | 'fee')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="withdrawal">Withdrawal / Payout</option>
                <option value="deposit">Deposit</option>
                <option value="fee">Challenge / Platform Fee</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={cfAmount}
                onChange={(e) => setCfAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          {cfType === 'withdrawal' && finAccounts.length > 0 && (
            <div>
              <label className="block text-xs font-medium mb-1">
                Post Payout to Finance Income Account (Optional)
              </label>
              <select
                value={cfFinAccountId}
                onChange={(e) => setCfFinAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">Do not link to Finance</option>
                {finAccounts
                  .filter((fa) => fa.status !== 'archived')
                  .map((fa) => (
                    <option key={fa.id} value={fa.id}>
                      {fa.name} ({fa.currency})
                    </option>
                  ))}
              </select>
            </div>
          )}
          {cfType === 'withdrawal' && cfFinAccountId && finAccounts.find((fa) => fa.id === cfFinAccountId)?.currency !== baseCurrency && (
            <div>
              <label className="block text-xs font-medium mb-1">
                {finAccounts.find((fa) => fa.id === cfFinAccountId)?.currency} to {baseCurrency} rate
              </label>
              <input
                type="number"
                min="0.00000001"
                step="any"
                required
                value={cfFinanceFxRate}
                onChange={(e) => setCfFinanceFxRate(e.target.value)}
                placeholder="Enter verified FX rate"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCashflowModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Record Cashflow
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

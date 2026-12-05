import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { newRecordId, useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { db } from '../lib/firebase';
import {
  addDecimal,
  applyTransactionDeltaToBalance,
  computeBaseAmount,
  computeFinanceSummary,
  mulDecimal,
  subDecimal,
} from '../engines/finance';
import { getUserLocalDateString } from '../engines/habits';
import type {
  ConnectedAccountItem,
  FinancialAccountItem,
  SavingsGoalItem,
  TransactionItem,
} from '../types/nexoris';

type FinTab =
  | 'overview'
  | 'accounts'
  | 'transactions'
  | 'income'
  | 'expenses'
  | 'savings'
  | 'connected';

export const FinancePage: React.FC = () => {
  const { user, baseCurrency, timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: accounts, createItem: createAccount } =
    useUserCollection<FinancialAccountItem>('financialAccounts', 100);
  const { items: transactions } = useUserCollection<TransactionItem>('transactions', 500);
  const { items: savingsGoals, createItem: createSavingsGoal } =
    useUserCollection<SavingsGoalItem>('savingsGoals', 100);
  const { items: connectedAccounts } =
    useUserCollection<ConnectedAccountItem>('connectedAccounts', 50);

  const [tab, setTab] = useState<FinTab>('overview');
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState<'income' | 'expense' | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [savingsModalOpen, setSavingsModalOpen] = useState(false);
  const [contribGoal, setContribGoal] = useState<SavingsGoalItem | null>(null);

  // Account form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinancialAccountItem['accountType']>('checking');
  const [accCurrency, setAccCurrency] = useState(baseCurrency);
  const [accOpening, setAccOpening] = useState('0');
  const [accProvider, setAccProvider] = useState('');

  // Income / Expense form
  const [txAccountId, setTxAccountId] = useState('');
  const [txTitle, setTxTitle] = useState('');
  const [txCategory, setTxCategory] = useState('Salary / Client');
  const [txAmount, setTxAmount] = useState('');
  const [txFxRate, setTxFxRate] = useState('1');
  const [txDate, setTxDate] = useState(todayYmd);
  const [txPayee, setTxPayee] = useState('');
  const [txNotes, setTxNotes] = useState('');

  // Transfer form
  const [fromAccId, setFromAccId] = useState('');
  const [toAccId, setToAccId] = useState('');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferFx, setTransferFx] = useState('1');

  // Savings goal form
  const [sgName, setSgName] = useState('');
  const [sgAccountId, setSgAccountId] = useState('');
  const [sgTarget, setSgTarget] = useState('1000');
  const [sgTargetDate, setSgTargetDate] = useState(todayYmd);

  // Contribution form
  const [contribType, setContribType] = useState<'contribution' | 'withdrawal'>('contribution');
  const [contribAmt, setContribAmt] = useState('');

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status !== 'archived'),
    [accounts],
  );

  const accountRatesToBase = useMemo(() => {
    const rates: Record<string, string> = { [baseCurrency]: '1' };
    const datedTransactions = [...transactions]
      .filter((tx) => !tx.isInternalTransfer && (tx.txType === 'income' || tx.txType === 'expense'))
      .sort((a, b) => b.txDate.localeCompare(a.txDate));
    for (const tx of datedTransactions) {
      const rate = Number(tx.exchangeRateToBase);
      if (!rates[tx.currency] && Number.isFinite(rate) && rate > 0) {
        rates[tx.currency] = tx.exchangeRateToBase;
      }
    }
    return rates;
  }, [transactions, baseCurrency]);

  const missingFxCurrencies = useMemo(
    () => Array.from(new Set([
      ...activeAccounts.map((account) => account.currency),
      ...savingsGoals.map((goal) => goal.currency),
    ].filter((currency) => currency !== baseCurrency && !accountRatesToBase[currency]))),
    [activeAccounts, savingsGoals, accountRatesToBase, baseCurrency],
  );

  const summary = useMemo(() => {
    const savedSum = savingsGoals.reduce(
      (acc, sg) => addDecimal(
        acc,
        mulDecimal(sg.currentSavedAmount || '0', accountRatesToBase[sg.currency] ?? '1'),
      ),
      '0',
    );
    return computeFinanceSummary(activeAccounts, transactions, savedSum, accountRatesToBase);
  }, [activeAccounts, transactions, savingsGoals, accountRatesToBase]);

  const monthlyComparison = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expense: number }>();
    for (const tx of transactions) {
      if (tx.isInternalTransfer || tx.txType === 'transfer_in' || tx.txType === 'transfer_out') {
        continue;
      }
      const ym = tx.txDate.slice(0, 7);
      const curr = map.get(ym) ?? { month: ym, income: 0, expense: 0 };
      if (tx.txType === 'income') curr.income += Number(tx.baseAmount || tx.amount);
      if (tx.txType === 'expense') curr.expense += Number(tx.baseAmount || tx.amount);
      map.set(ym, curr);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [transactions]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const opening = Number(accOpening || 0).toFixed(2);
    await createAccount(
      {
        name: accName.trim(),
        accountType: accType,
        currency: accCurrency.toUpperCase(),
        openingBalance: opening,
        currentBalance: opening,
        provider: accProvider.trim() || undefined,
        status: 'active',
      },
      { module: 'finance', action: 'account_created', summary: `Created financial account: ${accName.trim()}` },
    );
    setAccName('');
    setAccOpening('0');
    setAccProvider('');
    setAccModalOpen(false);
  };

  const handleCreateIncomeOrExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !txModalOpen) return;
    const acc = activeAccounts.find((a) => a.id === (txAccountId || activeAccounts[0]?.id));
    if (!acc) return;

    const amountValue = Number(txAmount);
    const fxValue = Number(txFxRate);
    if (!Number.isFinite(amountValue) || amountValue <= 0 || !Number.isFinite(fxValue) || fxValue <= 0) {
      window.alert('Enter an amount and exchange rate greater than zero.');
      return;
    }
    const baseAmt = computeBaseAmount(txAmount, txFxRate);
    const txId = newRecordId();
    const newBal = applyTransactionDeltaToBalance(acc.currentBalance, txModalOpen, txAmount);

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', user.uid, 'transactions', txId), {
      userId: user.uid,
      accountId: acc.id,
      txType: txModalOpen,
      title: txTitle.trim(),
      sourceOrPayee: txPayee.trim() || undefined,
      category: txCategory.trim() || (txModalOpen === 'income' ? 'Income' : 'General Expense'),
      amount: Number(txAmount).toFixed(2),
      currency: acc.currency,
      exchangeRateToBase: txFxRate,
      baseAmount: baseAmt,
      txDate,
      notes: txNotes.trim() || undefined,
      isInternalTransfer: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid, 'financialAccounts', acc.id), {
      currentBalance: newBal,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    setTxTitle('');
    setTxAmount('');
    setTxPayee('');
    setTxNotes('');
    setTxModalOpen(null);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const fromAcc = activeAccounts.find((a) => a.id === fromAccId);
    const toAcc = activeAccounts.find((a) => a.id === toAccId);
    if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) return;
    const amountValue = Number(transferAmt);
    const fxValue = Number(transferFx);
    if (!Number.isFinite(amountValue) || amountValue <= 0 || !Number.isFinite(fxValue) || fxValue <= 0) {
      window.alert('Enter a transfer amount and exchange rate greater than zero.');
      return;
    }

    const transferId = newRecordId();
    const outId = newRecordId();
    const inId = newRecordId();
    const receivedAmt = mulDecimal(transferAmt, transferFx);

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', user.uid, 'transfers', transferId), {
      userId: user.uid,
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amountSent: Number(transferAmt).toFixed(2),
      currencySent: fromAcc.currency,
      amountReceived: Number(receivedAmt).toFixed(2),
      currencyReceived: toAcc.currency,
      fxRate: transferFx,
      transferDate: todayYmd,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'transactions', outId), {
      userId: user.uid,
      accountId: fromAcc.id,
      txType: 'transfer_out',
      title: `Transfer to ${toAcc.name}`,
      category: 'Internal Transfer',
      amount: Number(transferAmt).toFixed(2),
      currency: fromAcc.currency,
      exchangeRateToBase: '1',
      baseAmount: Number(transferAmt).toFixed(2),
      txDate: todayYmd,
      isInternalTransfer: true,
      transferId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'transactions', inId), {
      userId: user.uid,
      accountId: toAcc.id,
      txType: 'transfer_in',
      title: `Transfer from ${fromAcc.name}`,
      category: 'Internal Transfer',
      amount: Number(receivedAmt).toFixed(2),
      currency: toAcc.currency,
      exchangeRateToBase: '1',
      baseAmount: Number(receivedAmt).toFixed(2),
      txDate: todayYmd,
      isInternalTransfer: true,
      transferId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid, 'financialAccounts', fromAcc.id), {
      currentBalance: subDecimal(fromAcc.currentBalance, transferAmt),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid, 'financialAccounts', toAcc.id), {
      currentBalance: addDecimal(toAcc.currentBalance, receivedAmt),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    setTransferAmt('');
    setTransferModalOpen(false);
  };

  const handleCreateSavingsGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const acc = activeAccounts.find((a) => a.id === (sgAccountId || activeAccounts[0]?.id));
    if (!acc) return;
    await createSavingsGoal({
      accountId: acc.id,
      name: sgName.trim(),
      currency: acc.currency,
      targetAmount: Number(sgTarget).toFixed(2),
      currentSavedAmount: '0.00',
      targetDate: sgTargetDate,
      status: 'active',
    });
    setSgName('');
    setSavingsModalOpen(false);
  };

  const handleSavingsContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !contribGoal) return;
    const acc = activeAccounts.find((a) => a.id === contribGoal.accountId);
    if (!acc) return;

    const contribId = newRecordId();
    const txId = newRecordId();
    const nextSaved =
      contribType === 'contribution'
        ? addDecimal(contribGoal.currentSavedAmount, contribAmt)
        : subDecimal(contribGoal.currentSavedAmount, contribAmt);
    const txType =
      contribType === 'contribution' ? 'savings_contribution' : 'savings_withdrawal';

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', user.uid, 'savingsContributions', contribId), {
      userId: user.uid,
      savingsGoalId: contribGoal.id,
      entryType: contribType,
      amount: Number(contribAmt).toFixed(2),
      entryDate: todayYmd,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid, 'savingsGoals', contribGoal.id), {
      currentSavedAmount: nextSaved,
      status: Number(nextSaved) >= Number(contribGoal.targetAmount) ? 'completed' : 'active',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'transactions', txId), {
      userId: user.uid,
      accountId: acc.id,
      txType,
      title: `${contribType === 'contribution' ? 'Saved to' : 'Withdrawn from'} ${contribGoal.name}`,
      category: 'Savings',
      amount: Number(contribAmt).toFixed(2),
      currency: contribGoal.currency,
      exchangeRateToBase: '1',
      baseAmount: Number(contribAmt).toFixed(2),
      txDate: todayYmd,
      isInternalTransfer: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid, 'financialAccounts', acc.id), {
      currentBalance: applyTransactionDeltaToBalance(acc.currentBalance, txType, contribAmt),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    setContribAmt('');
    setContribGoal(null);
  };

  const tabs: Array<{ id: FinTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'accounts', label: 'Accounts' },
    { id: 'transactions', label: 'Transactions' },
    { id: 'income', label: 'Income' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'savings', label: 'Savings Goals' },
    { id: 'connected', label: 'Connected Accounts' },
  ];

  const visibleTx = useMemo(() => {
    if (tab === 'income') return transactions.filter((t) => t.txType === 'income');
    if (tab === 'expenses') return transactions.filter((t) => t.txType === 'expense');
    return transactions;
  }, [transactions, tab]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Finance Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Exact Decimal ledger · Internal transfers excluded from Income & Expenses · Base {baseCurrency}.
          </p>
          {missingFxCurrencies.length > 0 && (
            <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-300">
              FX rate missing for {missingFxCurrencies.join(', ')}. Add an income or expense with a verified exchange rate before relying on converted balances.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAccModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Account
          </button>
          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={() => setTxModalOpen('income')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white disabled:opacity-40"
          >
            + Income
          </button>
          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={() => setTxModalOpen('expense')}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white disabled:opacity-40"
          >
            - Expense
          </button>
          <button
            type="button"
            disabled={activeAccounts.length < 2}
            onClick={() => setTransferModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:opacity-40"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Transfer
          </button>
        </div>
      </div>

      {/* 7 Sections Navigation */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
        {tabs.map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === tItem.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Available Balance', val: summary.availableBalanceBase },
              { label: 'Total Income', val: summary.totalIncomeBase },
              { label: 'Total Expenses', val: summary.totalExpenseBase },
              { label: 'Net Cash Flow', val: summary.netCashFlowBase },
              { label: 'Total Savings', val: summary.totalSavingsBase },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <div className="text-xs text-slate-500">{card.label}</div>
                <div className="mt-1 text-xl font-display font-bold tabular-nums">
                  {baseCurrency} {card.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-base font-semibold">Monthly Income vs Expenses</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" name="Expenses" fill="#e11d48" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-base font-semibold">Spending by Category</h2>
              {summary.spendingByCategory.length === 0 ? (
                <p className="text-sm text-slate-500 py-10 text-center">No expenses logged yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.spendingByCategory.map((cat) => (
                    <div key={cat.category} className="flex items-center justify-between text-sm">
                      <span>{cat.category}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {baseCurrency} {cat.amount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'accounts' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeAccounts.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              Create your first wallet, checking, mobile money, or savings account above.
            </div>
          ) : (
            activeAccounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <div className="text-xs text-slate-500 uppercase tracking-wider">
                  {acc.accountType.replace(/_/g, ' ')} {acc.provider ? `· ${acc.provider}` : ''}
                </div>
                <div className="text-base font-semibold">{acc.name}</div>
                <div className="text-2xl font-display font-bold tabular-nums">
                  {acc.currency} {Number(acc.currentBalance).toFixed(2)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {(tab === 'transactions' || tab === 'income' || tab === 'expenses') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {visibleTx.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No ledger transactions found.</p>
          ) : (
            visibleTx.map((tx) => (
              <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">{tx.title}</div>
                  <div className="text-xs text-slate-500">
                    {tx.txDate} · {tx.category} · {tx.txType.replace(/_/g, ' ')}
                    {tx.isInternalTransfer ? ' · Internal Transfer' : ''}
                  </div>
                </div>
                <div
                  className={`text-sm font-mono font-semibold tabular-nums ${
                    tx.txType === 'income' || tx.txType === 'transfer_in'
                      ? 'text-emerald-600'
                      : tx.txType === 'expense' || tx.txType === 'transfer_out'
                        ? 'text-rose-600'
                        : ''
                  }`}
                >
                  {tx.currency} {tx.amount}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'savings' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={activeAccounts.length === 0}
              onClick={() => setSavingsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              New Savings Goal
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savingsGoals.length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
                No savings goals yet.
              </div>
            ) : (
              savingsGoals.map((sg) => {
                const pct =
                  Number(sg.targetAmount) > 0
                    ? Math.min(100, Math.round((Number(sg.currentSavedAmount) / Number(sg.targetAmount)) * 100))
                    : 0;
                return (
                  <div
                    key={sg.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold">{sg.name}</h3>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {sg.currency} {sg.currentSavedAmount} / {sg.targetAmount} ({pct}%)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setContribGoal(sg)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Contribute / Withdraw
                      </button>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'connected' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Connected External Accounts</h2>
              <p className="text-xs text-slate-500">
                Crypto wallets, exchange read-only keys, and local mobile money statement imports.
              </p>
            </div>
            <Link
              to="/connections"
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
            >
              Manage Connection Hub
            </Link>
          </div>
          {connectedAccounts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">No external accounts connected yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {connectedAccounts.map((ca) => (
                <div key={ca.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{ca.displayLabel}</div>
                    <div className="text-xs text-slate-500">
                      {ca.provider} · {ca.status.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {ca.balancesSnapshot?.length ?? 0} assets synced
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Account Modal */}
      <Modal open={accModalOpen} onClose={() => setAccModalOpen(false)} title="Create Financial Account" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Account Name</label>
            <input
              required
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="e.g., Main Checking, WaafiPay Wallet"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as FinancialAccountItem['accountType'])}
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="checking">Checking</option>
                <option value="saving">Savings</option>
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="investment">Investment</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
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
              <label className="block text-xs font-medium mb-1">Opening</label>
              <input
                type="number"
                step="0.01"
                value={accOpening}
                onChange={(e) => setAccOpening(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Provider / Bank (Optional)</label>
            <input
              value={accProvider}
              onChange={(e) => setAccProvider(e.target.value)}
              placeholder="e.g., Salaam Bank, WaafiPay, Cash"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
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

      {/* Income / Expense Modal */}
      <Modal
        open={Boolean(txModalOpen)}
        onClose={() => setTxModalOpen(null)}
        title={txModalOpen === 'income' ? 'Record Income' : 'Record Expense'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateIncomeOrExpense(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Account</label>
            <select
              value={txAccountId || activeAccounts[0]?.id || ''}
              onChange={(e) => setTxAccountId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency} {a.currentBalance})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              required
              value={txTitle}
              onChange={(e) => setTxTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">FX to {baseCurrency}</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                required
                value={txFxRate}
                onChange={(e) => setTxFxRate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                required
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Source / Payee</label>
              <input
                value={txPayee}
                onChange={(e) => setTxPayee(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTxModalOpen(null)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Transaction
            </button>
          </div>
        </form>
      </Modal>

      {/* Atomic Transfer Modal */}
      <Modal open={transferModalOpen} onClose={() => setTransferModalOpen(false)} title="Internal Account Transfer" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleTransfer(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">From Account</label>
            <select
              required
              value={fromAccId}
              onChange={(e) => setFromAccId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="">Select source...</option>
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency} {a.currentBalance})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">To Account</label>
            <select
              required
              value={toAccId}
              onChange={(e) => setToAccId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="">Select destination...</option>
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency} {a.currentBalance})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Amount Sent</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={transferAmt}
                onChange={(e) => setTransferAmt(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">FX Rate</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                required
                value={transferFx}
                onChange={(e) => setTransferFx(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTransferModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Execute Transfer
            </button>
          </div>
        </form>
      </Modal>

      {/* New Savings Goal Modal */}
      <Modal open={savingsModalOpen} onClose={() => setSavingsModalOpen(false)} title="Create Savings Goal" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleCreateSavingsGoal(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Goal Name</label>
            <input
              required
              value={sgName}
              onChange={(e) => setSgName(e.target.value)}
              placeholder="e.g., Emergency Fund"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Linked Account</label>
            <select
              value={sgAccountId || activeAccounts[0]?.id || ''}
              onChange={(e) => setSgAccountId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target Amount</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={sgTarget}
                onChange={(e) => setSgTarget(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Date</label>
              <input
                type="date"
                value={sgTargetDate}
                onChange={(e) => setSgTargetDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSavingsModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Create Goal
            </button>
          </div>
        </form>
      </Modal>

      {/* Savings Contribution Modal */}
      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={`Savings Action: ${contribGoal?.name || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSavingsContribution(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Action</label>
              <select
                value={contribType}
                onChange={(e) => setContribType(e.target.value as 'contribution' | 'withdrawal')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="contribution">Contribute</option>
                <option value="withdrawal">Withdraw</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={contribAmt}
                onChange={(e) => setContribAmt(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setContribGoal(null)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Confirm
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

import Decimal from 'decimal.js';

export type AssetCategory = 'forex' | 'gold' | 'crypto';
export type TradeDirection = 'buy' | 'sell';
export type TradeOutcome = 'win' | 'loss' | 'breakeven' | 'open';

export interface InstrumentSpec {
  pair: string;
  assetCategory: AssetCategory;
  contractSize: string; // Forex: 100000, Gold: 100 oz, Crypto: 1 coin/unit
  pipSize: string; // Forex: 0.0001 (or 0.01 JPY), Gold: 0.01, Crypto: 1
}

export function getDefaultInstrumentSpec(pair: string, assetCategory: AssetCategory): InstrumentSpec {
  const normalized = pair.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (assetCategory === 'gold' || normalized.includes('XAU')) {
    return {
      pair: normalized || 'XAUUSD',
      assetCategory: 'gold',
      contractSize: '100', // 1 standard lot = 100 troy oz
      pipSize: '0.01',
    };
  }
  if (assetCategory === 'crypto') {
    return {
      pair: normalized || 'BTCUSD',
      assetCategory: 'crypto',
      contractSize: '1', // 1 position unit = 1 coin
      pipSize: '1',
    };
  }
  const isJpy = normalized.endsWith('JPY');
  return {
    pair: normalized || 'EURUSD',
    assetCategory: 'forex',
    contractSize: '100000',
    pipSize: isJpy ? '0.01' : '0.0001',
  };
}

export interface TradePnlInput {
  assetCategory: AssetCategory;
  direction: TradeDirection;
  entryPrice: string;
  exitPrice: string;
  positionSize: string; // Lots for Forex/Gold, coin units for Crypto
  contractSize: string;
  quoteToAccountRate: string; // Conversion from quote currency to account currency (1 if USD->USD)
  commission: string;
  swap: string;
  otherFees: string;
}

export interface TradePnlResult {
  grossPnl: string;
  netPnl: string;
  priceDiff: string;
  pipsOrPoints: string;
  outcome: TradeOutcome;
}

/**
 * Calculates instrument-specific P/L using distinct contract specifications for Forex, Gold, and Crypto.
 * Gross P/L = signedPriceMove * positionSize * contractSize * quoteToAccountRate
 * Net P/L = Gross P/L - commission - swap - otherFees
 */
export function calculateTradePnl(input: TradePnlInput, pipSizeOverride?: string): TradePnlResult {
  const entry = new Decimal(input.entryPrice);
  const exit = new Decimal(input.exitPrice);
  const size = new Decimal(input.positionSize);
  const contract = new Decimal(input.contractSize);
  const fxRate = new Decimal(input.quoteToAccountRate || 1);
  const commission = new Decimal(input.commission || 0);
  const swap = new Decimal(input.swap || 0);
  const otherFees = new Decimal(input.otherFees || 0);

  const rawDiff = input.direction === 'buy' ? exit.minus(entry) : entry.minus(exit);
  const gross = rawDiff.times(size).times(contract).times(fxRate);
  const net = gross.minus(commission).minus(swap).minus(otherFees);

  const defaultSpec = getDefaultInstrumentSpec('', input.assetCategory);
  const pipSize = new Decimal(pipSizeOverride || defaultSpec.pipSize);
  const pips = rawDiff.div(pipSize);

  let outcome: TradeOutcome = 'breakeven';
  if (net.gt(0)) outcome = 'win';
  else if (net.lt(0)) outcome = 'loss';

  return {
    grossPnl: gross.toFixed(4),
    netPnl: net.toFixed(4),
    priceDiff: rawDiff.toFixed(6),
    pipsOrPoints: pips.toFixed(2),
    outcome,
  };
}

export interface TradeRecordForAnalytics {
  id: string;
  pair: string;
  assetCategory: AssetCategory;
  status: 'open' | 'partially_closed' | 'closed';
  realizedPnl: string;
  unrealizedPnl: string;
  entryPrice: string;
  stopLoss?: string;
  takeProfit?: string;
  strategy?: string;
  outcome: TradeOutcome;
  closedAt?: string;
  openedAt: string;
}

export interface TradingAnalyticsSummary {
  totalClosedTrades: number;
  openTradesCount: number;
  winCount: number;
  lossCount: number;
  breakevenCount: number;
  winRatePct: number;
  lossRatePct: number;
  profitFactor: number;
  averageWin: string;
  averageLoss: string;
  averageRR: number;
  maxDrawdownAmount: string;
  maxDrawdownPct: number;
  netRealizedPnl: string;
  unrealizedPnl: string;
  byInstrument: Array<{ pair: string; trades: number; netPnl: string; winRatePct: number }>;
  byStrategy: Array<{ strategy: string; trades: number; netPnl: string; winRatePct: number }>;
}

export function computeTradingAnalytics(
  trades: TradeRecordForAnalytics[],
  startingCapital: string = '0',
): TradingAnalyticsSummary {
  const closed = trades
    .filter((t) => t.status === 'closed' || t.status === 'partially_closed')
    .sort((a, b) => (a.closedAt || a.openedAt).localeCompare(b.closedAt || b.openedAt));

  const openTrades = trades.filter((t) => t.status === 'open' || t.status === 'partially_closed');
  let unrealized = new Decimal(0);
  for (const t of openTrades) {
    unrealized = unrealized.plus(new Decimal(t.unrealizedPnl || 0));
  }

  let winCount = 0;
  let lossCount = 0;
  let breakevenCount = 0;
  let grossWins = new Decimal(0);
  let grossLosses = new Decimal(0);
  let netRealized = new Decimal(0);
  let rrSum = 0;
  let rrCount = 0;

  let equity = new Decimal(startingCapital || 0);
  let peak = equity;
  let maxDdAmt = new Decimal(0);
  let maxDdPct = 0;

  const instMap = new Map<string, { trades: number; wins: number; net: Decimal }>();
  const stratMap = new Map<string, { trades: number; wins: number; net: Decimal }>();

  for (const t of closed) {
    const pnl = new Decimal(t.realizedPnl || 0);
    netRealized = netRealized.plus(pnl);

    if (pnl.gt(0)) {
      winCount += 1;
      grossWins = grossWins.plus(pnl);
    } else if (pnl.lt(0)) {
      lossCount += 1;
      grossLosses = grossLosses.plus(pnl.abs());
    } else {
      breakevenCount += 1;
    }

    if (t.entryPrice && t.stopLoss && t.takeProfit) {
      const e = new Decimal(t.entryPrice);
      const sl = new Decimal(t.stopLoss);
      const tp = new Decimal(t.takeProfit);
      const risk = e.minus(sl).abs();
      const reward = tp.minus(e).abs();
      if (risk.gt(0)) {
        rrSum += reward.div(risk).toNumber();
        rrCount += 1;
      }
    }

    equity = equity.plus(pnl);
    if (equity.gt(peak)) {
      peak = equity;
    }
    const dd = peak.minus(equity);
    if (dd.gt(maxDdAmt)) {
      maxDdAmt = dd;
      if (peak.gt(0)) {
        maxDdPct = Number(dd.div(peak).times(100).toFixed(2));
      }
    }

    const inst = instMap.get(t.pair) ?? { trades: 0, wins: 0, net: new Decimal(0) };
    inst.trades += 1;
    if (pnl.gt(0)) inst.wins += 1;
    inst.net = inst.net.plus(pnl);
    instMap.set(t.pair, inst);

    const stratName = t.strategy?.trim() || 'Discretionary';
    const strat = stratMap.get(stratName) ?? { trades: 0, wins: 0, net: new Decimal(0) };
    strat.trades += 1;
    if (pnl.gt(0)) strat.wins += 1;
    strat.net = strat.net.plus(pnl);
    stratMap.set(stratName, strat);
  }

  const totalClosed = closed.length;
  const winRatePct = totalClosed === 0 ? 0 : Number(((winCount / totalClosed) * 100).toFixed(1));
  const lossRatePct = totalClosed === 0 ? 0 : Number(((lossCount / totalClosed) * 100).toFixed(1));
  const profitFactor = grossLosses.eq(0)
    ? grossWins.gt(0)
      ? 99.99
      : 0
    : Number(grossWins.div(grossLosses).toFixed(2));

  const averageWin = winCount === 0 ? '0.00' : grossWins.div(winCount).toFixed(2);
  const averageLoss = lossCount === 0 ? '0.00' : grossLosses.div(lossCount).toFixed(2);
  const averageRR = rrCount === 0 ? 0 : Number((rrSum / rrCount).toFixed(2));

  return {
    totalClosedTrades: totalClosed,
    openTradesCount: openTrades.length,
    winCount,
    lossCount,
    breakevenCount,
    winRatePct,
    lossRatePct,
    profitFactor,
    averageWin,
    averageLoss,
    averageRR,
    maxDrawdownAmount: maxDdAmt.toFixed(2),
    maxDrawdownPct: maxDdPct,
    netRealizedPnl: netRealized.toFixed(2),
    unrealizedPnl: unrealized.toFixed(2),
    byInstrument: Array.from(instMap.entries()).map(([pair, v]) => ({
      pair,
      trades: v.trades,
      netPnl: v.net.toFixed(2),
      winRatePct: Number(((v.wins / v.trades) * 100).toFixed(1)),
    })),
    byStrategy: Array.from(stratMap.entries()).map(([strategy, v]) => ({
      strategy,
      trades: v.trades,
      netPnl: v.net.toFixed(2),
      winRatePct: Number(((v.wins / v.trades) * 100).toFixed(1)),
    })),
  };
}

export function evaluatePropAccountHealth(params: {
  startingBalance: string;
  currentBalance: string;
  highWaterMark: string;
  dailyLossLimit: string;
  maxOverallLoss: string;
  profitTarget: string;
}): {
  currentDrawdown: string;
  targetProgressPct: number;
  isBreached: boolean;
} {
  const start = new Decimal(params.startingBalance || 0);
  const bal = new Decimal(params.currentBalance || 0);
  const hwm = Decimal.max(new Decimal(params.highWaterMark || 0), start);
  const maxLoss = new Decimal(params.maxOverallLoss || 0);
  const target = new Decimal(params.profitTarget || 0);

  const dd = Decimal.max(new Decimal(0), hwm.minus(bal));
  const netProfit = bal.minus(start);
  const targetProgressPct = target.lte(0)
    ? 0
    : Number(Decimal.max(0, Decimal.min(100, netProfit.div(target).times(100))).toFixed(1));
  const isBreached = maxLoss.gt(0) && start.minus(bal).gte(maxLoss);

  return {
    currentDrawdown: dd.toFixed(2),
    targetProgressPct,
    isBreached,
  };
}

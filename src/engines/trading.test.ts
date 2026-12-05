import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTradePnl,
  computeTradingAnalytics,
  evaluatePropAccountHealth,
  getDefaultInstrumentSpec,
} from './trading';

test('instrument-specific P/L uses distinct contract formulas for Forex, Gold, and Crypto', () => {
  const fxSpec = getDefaultInstrumentSpec('EURUSD', 'forex');
  const fxRes = calculateTradePnl({
    assetCategory: 'forex',
    direction: 'buy',
    entryPrice: '1.1000',
    exitPrice: '1.1050',
    positionSize: '1.0',
    contractSize: fxSpec.contractSize, // 100000
    quoteToAccountRate: '1',
    commission: '7',
    swap: '0',
    otherFees: '0',
  });
  // +50 pips * 1 lot = $500 - $7 commission = $493
  assert.equal(fxRes.grossPnl, '500.0000');
  assert.equal(fxRes.netPnl, '493.0000');
  assert.equal(fxRes.outcome, 'win');

  const goldSpec = getDefaultInstrumentSpec('XAUUSD', 'gold');
  const goldRes = calculateTradePnl({
    assetCategory: 'gold',
    direction: 'sell',
    entryPrice: '2650.00',
    exitPrice: '2640.00',
    positionSize: '0.5',
    contractSize: goldSpec.contractSize, // 100 oz
    quoteToAccountRate: '1',
    commission: '5',
    swap: '0',
    otherFees: '0',
  });
  // $10 move * 0.5 lot * 100 oz = $500 - $5 = $495
  assert.equal(goldRes.grossPnl, '500.0000');
  assert.equal(goldRes.netPnl, '495.0000');

  const cryptoSpec = getDefaultInstrumentSpec('BTCUSD', 'crypto');
  const cryptoRes = calculateTradePnl({
    assetCategory: 'crypto',
    direction: 'buy',
    entryPrice: '90000',
    exitPrice: '89000',
    positionSize: '0.25',
    contractSize: cryptoSpec.contractSize, // 1 coin
    quoteToAccountRate: '1',
    commission: '10',
    swap: '0',
    otherFees: '0',
  });
  // -$1000 * 0.25 = -$250 - $10 = -$260
  assert.equal(cryptoRes.grossPnl, '-250.0000');
  assert.equal(cryptoRes.netPnl, '-260.0000');
  assert.equal(cryptoRes.outcome, 'loss');
});

test('trading analytics and prop firm drawdown calculate accurately from trade records', () => {
  const analytics = computeTradingAnalytics(
    [
      {
        id: 't1',
        pair: 'XAUUSD',
        assetCategory: 'gold',
        status: 'closed',
        realizedPnl: '1200',
        unrealizedPnl: '0',
        entryPrice: '2600',
        stopLoss: '2590',
        takeProfit: '2620',
        strategy: 'London Break',
        outcome: 'win',
        openedAt: '2026-12-01T08:00:00Z',
        closedAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 't2',
        pair: 'EURUSD',
        assetCategory: 'forex',
        status: 'closed',
        realizedPnl: '-400',
        unrealizedPnl: '0',
        entryPrice: '1.1000',
        stopLoss: '1.1020',
        takeProfit: '1.0960',
        strategy: 'London Break',
        outcome: 'loss',
        openedAt: '2026-12-02T08:00:00Z',
        closedAt: '2026-12-02T10:00:00Z',
      },
    ],
    '10000',
  );

  assert.equal(analytics.winRatePct, 50);
  assert.equal(analytics.profitFactor, 3);
  assert.equal(analytics.netRealizedPnl, '800.00');
  assert.equal(analytics.maxDrawdownAmount, '400.00');

  const prop = evaluatePropAccountHealth({
    startingBalance: '100000',
    currentBalance: '104000',
    highWaterMark: '106000',
    dailyLossLimit: '5000',
    maxOverallLoss: '10000',
    profitTarget: '8000',
  });
  assert.equal(prop.currentDrawdown, '2000.00');
  assert.equal(prop.targetProgressPct, 50);
  assert.equal(prop.isBreached, false);
});


test('partially closed positions remain open and are excluded from completed-trade win rate', () => {
  const analytics = computeTradingAnalytics([
    {
      id: 'partial-1',
      pair: 'EURUSD',
      assetCategory: 'forex',
      status: 'partially_closed',
      realizedPnl: '25',
      unrealizedPnl: '5',
      entryPrice: '1.1000',
      outcome: 'open',
      openedAt: '2026-12-03T08:00:00Z',
    },
  ], '1000');

  assert.equal(analytics.totalClosedTrades, 0);
  assert.equal(analytics.openTradesCount, 1);
  assert.equal(analytics.winRatePct, 0);
  assert.equal(analytics.unrealizedPnl, '5.00');
  assert.equal(analytics.netRealizedPnl, '0.00');
});

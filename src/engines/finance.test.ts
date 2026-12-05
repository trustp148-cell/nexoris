import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTransactionDeltaToBalance,
  computeBaseAmount,
  computeFinanceSummary,
  recalculateAccountBalance,
} from './finance';

test('decimal arithmetic and internal transfer exclusion work accurately', () => {
  assert.equal(computeBaseAmount('100.125', '1.1'), '110.1375');
  assert.equal(applyTransactionDeltaToBalance('500.00', 'expense', '19.99'), '480.0100');

  const accounts = [
    {
      id: 'a1',
      name: 'Main Checking',
      accountType: 'checking' as const,
      currency: 'USD',
      openingBalance: '1000.00',
      currentBalance: '1300.00',
      status: 'active' as const,
    },
    {
      id: 'a2',
      name: 'Vault Savings',
      accountType: 'saving' as const,
      currency: 'USD',
      openingBalance: '0.00',
      currentBalance: '200.00',
      status: 'active' as const,
    },
  ];

  const transactions = [
    {
      id: 't1',
      accountId: 'a1',
      txType: 'income' as const,
      amount: '600.00',
      currency: 'USD',
      exchangeRateToBase: '1',
      baseAmount: '600.00',
      txDate: '2026-12-01',
      category: 'Salary',
      isInternalTransfer: false,
    },
    {
      id: 't2',
      accountId: 'a1',
      txType: 'expense' as const,
      amount: '100.00',
      currency: 'USD',
      exchangeRateToBase: '1',
      baseAmount: '100.00',
      txDate: '2026-12-02',
      category: 'Groceries',
      isInternalTransfer: false,
    },
    {
      id: 't3',
      accountId: 'a1',
      txType: 'transfer_out' as const,
      amount: '200.00',
      currency: 'USD',
      exchangeRateToBase: '1',
      baseAmount: '200.00',
      txDate: '2026-12-03',
      category: 'Transfer',
      isInternalTransfer: true,
    },
    {
      id: 't4',
      accountId: 'a2',
      txType: 'transfer_in' as const,
      amount: '200.00',
      currency: 'USD',
      exchangeRateToBase: '1',
      baseAmount: '200.00',
      txDate: '2026-12-03',
      category: 'Transfer',
      isInternalTransfer: true,
    },
  ];

  assert.equal(recalculateAccountBalance('1000.00', transactions, 'a1'), '1300.0000');
  assert.equal(recalculateAccountBalance('0.00', transactions, 'a2'), '200.0000');

  const summary = computeFinanceSummary(accounts, transactions, '200.00');
  // Internal transfer of 200 MUST NOT inflate income or expenses
  assert.equal(summary.totalIncomeBase, '600.00');
  assert.equal(summary.totalExpenseBase, '100.00');
  assert.equal(summary.netCashFlowBase, '500.00');
  assert.equal(summary.totalSavingsBase, '200.00');
  assert.equal(summary.availableBalanceBase, '1500.00');
});

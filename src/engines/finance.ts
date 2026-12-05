import Decimal from 'decimal.js';

export type FinancialAccountType =
  | 'income'
  | 'expense'
  | 'saving'
  | 'checking'
  | 'cash'
  | 'investment'
  | 'mobile_money';

export type TransactionType =
  | 'income'
  | 'expense'
  | 'transfer_in'
  | 'transfer_out'
  | 'savings_contribution'
  | 'savings_withdrawal';

export interface FinancialAccountRecord {
  id: string;
  name: string;
  accountType: FinancialAccountType;
  currency: string;
  openingBalance: string;
  currentBalance: string;
  status: 'active' | 'inactive' | 'archived';
}

export interface TransactionRecord {
  id: string;
  accountId: string;
  txType: TransactionType;
  amount: string;
  currency: string;
  exchangeRateToBase: string;
  baseAmount: string;
  txDate: string;
  category: string;
  isInternalTransfer: boolean;
  transferId?: string;
}

export interface FinanceSummary {
  totalIncomeBase: string;
  totalExpenseBase: string;
  netCashFlowBase: string;
  totalSavingsBase: string;
  availableBalanceBase: string;
  spendingByCategory: Array<{ category: string; amount: string }>;
}

export function addDecimal(a: string | number, b: string | number): string {
  return new Decimal(a || 0).plus(new Decimal(b || 0)).toFixed(4);
}

export function subDecimal(a: string | number, b: string | number): string {
  return new Decimal(a || 0).minus(new Decimal(b || 0)).toFixed(4);
}

export function mulDecimal(a: string | number, b: string | number): string {
  return new Decimal(a || 0).times(new Decimal(b || 0)).toFixed(4);
}

export function computeBaseAmount(amount: string, exchangeRateToBase: string): string {
  const amt = new Decimal(amount || 0);
  const fx = new Decimal(exchangeRateToBase || 1);
  if (amt.lte(0) || fx.lte(0)) {
    throw new Error('Amount and exchange rate must be positive numbers.');
  }
  return amt.times(fx).toFixed(4);
}

export function applyTransactionDeltaToBalance(
  currentBalance: string,
  txType: TransactionType,
  amount: string,
): string {
  const bal = new Decimal(currentBalance || 0);
  const amt = new Decimal(amount || 0);
  switch (txType) {
    case 'income':
    case 'transfer_in':
    case 'savings_withdrawal':
      return bal.plus(amt).toFixed(4);
    case 'expense':
    case 'transfer_out':
    case 'savings_contribution':
      return bal.minus(amt).toFixed(4);
  }
}

export function recalculateAccountBalance(
  openingBalance: string,
  transactions: TransactionRecord[],
  accountId: string,
): string {
  let bal = new Decimal(openingBalance || 0);
  for (const tx of transactions) {
    if (tx.accountId !== accountId) continue;
    bal = new Decimal(applyTransactionDeltaToBalance(bal.toFixed(4), tx.txType, tx.amount));
  }
  return bal.toFixed(4);
}

/**
 * Computes consistent Finance Overview metrics from actual account & transaction records.
 * Internal transfers (`isInternalTransfer === true`) are strictly excluded from income and expenses.
 */
export function computeFinanceSummary(
  accounts: FinancialAccountRecord[],
  transactions: TransactionRecord[],
  savingsGoalsSavedBaseTotal: string = '0',
  accountRatesToBase: Record<string, string> = {},
): FinanceSummary {
  let income = new Decimal(0);
  let expense = new Decimal(0);
  const categoryMap = new Map<string, Decimal>();

  for (const tx of transactions) {
    if (tx.isInternalTransfer || tx.txType === 'transfer_in' || tx.txType === 'transfer_out') {
      continue;
    }
    const baseAmt = new Decimal(tx.baseAmount || tx.amount || 0);
    if (tx.txType === 'income') {
      income = income.plus(baseAmt);
    } else if (tx.txType === 'expense') {
      expense = expense.plus(baseAmt);
      categoryMap.set(tx.category, (categoryMap.get(tx.category) ?? new Decimal(0)).plus(baseAmt));
    }
  }

  let available = new Decimal(0);
  let savingAccountTotal = new Decimal(0);
  for (const acc of accounts) {
    if (acc.status === 'archived') continue;
    const rate = new Decimal(accountRatesToBase[acc.currency] ?? '1');
    const balBase = new Decimal(acc.currentBalance || 0).times(rate);
    available = available.plus(balBase);
    if (acc.accountType === 'saving') {
      savingAccountTotal = savingAccountTotal.plus(balBase);
    }
  }

  const savedGoalDec = new Decimal(savingsGoalsSavedBaseTotal || 0);
  const totalSavings = Decimal.max(savingAccountTotal, savedGoalDec);

  const spendingByCategory = Array.from(categoryMap.entries())
    .map(([category, dec]) => ({ category, amount: dec.toFixed(2) }))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  return {
    totalIncomeBase: income.toFixed(2),
    totalExpenseBase: expense.toFixed(2),
    netCashFlowBase: income.minus(expense).toFixed(2),
    totalSavingsBase: totalSavings.toFixed(2),
    availableBalanceBase: available.toFixed(2),
    spendingByCategory,
  };
}

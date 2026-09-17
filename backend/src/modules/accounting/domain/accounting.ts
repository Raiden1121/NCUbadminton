export const CASH_LEDGER_KINDS = ["TOKEN_TOPUP", "TOKEN_REFUND", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"] as const;
export type CashLedgerKind = (typeof CASH_LEDGER_KINDS)[number];

export const CASH_LEDGER_DIRECTIONS = ["INCOME", "EXPENSE"] as const;
export type CashLedgerDirection = (typeof CASH_LEDGER_DIRECTIONS)[number];

export function directionForCashLedgerKind(kind: CashLedgerKind): CashLedgerDirection {
  return kind === "TOKEN_TOPUP" || kind === "OTHER_INCOME" ? "INCOME" : "EXPENSE";
}

export function isCashLedgerKind(value: string): value is CashLedgerKind {
  return (CASH_LEDGER_KINDS as readonly string[]).includes(value);
}

export function applyWalletLedgerEntry(input: { balance: number; amount: number }): { balanceBefore: number; balanceAfter: number } {
  if (!Number.isInteger(input.balance) || input.balance < 0) throw new Error("Wallet balance must be a non-negative integer");
  if (!Number.isInteger(input.amount)) throw new Error("Wallet amount must be an integer");
  const balanceAfter = input.balance + input.amount;
  if (balanceAfter < 0) throw new Error("Wallet balance cannot become negative");
  return { balanceBefore: input.balance, balanceAfter };
}

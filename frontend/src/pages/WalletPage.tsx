import { useQuery } from "@tanstack/react-query";
import { ApiClientError, getWallet } from "../lib/api-client.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "錢包資料載入失敗，請稍後再試。";
}

function transactionTypeLabel(type: string): string {
  return ({ ADMIN_TOP_UP: "管理員 Token 加值", CASH_TOPUP: "現金 Token 加值", RESERVATION_PAYMENT: "預約扣款", CHECK_IN_PAYMENT: "報到扣款", PAYMENT_REFUND: "付款退款" } as Record<string, string>)[type] ?? type;
}

export function WalletPage() {
  const walletQuery = useQuery({
    queryKey: ["wallet"],
    queryFn: () => getWallet(),
  });

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div><span className="eyebrow">CLUB WALLET</span><h2>系羽錢包</h2><p>查看 Token 餘額與每筆不可變更的交易紀錄。</p></div>
      </section>

      {walletQuery.isPending && <div className="loading-state" role="status">正在載入錢包…</div>}
      {walletQuery.isError && <div className="inline-error" role="alert">{errorMessage(walletQuery.error)} <button className="text-button" type="button" onClick={() => void walletQuery.refetch()}>重新載入</button></div>}
      {walletQuery.isSuccess && (
        <>
          <section className="wallet-balance-card">
            <span className="card-kicker">CURRENT BALANCE</span>
            <strong>{walletQuery.data.balance.toLocaleString("zh-TW")}</strong>
            <span>系羽 Token</span>
          </section>
          <section className="panel transaction-panel">
            <div className="panel-heading"><div><span className="eyebrow">LEDGER</span><h3>交易紀錄</h3></div><span className="count-badge">{walletQuery.data.transactions.length} 筆</span></div>
            {walletQuery.data.transactions.length === 0 ? (
              <div className="empty-state compact-empty"><span className="empty-icon" aria-hidden="true">₮</span><strong>目前沒有交易</strong><p>管理員儲值或報到付款後會顯示在這裡。</p></div>
            ) : (
              <div className="transaction-list">
                {walletQuery.data.transactions.map((transaction) => (
                  <div className="transaction-item" key={transaction.id}>
                    <div><strong>{transaction.reason || transactionTypeLabel(transaction.type)}</strong><span>{dateFormatter.format(new Date(transaction.createdAt))}</span></div>
                    <div className={transaction.amount >= 0 ? "amount-positive" : "amount-negative"}><strong>{transaction.amount >= 0 ? "+" : ""}{transaction.amount.toLocaleString("zh-TW")}</strong><span>餘額 {transaction.balanceAfter.toLocaleString("zh-TW")}</span></div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

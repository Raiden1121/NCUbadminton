import { useQuery } from "@tanstack/react-query";
import { ApiClientError, getAdminDashboard } from "../lib/api-client.js";

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "管理資料載入失敗，請稍後再試。";
}

export function AdminDashboardPage() {
  const dashboardQuery = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => getAdminDashboard() });

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">ADMIN OPERATIONS</span><h2>管理總覽</h2><p>查看會員、場次、預約與非同步工作狀態。</p></div>
      </section>
      {dashboardQuery.isPending && <div className="loading-state" role="status">正在載入管理摘要…</div>}
      {dashboardQuery.isError && <div className="inline-error" role="alert">{errorMessage(dashboardQuery.error)} <button className="text-button" type="button" onClick={() => void dashboardQuery.refetch()}>重新載入</button></div>}
      {dashboardQuery.isSuccess && (
        <section className="admin-metric-grid">
          <article className="metric-card"><span className="metric-icon blue" aria-hidden="true">◎</span><div><span className="metric-label">會員總數</span><strong>{dashboardQuery.data.users.total}</strong><small>Admin {dashboardQuery.data.users.admins} · Premium {dashboardQuery.data.users.premium}</small></div></article>
          <article className="metric-card"><span className="metric-icon blue" aria-hidden="true">▦</span><div><span className="metric-label">開放場次</span><strong>{dashboardQuery.data.courtSessions.open}</strong><small>近期 {dashboardQuery.data.courtSessions.upcoming} 場</small></div></article>
          <article className="metric-card"><span className="metric-icon green" aria-hidden="true">✓</span><div><span className="metric-label">已確認預約</span><strong>{dashboardQuery.data.reservations.confirmed}</strong><small>候補 {dashboardQuery.data.reservations.waitlisted} 筆</small></div></article>
          <article className="metric-card"><span className="metric-icon orange" aria-hidden="true">!</span><div><span className="metric-label">有效 Penalty</span><strong>{dashboardQuery.data.activePenalties}</strong><small>目前處分中的會員</small></div></article>
          <article className="metric-card"><span className="metric-icon orange" aria-hidden="true">↻</span><div><span className="metric-label">待處理工作</span><strong>{dashboardQuery.data.pendingOutboxJobs}</strong><small>Outbox pending / processing</small></div></article>
        </section>
      )}
    </div>
  );
}

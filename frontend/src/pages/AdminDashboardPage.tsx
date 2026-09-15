import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ApiClientError, getAdminDashboard } from "../lib/api-client.js";

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "管理資料載入失敗，請稍後再試。";
}

export function AdminDashboardPage() {
  const dashboardQuery = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => getAdminDashboard() });

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">ADMIN OPERATIONS</span><h2>管理總覽</h2><p>查看會員、場次、預約與處分狀態。</p></div>
        <Link className="button button-primary heading-action" to="/admin/operations">管理操作</Link>
      </section>
      {dashboardQuery.isPending && <div className="loading-state" role="status">正在載入管理摘要…</div>}
      {dashboardQuery.isError && <div className="inline-error" role="alert">{errorMessage(dashboardQuery.error)} <button className="text-button" type="button" onClick={() => void dashboardQuery.refetch()}>重新載入</button></div>}
      {dashboardQuery.isSuccess && (
        <section className="admin-metric-grid">
          <article className="metric-card"><span className="metric-icon blue" aria-hidden="true">◎</span><div><span className="metric-label">會員總數</span><strong>{dashboardQuery.data.users.total}</strong><small>Admin {dashboardQuery.data.users.admins} · Premium {dashboardQuery.data.users.premium}</small></div></article>
          <article className="metric-card"><span className="metric-icon blue" aria-hidden="true">▦</span><div><span className="metric-label">近期開放場次</span><strong>{dashboardQuery.data.courtSessions.open}</strong><small>尚未開始的場次</small></div></article>
          <article className="metric-card"><span className="metric-icon green" aria-hidden="true">✓</span><div><span className="metric-label">已確認預約</span><strong>{dashboardQuery.data.reservations.confirmed}</strong><small>候補 {dashboardQuery.data.reservations.waitlisted} 筆</small></div></article>
          <article className="metric-card"><span className="metric-icon orange" aria-hidden="true">!</span><div><span className="metric-label">有效 Penalty</span><strong>{dashboardQuery.data.activePenalties}</strong><small>目前處分中的會員</small></div></article>
        </section>
      )}
    </div>
  );
}

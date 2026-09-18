import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import type { MeResponse } from "@ncu-mis-badminton/api-contract";
import { AppShell } from "./components/AppShell.js";
import { logout } from "./lib/api-client.js";
import { useCurrentUser } from "./lib/current-user.js";
import { HomePage } from "./pages/HomePage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { ReservationsPage } from "./pages/ReservationsPage.js";
import { WalletPage } from "./pages/WalletPage.js";
import { NotificationsPage } from "./pages/NotificationsPage.js";
import { CompetitionsPage } from "./pages/CompetitionsPage.js";
import { isAdminRole } from "./lib/roles.js";
import { getLandingPath } from "./lib/navigation.js";

const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage.js").then(({ AdminDashboardPage }) => ({ default: AdminDashboardPage })));
const AdminOperationsPage = lazy(() => import("./pages/AdminOperationsPage.js").then(({ AdminOperationsPage }) => ({ default: AdminOperationsPage })));
const AdminMembershipCodesPage = lazy(() => import("./pages/AdminMembershipCodesPage.js").then(({ AdminMembershipCodesPage }) => ({ default: AdminMembershipCodesPage })));
const CheckInPage = lazy(() => import("./pages/CheckInPage.js").then(({ CheckInPage }) => ({ default: CheckInPage })));

function ProtectedLayout() {
  const meQuery = useCurrentUser();

  if (meQuery.isPending) return <LoadingScreen />;
  if (meQuery.isError) {
    return (
      <StandaloneMessage
        title="暫時無法載入會員資料"
        description="請確認 API 服務已啟動，再重新整理頁面。"
        actionLabel="重新載入"
        onAction={() => void meQuery.refetch()}
      />
    );
  }
  if (!meQuery.data) return <Navigate to="/login" replace />;

  return <AuthenticatedLayout me={meQuery.data} />;
}

function AuthenticatedLayout({ me }: { me: MeResponse }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function handleLogout() {
    try {
      await logout();
      queryClient.setQueryData(["me"], null);
      navigate("/login", { replace: true });
    } catch {
      window.alert("登出失敗，請稍後再試。");
    }
  }

  return (
    <AppShell me={me}>
      <Outlet context={{ onLogout: () => void handleLogout() }} />
    </AppShell>
  );
}

function AdminOnlyLayout() {
  const meQuery = useCurrentUser();

  if (meQuery.isPending) return <LoadingScreen />;
  if (!meQuery.data || !isAdminRole(meQuery.data.role)) return <Navigate to="/" replace />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Outlet />
    </Suspense>
  );
}

function RoleAwareLandingPage() {
  const meQuery = useCurrentUser();
  if (meQuery.isPending || !meQuery.data) return null;
  const landingPath = getLandingPath(meQuery.data.role);
  return landingPath === "/admin" ? <Navigate to="/admin" replace /> : <HomePage />;
}

function LoadingScreen() {
  return (
    <div className="standalone-page" role="status" aria-live="polite">
      <div className="loading-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>正在確認登入狀態…</p>
    </div>
  );
}

function StandaloneMessage({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="standalone-page">
      <div className="message-card">
        <span className="eyebrow">NCU MIS BADMINTON</span>
        <h1>{title}</h1>
        <p>{description}</p>
        <button className="button button-primary" type="button" onClick={onAction}>
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <StandaloneMessage
      title="找不到這個頁面"
      description="這個連結可能已經失效，或頁面仍在開發中。"
      actionLabel="回到首頁"
      onAction={() => navigate("/")}
    />
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<RoleAwareLandingPage />} />
        <Route path="/reservations" element={<ReservationsPage />} />
        <Route path="/competitions" element={<CompetitionsPage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route element={<AdminOnlyLayout />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/operations" element={<AdminOperationsPage />} />
          <Route path="/admin/membership-codes" element={<AdminMembershipCodesPage />} />
          <Route path="/admin/scan" element={<CheckInPage />} />
        </Route>
        <Route path="/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

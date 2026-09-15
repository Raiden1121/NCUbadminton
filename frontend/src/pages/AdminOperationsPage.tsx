import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { AdminUser } from "@ncu-mis-badminton/api-contract";
import { Link } from "react-router-dom";
import {
  ApiClientError,
  createAdminCompetition,
  createAdminCourtSession,
  getAdminUsers,
  publishAdminNotification,
  topUpAdminWallet,
  type AdminCompetitionInput,
  type AdminCourtSessionInput,
  type AdminNotificationInput,
} from "../lib/api-client.js";
import { formatAdminUserLabel, toIsoDateTime } from "../lib/admin-operations.js";

type OperationStatus = { kind: "success" | "error"; message: string } | null;

const initialSession = {
  startsAt: "",
  endsAt: "",
  courtCount: "2",
  capacity: "8",
  fee: "50",
};

const initialCompetition = {
  title: "",
  category: "校內賽",
  description: "",
  startsAt: "",
  location: "",
  registrationUrl: "",
  publish: true,
};

const initialWallet = { amount: "", reason: "" };
const initialNotification = { audience: "ALL_USERS" as AdminNotificationInput["audience"], title: "", body: "", important: false };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function StatusMessage({ status }: { status: OperationStatus }) {
  if (!status) return null;
  return <div className={status.kind === "error" ? "inline-error" : "inline-success"} role={status.kind === "error" ? "alert" : "status"}>{status.message}</div>;
}

function AdminUserPicker({ users, value, onChange }: { users: AdminUser[]; value: string; onChange: (value: string) => void }) {
  return (
    <label className="form-field">
      <span>操作對象</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="">請先搜尋並選擇會員</option>
        {users.map((user) => <option key={user.id} value={user.id}>{formatAdminUserLabel(user)} · {user.membershipTier === "PREMIUM" ? "Premium" : "一般會員"}</option>)}
      </select>
    </label>
  );
}

export function AdminOperationsPage() {
  const queryClient = useQueryClient();
  const [session, setSession] = useState(initialSession);
  const [competition, setCompetition] = useState(initialCompetition);
  const [wallet, setWallet] = useState(initialWallet);
  const [notification, setNotification] = useState(initialNotification);
  const [userSearch, setUserSearch] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [sessionStatus, setSessionStatus] = useState<OperationStatus>(null);
  const [competitionStatus, setCompetitionStatus] = useState<OperationStatus>(null);
  const [walletStatus, setWalletStatus] = useState<OperationStatus>(null);
  const [notificationStatus, setNotificationStatus] = useState<OperationStatus>(null);

  const usersQuery = useQuery({
    queryKey: ["admin-users", userSearch],
    queryFn: () => getAdminUsers(userSearch),
    enabled: userSearch.trim().length >= 2,
  });
  const users = usersQuery.data ?? [];

  const sessionMutation = useMutation({
    mutationFn: (input: AdminCourtSessionInput) => createAdminCourtSession(input),
    onSuccess: async () => {
      setSession(initialSession);
      setSessionStatus({ kind: "success", message: "場次已新增，會員現在可以在場地預約頁查看。" });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["court-sessions"] });
    },
    onError: (error) => setSessionStatus({ kind: "error", message: errorMessage(error, "場次新增失敗，請稍後再試。") }),
  });

  const competitionMutation = useMutation({
    mutationFn: (input: AdminCompetitionInput) => createAdminCompetition(input),
    onSuccess: async () => {
      setCompetition(initialCompetition);
      setCompetitionStatus({ kind: "success", message: "比賽公告已新增。" });
      await queryClient.invalidateQueries({ queryKey: ["competitions"] });
    },
    onError: (error) => setCompetitionStatus({ kind: "error", message: errorMessage(error, "比賽新增失敗，請稍後再試。") }),
  });

  const walletMutation = useMutation({
    mutationFn: () => topUpAdminWallet(
      targetUserId,
      { amount: Number(wallet.amount), ...(wallet.reason.trim() ? { reason: wallet.reason.trim() } : {}) },
      globalThis.crypto.randomUUID(),
    ),
    onSuccess: (result) => {
      const selectedUser = users.find((user) => user.id === targetUserId);
      setWallet(initialWallet);
      setWalletStatus({ kind: "success", message: `已為 ${selectedUser ? formatAdminUserLabel(selectedUser) : "會員"} 加值，最新餘額為 ${result.balance.toLocaleString("zh-TW")} Token。` });
    },
    onError: (error) => setWalletStatus({ kind: "error", message: errorMessage(error, "錢包加值失敗，請稍後再試。") }),
  });

  const notificationMutation = useMutation({
    mutationFn: (input: AdminNotificationInput) => publishAdminNotification(input),
    onSuccess: async (result) => {
      setNotification(initialNotification);
      setNotificationStatus({ kind: "success", message: `通知已發布，送達 ${result.recipientCount} 位會員。` });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (error) => setNotificationStatus({ kind: "error", message: errorMessage(error, "通知發布失敗，請稍後再試。") }),
  });

  function handleSessionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionStatus(null);
    sessionMutation.mutate({
      startsAt: toIsoDateTime(session.startsAt),
      endsAt: toIsoDateTime(session.endsAt),
      courtCount: Number(session.courtCount),
      capacity: Number(session.capacity),
      fee: Number(session.fee),
    });
  }

  function handleCompetitionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCompetitionStatus(null);
    competitionMutation.mutate({
      title: competition.title.trim(),
      category: competition.category.trim(),
      description: competition.description.trim(),
      startsAt: toIsoDateTime(competition.startsAt),
      ...(competition.location.trim() ? { location: competition.location.trim() } : {}),
      ...(competition.registrationUrl.trim() ? { registrationUrl: competition.registrationUrl.trim() } : {}),
      publish: competition.publish,
    });
  }

  function handleWalletSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWalletStatus(null);
    walletMutation.mutate();
  }

  function handleNotificationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotificationStatus(null);
    if (notification.audience === "INDIVIDUAL" && !targetUserId) {
      setNotificationStatus({ kind: "error", message: "個人通知需要先選擇操作對象。" });
      return;
    }
    notificationMutation.mutate({
      audience: notification.audience,
      ...(notification.audience === "INDIVIDUAL" ? { individualUserId: targetUserId } : {}),
      title: notification.title.trim(),
      body: notification.body.trim(),
      important: notification.important,
    });
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">ADMIN OPERATIONS</span><h2>管理操作</h2><p>新增場次、比賽、會員加值與社團通知。</p></div>
        <Link className="button button-secondary heading-action" to="/admin">回到管理總覽</Link>
      </section>

      <section className="panel admin-target-panel">
        <div className="panel-heading"><div><span className="eyebrow">MEMBER TARGET</span><h3>選擇會員</h3></div><span className="count-badge">加值／個人通知使用</span></div>
        <div className="admin-target-fields">
          <label className="form-field">
            <span>搜尋姓名、Portal Identifier 或學號</span>
            <input value={userSearch} onChange={(event) => { setUserSearch(event.target.value); setTargetUserId(""); }} placeholder="至少輸入 2 個字" />
          </label>
          <AdminUserPicker users={users} value={targetUserId} onChange={setTargetUserId} />
        </div>
        {userSearch.trim().length >= 2 && usersQuery.isPending && <p className="form-help">正在搜尋會員…</p>}
        {userSearch.trim().length >= 2 && usersQuery.isSuccess && users.length === 0 && <p className="form-help">找不到符合的會員，請換個關鍵字。</p>}
        {usersQuery.isError && <p className="form-help form-help-error">會員搜尋失敗，請稍後再試。</p>}
      </section>

      <section className="admin-operation-grid">
        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COURT SESSION</span><h3>新增場次</h3></div><span className="operation-icon operation-icon-blue">▦</span></div>
          <form onSubmit={handleSessionSubmit}>
            <div className="form-grid">
              <label className="form-field"><span>開始時間</span><input type="datetime-local" value={session.startsAt} onChange={(event) => setSession((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
              <label className="form-field"><span>結束時間</span><input type="datetime-local" value={session.endsAt} onChange={(event) => setSession((current) => ({ ...current, endsAt: event.target.value }))} required /></label>
              <label className="form-field"><span>球場數</span><input type="number" min="1" max="100" value={session.courtCount} onChange={(event) => setSession((current) => ({ ...current, courtCount: event.target.value }))} required /></label>
              <label className="form-field"><span>會員容量</span><input type="number" min="1" max="1000" value={session.capacity} onChange={(event) => setSession((current) => ({ ...current, capacity: event.target.value }))} required /></label>
              <label className="form-field"><span>場次費用（Token）</span><input type="number" min="0" max="1000000" value={session.fee} onChange={(event) => setSession((current) => ({ ...current, fee: event.target.value }))} required /></label>
            </div>
            <StatusMessage status={sessionStatus} />
            <button className="button button-primary" type="submit" disabled={sessionMutation.isPending}>{sessionMutation.isPending ? "新增中…" : "新增場次"}</button>
          </form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COMPETITION</span><h3>新增比賽公告</h3></div><span className="operation-icon operation-icon-orange">✦</span></div>
          <form onSubmit={handleCompetitionSubmit}>
            <div className="form-grid">
              <label className="form-field form-field-wide"><span>比賽名稱</span><input value={competition.title} onChange={(event) => setCompetition((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
              <label className="form-field"><span>分類</span><input value={competition.category} onChange={(event) => setCompetition((current) => ({ ...current, category: event.target.value }))} required maxLength={100} /></label>
              <label className="form-field"><span>比賽時間</span><input type="datetime-local" value={competition.startsAt} onChange={(event) => setCompetition((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
              <label className="form-field"><span>地點</span><input value={competition.location} onChange={(event) => setCompetition((current) => ({ ...current, location: event.target.value }))} maxLength={200} /></label>
              <label className="form-field"><span>報名連結</span><input type="url" value={competition.registrationUrl} onChange={(event) => setCompetition((current) => ({ ...current, registrationUrl: event.target.value }))} placeholder="https://…" maxLength={2000} /></label>
              <label className="form-field form-field-wide"><span>比賽說明</span><textarea value={competition.description} onChange={(event) => setCompetition((current) => ({ ...current, description: event.target.value }))} rows={4} required maxLength={20000} /></label>
            </div>
            <label className="checkbox-field"><input type="checkbox" checked={competition.publish} onChange={(event) => setCompetition((current) => ({ ...current, publish: event.target.checked }))} /><span>建立後立即發布公告</span></label>
            <StatusMessage status={competitionStatus} />
            <button className="button button-primary" type="submit" disabled={competitionMutation.isPending}>{competitionMutation.isPending ? "新增中…" : "新增比賽公告"}</button>
          </form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">WALLET TOP-UP</span><h3>會員錢包加值</h3></div><span className="operation-icon operation-icon-green">$</span></div>
          <form onSubmit={handleWalletSubmit}>
            <p className="operation-hint">加值會建立不可變更的錢包交易紀錄，並使用冪等鍵避免重複入帳。</p>
            <div className="form-grid">
              <label className="form-field"><span>加值 Token</span><input type="number" min="1" max="1000000" value={wallet.amount} onChange={(event) => setWallet((current) => ({ ...current, amount: event.target.value }))} required /></label>
              <label className="form-field"><span>備註</span><input value={wallet.reason} onChange={(event) => setWallet((current) => ({ ...current, reason: event.target.value }))} maxLength={200} placeholder="例如：現金入帳" /></label>
            </div>
            <StatusMessage status={walletStatus} />
            <button className="button button-primary" type="submit" disabled={walletMutation.isPending || !targetUserId}>{walletMutation.isPending ? "加值中…" : "確認加值"}</button>
          </form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">CLUB NOTIFICATION</span><h3>發布社團通知</h3></div><span className="operation-icon operation-icon-purple">♢</span></div>
          <form onSubmit={handleNotificationSubmit}>
            <div className="form-grid">
              <label className="form-field"><span>通知對象</span><select value={notification.audience} onChange={(event) => setNotification((current) => ({ ...current, audience: event.target.value as AdminNotificationInput["audience"] }))}><option value="ALL_USERS">所有會員</option><option value="PREMIUM_MEMBERS">Premium 會員</option><option value="NORMAL_MEMBERS">一般會員</option><option value="INDIVIDUAL">指定會員</option></select></label>
              <label className="form-field form-field-wide"><span>通知標題</span><input value={notification.title} onChange={(event) => setNotification((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
              <label className="form-field form-field-wide"><span>通知內容</span><textarea value={notification.body} onChange={(event) => setNotification((current) => ({ ...current, body: event.target.value }))} rows={5} required maxLength={10000} /></label>
            </div>
            {notification.audience === "INDIVIDUAL" && <p className="form-help">指定會員會使用上方「選擇會員」的對象。</p>}
            <label className="checkbox-field"><input type="checkbox" checked={notification.important} onChange={(event) => setNotification((current) => ({ ...current, important: event.target.checked }))} /><span>標記為重要通知並寄送 Email（若會員有 Email）</span></label>
            <StatusMessage status={notificationStatus} />
            <button className="button button-primary" type="submit" disabled={notificationMutation.isPending}>{notificationMutation.isPending ? "發布中…" : "發布通知"}</button>
          </form>
        </article>
      </section>
    </div>
  );
}

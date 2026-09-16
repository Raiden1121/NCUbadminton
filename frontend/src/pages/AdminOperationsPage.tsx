import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { AdminUser, MembershipCodeGrant } from "@ncu-mis-badminton/api-contract";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarPlus, KeyRound, Trophy, WalletCards } from "lucide-react";
import {
  ApiClientError,
  createAdminCompetition,
  createAdminCourtSession,
  createAdminMembershipCodes,
  getAdminUsers,
  publishAdminNotification,
  recordAdminCashEntry,
  type AdminCashEntryInput,
  type AdminCompetitionInput,
  type AdminCourtSessionInput,
  type AdminNotificationInput,
} from "../lib/api-client.js";
import { formatAdminUserLabel, toIsoDateHour, toIsoDateTime } from "../lib/admin-operations.js";
import { isSuperAdminRole } from "../lib/roles.js";
import { useCurrentUser } from "../lib/current-user.js";
import {
  addIssuedMembershipCodes,
  clearIssuedMembershipCodes,
  formatMembershipCodeShareText,
  useIssuedMembershipCodes,
} from "../lib/membership-code-vault.js";

type OperationStatus = { kind: "success" | "error"; message: string } | null;

const initialSession = { startsDate: "", startsHour: "", endsDate: "", endsHour: "", courtCount: "2" };
const initialCompetition = { title: "", category: "校內賽", description: "", startsAt: "", location: "", registrationUrl: "", publish: true };
const initialCash = { kind: "TOKEN_TOPUP" as AdminCashEntryInput["kind"], amount: "", description: "" };
const initialNotification = { audience: "ALL_USERS" as AdminNotificationInput["audience"], title: "", body: "", important: false };
const wholeHourOptions = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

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
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">請先搜尋並選擇會員</option>
        {users.map((user) => <option key={user.id} value={user.id}>{formatAdminUserLabel(user)} · {user.membershipTier === "PREMIUM" ? "Premium" : "一般會員"}</option>)}
      </select>
    </label>
  );
}

const grantLabels: Record<MembershipCodeGrant, string> = {
  PREMIUM_MEMBERSHIP: "高級會員",
  ADMIN_ROLE: "管理員",
  SUPER_ADMIN_ROLE: "最高管理員",
};

export function AdminOperationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: me } = useCurrentUser();
  const [session, setSession] = useState(initialSession);
  const [competition, setCompetition] = useState(initialCompetition);
  const [cash, setCash] = useState(initialCash);
  const [codeGrant, setCodeGrant] = useState<MembershipCodeGrant>("PREMIUM_MEMBERSHIP");
  const [codeCount, setCodeCount] = useState("1");
  const issuedCodes = useIssuedMembershipCodes();
  const [notification, setNotification] = useState(initialNotification);
  const [userSearch, setUserSearch] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [sessionStatus, setSessionStatus] = useState<OperationStatus>(null);
  const [competitionStatus, setCompetitionStatus] = useState<OperationStatus>(null);
  const [cashStatus, setCashStatus] = useState<OperationStatus>(null);
  const [codeStatus, setCodeStatus] = useState<OperationStatus>(null);
  const [notificationStatus, setNotificationStatus] = useState<OperationStatus>(null);

  const usersQuery = useQuery({ queryKey: ["admin-users", userSearch], queryFn: () => getAdminUsers(userSearch), enabled: userSearch.trim().length >= 2 });
  const users = usersQuery.data ?? [];
  const grantOptions: MembershipCodeGrant[] = isSuperAdminRole(me?.role)
    ? ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]
    : ["PREMIUM_MEMBERSHIP"];

  const sessionMutation = useMutation({
    mutationFn: (input: AdminCourtSessionInput) => createAdminCourtSession(input),
    onSuccess: async (createdSession) => {
      setSession(initialSession);
      setSessionStatus({ kind: "success", message: `場次已新增，容量 ${createdSession.capacity} 人，已同步到管理總覽。` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["court-sessions"] }),
      ]);
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["admin-dashboard"], type: "all" }),
        queryClient.refetchQueries({ queryKey: ["court-sessions"], type: "all" }),
      ]);
      navigate("/admin");
    },
    onError: (error) => setSessionStatus({ kind: "error", message: errorMessage(error, "場次新增失敗，請稍後再試。") }),
  });

  const competitionMutation = useMutation({
    mutationFn: (input: AdminCompetitionInput) => createAdminCompetition(input),
    onSuccess: async () => {
      setCompetition(initialCompetition);
      setCompetitionStatus({ kind: "success", message: "比賽公告已新增。" });
      await queryClient.invalidateQueries({ queryKey: ["competitions"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => setCompetitionStatus({ kind: "error", message: errorMessage(error, "比賽新增失敗，請稍後再試。") }),
  });

  const codeMutation = useMutation({
    mutationFn: () => createAdminMembershipCodes({ grant: codeGrant, count: Number(codeCount) }),
    onSuccess: (results) => {
      addIssuedMembershipCodes(results);
      setCodeStatus({ kind: "success", message: `已產生 ${results.length} 組${grantLabels[results[0]?.grant ?? codeGrant]}入會碼，請只在需要時交給對方。` });
    },
    onError: (error) => setCodeStatus({ kind: "error", message: errorMessage(error, "入會碼產生失敗，請稍後再試。") }),
  });

  async function copyMembershipCode(code: (typeof issuedCodes)[number]): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatMembershipCodeShareText(code));
      setCodeStatus({ kind: "success", message: "入會碼資訊已複製，可貼到訊息傳給會員。" });
    } catch {
      setCodeStatus({ kind: "error", message: "複製失敗，請直接選取畫面上的入會碼。" });
    }
  }

  async function shareMembershipCode(code: (typeof issuedCodes)[number]): Promise<void> {
    const text = formatMembershipCodeShareText(code);
    if (navigator.share) {
      try {
        await navigator.share({ title: "NCU MIS 羽球社入會碼", text });
      } catch {
        // The user may intentionally close the native share sheet.
      }
      return;
    }
    await copyMembershipCode(code);
  }

  const cashMutation = useMutation({
    mutationFn: () => recordAdminCashEntry({
      kind: cash.kind,
      amount: Number(cash.amount),
      ...(cash.kind === "TOKEN_TOPUP" && targetUserId ? { userId: targetUserId } : {}),
      ...(cash.description.trim() ? { description: cash.description.trim() } : {}),
    }, globalThis.crypto.randomUUID()),
    onSuccess: (entry) => {
      const selectedUser = users.find((user) => user.id === targetUserId);
      setCash(initialCash);
      setCashStatus({ kind: "success", message: cash.kind === "TOKEN_TOPUP"
        ? `已收現金並為 ${selectedUser ? formatAdminUserLabel(selectedUser) : "會員"} 加入 Token。`
        : `${entry.kind === "BALL_PURCHASE" ? "買球" : entry.kind === "COURT_RENTAL" ? "場租" : "現金帳"} 已記錄。` });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => setCashStatus({ kind: "error", message: errorMessage(error, "現金記帳失敗，請稍後再試。") }),
  });

  const notificationMutation = useMutation({
    mutationFn: (input: AdminNotificationInput) => publishAdminNotification(input),
    onSuccess: async (result) => {
      setNotification(initialNotification);
      setNotificationStatus({ kind: "success", message: `通知已發布，送達 ${result.recipientCount} 位會員。` });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => setNotificationStatus({ kind: "error", message: errorMessage(error, "通知發布失敗，請稍後再試。") }),
  });

  function handleSessionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionStatus(null);
    if (!session.startsDate || !session.startsHour || !session.endsDate || !session.endsHour) {
      setSessionStatus({ kind: "error", message: "請選擇開始與結束日期、整點時間。" });
      return;
    }
    sessionMutation.mutate({
      startsAt: toIsoDateHour(session.startsDate, session.startsHour),
      endsAt: toIsoDateHour(session.endsDate, session.endsHour),
      courtCount: Number(session.courtCount),
    });
  }

  function handleCompetitionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCompetitionStatus(null);
    competitionMutation.mutate({
      title: competition.title.trim(), category: competition.category.trim(), description: competition.description.trim(), startsAt: toIsoDateTime(competition.startsAt),
      ...(competition.location.trim() ? { location: competition.location.trim() } : {}),
      ...(competition.registrationUrl.trim() ? { registrationUrl: competition.registrationUrl.trim() } : {}), publish: competition.publish,
    });
  }

  function handleCashSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCashStatus(null);
    if (cash.kind === "TOKEN_TOPUP" && !targetUserId) {
      setCashStatus({ kind: "error", message: "Token 加值需要先選擇會員。" });
      return;
    }
    cashMutation.mutate();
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
      title: notification.title.trim(), body: notification.body.trim(), important: notification.important,
    });
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">ADMIN OPERATIONS</span><h2>管理操作</h2><p>新增場次、公告、入會碼、Token 現金加值與社團記帳。</p></div>
        <Link className="button button-secondary heading-action" to="/admin">回到管理總覽</Link>
      </section>

      <section className="panel admin-target-panel">
        <div className="panel-heading"><div><span className="eyebrow">MEMBER TARGET</span><h3>選擇會員</h3></div><span className="count-badge">Token 加值／個人通知</span></div>
        <div className="admin-target-fields">
          <label className="form-field"><span>搜尋會員姓名或學號</span><input value={userSearch} onChange={(event) => { setUserSearch(event.target.value); setTargetUserId(""); }} placeholder="至少輸入 2 個字" /></label>
          <AdminUserPicker users={users} value={targetUserId} onChange={setTargetUserId} />
        </div>
        {userSearch.trim().length >= 2 && usersQuery.isPending && <p className="form-help">正在搜尋會員…</p>}
        {userSearch.trim().length >= 2 && usersQuery.isSuccess && users.length === 0 && <p className="form-help">找不到符合的會員，請換個關鍵字。</p>}
        {usersQuery.isError && <p className="form-help form-help-error">會員搜尋失敗，請稍後再試。</p>}
      </section>

      <section className="admin-operation-grid">
        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">MEMBERSHIP CODE</span><h3>產生入會碼</h3></div><span className="operation-icon operation-icon-purple"><KeyRound aria-hidden="true" size={20} /></span></div>
          <form onSubmit={(event) => { event.preventDefault(); setCodeStatus(null); const count = Number(codeCount); if (!Number.isInteger(count) || count < 1 || count > 50) { setCodeStatus({ kind: "error", message: "一次只能產生 1 到 50 組入會碼。" }); return; } codeMutation.mutate(); }}>
            <p className="operation-hint">建立後 7 天內可兌換，每組只能使用一次。明碼只保留在目前瀏覽器分頁記憶體。</p>
            <label className="form-field"><span>入會碼種類</span><select value={codeGrant} onChange={(event) => setCodeGrant(event.target.value as MembershipCodeGrant)}>{grantOptions.map((grant) => <option key={grant} value={grant}>{grantLabels[grant]}</option>)}</select></label>
            <label className="form-field"><span>一次產生幾筆</span><input type="number" min="1" max="50" value={codeCount} onChange={(event) => setCodeCount(event.target.value)} required /></label>
            {issuedCodes.length > 0 && <div className="issued-code-list"><div className="issued-code-list-heading"><span>本次分頁已產生 {issuedCodes.length} 組</span><button className="text-button" type="button" onClick={clearIssuedMembershipCodes}>清除</button></div>{issuedCodes.map((code) => <div className="issued-code" key={code.id}><span>{grantLabels[code.grant]} · 有效至 {new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(code.expiresAt))}</span><strong>{code.code}</strong><div className="issued-code-actions"><button className="button button-quiet" type="button" onClick={() => void copyMembershipCode(code)}>複製</button><button className="button button-quiet" type="button" onClick={() => void shareMembershipCode(code)}>分享</button></div></div>)}</div>}
            <StatusMessage status={codeStatus} />
            <button className="button button-primary" type="submit" disabled={codeMutation.isPending}>{codeMutation.isPending ? "產生中…" : "產生入會碼"}</button>
          </form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COURT SESSION</span><h3>新增場次</h3></div><span className="operation-icon operation-icon-blue"><CalendarPlus aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleSessionSubmit}><div className="form-grid">
            <label className="form-field"><span>開始日期</span><input type="date" value={session.startsDate} onChange={(event) => setSession((current) => ({ ...current, startsDate: event.target.value }))} required /></label>
            <label className="form-field"><span>開始整點</span><select value={session.startsHour} onChange={(event) => setSession((current) => ({ ...current, startsHour: event.target.value }))} required><option value="">選擇時間</option>{wholeHourOptions.map((hour) => <option key={hour} value={hour}>{hour}:00</option>)}</select></label>
            <label className="form-field"><span>結束日期</span><input type="date" value={session.endsDate} onChange={(event) => setSession((current) => ({ ...current, endsDate: event.target.value }))} required /></label>
            <label className="form-field"><span>結束整點</span><select value={session.endsHour} onChange={(event) => setSession((current) => ({ ...current, endsHour: event.target.value }))} required><option value="">選擇時間</option>{wholeHourOptions.map((hour) => <option key={hour} value={hour}>{hour}:00</option>)}</select></label>
            <label className="form-field"><span>球場數</span><input type="number" min="1" max="100" value={session.courtCount} onChange={(event) => setSession((current) => ({ ...current, courtCount: event.target.value }))} required /></label>
          </div><p className="operation-hint session-pricing-note">每面場地固定 8 人，目前容量：{Math.max(1, Number(session.courtCount) || 1) * 8} 人。Admin 免費；Premium NT$30／小時；一般會員 NT$60／小時。</p><StatusMessage status={sessionStatus} /><button className="button button-primary" type="submit" disabled={sessionMutation.isPending}>{sessionMutation.isPending ? "新增中…" : "新增場次"}</button></form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">CASH ACCOUNTING</span><h3>管理記帳</h3></div><span className="operation-icon operation-icon-green"><WalletCards aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleCashSubmit}>
            <p className="operation-hint">所有現金收入／支出都會留下不可變更的帳務紀錄；Token 加值會同時更新會員錢包。</p>
            <div className="form-grid">
              <label className="form-field"><span>帳務項目</span><select value={cash.kind} onChange={(event) => setCash((current) => ({ ...current, kind: event.target.value as AdminCashEntryInput["kind"] }))}><option value="TOKEN_TOPUP">會員 Token 加值（現金收入）</option><option value="BALL_PURCHASE">買球（現金支出）</option><option value="COURT_RENTAL">場租（現金支出）</option><option value="OTHER_INCOME">其他收入</option><option value="OTHER_EXPENSE">其他支出</option></select></label>
              <label className="form-field"><span>金額／Token</span><input type="number" min="1" max="1000000" value={cash.amount} onChange={(event) => setCash((current) => ({ ...current, amount: event.target.value }))} required /></label>
              <label className="form-field"><span>備註</span><input value={cash.description} onChange={(event) => setCash((current) => ({ ...current, description: event.target.value }))} maxLength={500} placeholder="例如：2026 春季新球" /></label>
            </div>
            {cash.kind === "TOKEN_TOPUP" && <p className="form-help">請在上方選擇會員；會員以現金交給 Admin 後，才登記 Token 加值。</p>}
            <StatusMessage status={cashStatus} /><button className="button button-primary" type="submit" disabled={cashMutation.isPending || (cash.kind === "TOKEN_TOPUP" && !targetUserId)}>{cashMutation.isPending ? "記錄中…" : "確認記帳"}</button>
          </form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COMPETITION</span><h3>新增比賽公告</h3></div><span className="operation-icon operation-icon-orange"><Trophy aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleCompetitionSubmit}><div className="form-grid">
            <label className="form-field form-field-wide"><span>比賽名稱</span><input value={competition.title} onChange={(event) => setCompetition((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
            <label className="form-field"><span>分類</span><input value={competition.category} onChange={(event) => setCompetition((current) => ({ ...current, category: event.target.value }))} required maxLength={100} /></label>
            <label className="form-field"><span>比賽時間</span><input type="datetime-local" value={competition.startsAt} onChange={(event) => setCompetition((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
            <label className="form-field"><span>地點</span><input value={competition.location} onChange={(event) => setCompetition((current) => ({ ...current, location: event.target.value }))} maxLength={200} /></label>
            <label className="form-field"><span>報名連結</span><input type="url" value={competition.registrationUrl} onChange={(event) => setCompetition((current) => ({ ...current, registrationUrl: event.target.value }))} placeholder="https://…" maxLength={2000} /></label>
            <label className="form-field form-field-wide"><span>比賽說明</span><textarea value={competition.description} onChange={(event) => setCompetition((current) => ({ ...current, description: event.target.value }))} rows={4} required maxLength={20000} /></label>
          </div><label className="checkbox-field"><input type="checkbox" checked={competition.publish} onChange={(event) => setCompetition((current) => ({ ...current, publish: event.target.checked }))} /><span>建立後立即發布公告</span></label><StatusMessage status={competitionStatus} /><button className="button button-primary" type="submit" disabled={competitionMutation.isPending}>{competitionMutation.isPending ? "新增中…" : "新增比賽公告"}</button></form>
        </article>

        <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">CLUB NOTIFICATION</span><h3>發布社團通知</h3></div><span className="operation-icon operation-icon-purple"><Bell aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleNotificationSubmit}><div className="form-grid">
            <label className="form-field"><span>通知對象</span><select value={notification.audience} onChange={(event) => setNotification((current) => ({ ...current, audience: event.target.value as AdminNotificationInput["audience"] }))}><option value="ALL_USERS">所有會員</option><option value="PREMIUM_MEMBERS">Premium 會員</option><option value="NORMAL_MEMBERS">一般會員</option><option value="INDIVIDUAL">指定會員</option></select></label>
            <label className="form-field form-field-wide"><span>通知標題</span><input value={notification.title} onChange={(event) => setNotification((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
            <label className="form-field form-field-wide"><span>通知內容</span><textarea value={notification.body} onChange={(event) => setNotification((current) => ({ ...current, body: event.target.value }))} rows={5} required maxLength={10000} /></label>
          </div>{notification.audience === "INDIVIDUAL" && <p className="form-help">指定會員會使用上方「選擇會員」的對象。</p>}<label className="checkbox-field"><input type="checkbox" checked={notification.important} onChange={(event) => setNotification((current) => ({ ...current, important: event.target.checked }))} /><span>標記為重要通知並寄送 Email（若會員有 Email）</span></label><StatusMessage status={notificationStatus} /><button className="button button-primary" type="submit" disabled={notificationMutation.isPending}>{notificationMutation.isPending ? "發布中…" : "發布通知"}</button></form>
        </article>
      </section>
    </div>
  );
}

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import type { AdminUser, MembershipCodeGrant } from "@ncu-mis-badminton/api-contract";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, CalendarPlus, KeyRound, ReceiptText, Trophy, WalletCards, type LucideIcon } from "lucide-react";
import {
  ApiClientError,
  createAdminCompetition,
  createAdminCourtSession,
  createAdminMembershipCodes,
  getAdminWallet,
  getAdminUsers,
  publishAdminNotification,
  recordAdminCashEntry,
  refundAdminWallets,
  topUpAdminWallets,
  type AdminCashEntryInput,
  type AdminCompetitionInput,
  type AdminCourtSessionInput,
  type AdminNotificationInput,
} from "../lib/api-client.js";
import { formatAdminUserLabel, toIsoDate, toIsoDateHour } from "../lib/admin-operations.js";
import { isAdminRole, isSuperAdminRole } from "../lib/roles.js";
import { useCurrentUser } from "../lib/current-user.js";
import { ADMIN_OPERATION_TABS, parseAdminOperation, type AdminOperationId } from "../lib/admin-operation-menu.js";
import {
  addIssuedMembershipCodes,
  clearIssuedMembershipCodes,
  formatMembershipCodeShareText,
  useIssuedMembershipCodes,
} from "../lib/membership-code-vault.js";

type OperationStatus = { kind: "success" | "error"; message: string } | null;

const initialSession = { startsDate: "", startsHour: "", endsHour: "", courtCount: "2" };
const initialCompetition = { title: "", category: "校內賽", description: "", startsAt: "", location: "", registrationUrl: "", publish: true };
const initialTopUp = { amount: "" };
type WalletOperation = "TOPUP" | "REFUND";
const initialCash = { kind: "BALL_PURCHASE" as AdminCashEntryInput["kind"], amount: "", description: "" };
const initialNotification = { audience: "ALL_USERS" as AdminNotificationInput["audience"], title: "", body: "", important: false, sendEmail: false };
const wholeHourOptions = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function StatusMessage({ status }: { status: OperationStatus }) {
  if (!status) return null;
  return <div className={status.kind === "error" ? "inline-error" : "inline-success"} role={status.kind === "error" ? "alert" : "status"}>{status.message}</div>;
}

function adminUserStatusLabel(user: AdminUser): string {
  if (isAdminRole(user.role)) return user.role === "SUPER_ADMIN" ? "最高管理員" : "管理員";
  return user.membershipTier === "PREMIUM" ? "Premium 會員" : "一般會員";
}

function AdminUserPicker({ users, value, onChange, balanceByUserId, balanceLoading, balanceError }: { users: AdminUser[]; value: AdminUser[]; onChange: (value: AdminUser[]) => void; balanceByUserId: ReadonlyMap<string, number> | null; balanceLoading: boolean; balanceError: boolean }) {
  const selectedIds = new Set(value.map((user) => user.id));

  return (
    <div className="form-field member-picker-field">
      <span>操作對象（可多選）</span>
      <div className="member-picker" role="group" aria-label="會員選擇">
        {users.length === 0 ? <p className="form-help">請先搜尋會員，搜尋結果會出現在這裡。</p> : users.map((user) => <label className="member-option" key={user.id}><input type="checkbox" checked={selectedIds.has(user.id)} onChange={() => onChange(selectedIds.has(user.id) ? value.filter((selected) => selected.id !== user.id) : [...value, user])} /><span><strong>{formatAdminUserLabel(user)}</strong><small>{adminUserStatusLabel(user)}{user.email ? ` · ${user.email}` : " · 尚未提供 Email"}</small>{balanceByUserId && <small>{balanceLoading ? "目前 Token 餘額讀取中…" : balanceError ? "目前 Token 餘額讀取失敗" : balanceByUserId.has(user.id) ? `目前 Token 餘額：${balanceByUserId.get(user.id)}` : "目前 Token 餘額尚未載入"}</small>}</span></label>)}
      </div>
    </div>
  );
}

function MemberTargetPanel({
  title,
  hint,
  emptyMessage,
  users,
  value,
  onChange,
  search,
  onSearchChange,
  isPending,
  isSuccess,
  isError,
  balanceByUserId,
  balanceLoading,
  balanceError,
  matchedUserCount,
  ineligibleMessage,
}: {
  title: string;
  hint: string;
  emptyMessage: string;
  users: AdminUser[];
  value: AdminUser[];
  onChange: (value: AdminUser[]) => void;
  search: string;
  onSearchChange: (value: string) => void;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  balanceByUserId: ReadonlyMap<string, number> | null;
  balanceLoading: boolean;
  balanceError: boolean;
  matchedUserCount?: number;
  ineligibleMessage?: string;
}) {
  return (
    <section className="panel admin-target-panel admin-target-panel-inline">
      <div className="panel-heading"><div><span className="eyebrow">MEMBER TARGET</span><h3>{title}</h3></div><span className="count-badge">已選 {value.length} 位</span></div>
      <p className="operation-hint">{hint}</p>
      <div className="admin-target-fields">
        <label className="form-field"><span>搜尋會員姓名、學號或 Email</span><input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="至少輸入 2 個字或學號" /></label>
        <AdminUserPicker users={users} value={value} onChange={onChange} balanceByUserId={balanceByUserId} balanceLoading={balanceLoading} balanceError={balanceError} />
      </div>
      {value.length > 0 && <div className="selected-member-list" aria-label="已選會員">{value.map((user) => <button className="selected-member-chip" type="button" key={user.id} onClick={() => onChange(value.filter((selected) => selected.id !== user.id))}>{formatAdminUserLabel(user)} ×</button>)}</div>}
      {search.trim().length >= 2 && isPending && <p className="form-help">正在搜尋會員…</p>}
      {search.trim().length >= 2 && isSuccess && users.length === 0 && <p className="form-help">{(matchedUserCount ?? 0) > 0 ? ineligibleMessage ?? emptyMessage : emptyMessage}</p>}
      {isError && <p className="form-help form-help-error">會員搜尋失敗，請稍後再試。</p>}
    </section>
  );
}

function AdminOperationMenu({ activeOperation, onChange }: { activeOperation: AdminOperationId; onChange: (value: AdminOperationId) => void }) {
  const icons: Record<AdminOperationId, LucideIcon> = {
    "membership-code": KeyRound,
    "court-session": CalendarPlus,
    "token-topup": WalletCards,
    "cash-accounting": ReceiptText,
    competition: Trophy,
    notification: Bell,
  };

  return (
    <nav className="admin-operation-menu" aria-label="管理操作功能">
      <div className="admin-operation-menu-scroll" role="tablist" aria-label="管理操作選單">
        {ADMIN_OPERATION_TABS.map((tab) => {
          const Icon = icons[tab.id];
          const active = activeOperation === tab.id;
          return <button className={active ? "admin-operation-tab admin-operation-tab-active" : "admin-operation-tab"} type="button" role="tab" aria-selected={active} key={tab.id} onClick={() => onChange(tab.id)}><Icon aria-hidden="true" size={17} /><span>{tab.label}</span></button>;
        })}
      </div>
    </nav>
  );
}

function membershipCodeEmailStatusLabel(status: string): string {
  return ({ NOT_REQUESTED: "未寄送", PENDING: "Email 待寄送", PROCESSING: "Email 寄送中", SENT: "Email 已寄出", FAILED: "Email 寄送失敗", SKIPPED_NO_EMAIL: "無法寄送：會員沒有 Email" } as Record<string, string>)[status] ?? status;
}

const grantLabels: Record<MembershipCodeGrant, string> = {
  PREMIUM_MEMBERSHIP: "高級會員",
  ADMIN_ROLE: "管理員",
  SUPER_ADMIN_ROLE: "最高管理員",
};

export function AdminOperationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: me } = useCurrentUser();
  const [session, setSession] = useState(initialSession);
  const [competition, setCompetition] = useState(initialCompetition);
  const [topUp, setTopUp] = useState(initialTopUp);
  const [walletOperation, setWalletOperation] = useState<WalletOperation>("TOPUP");
  const [cash, setCash] = useState(initialCash);
  const [codeGrant, setCodeGrant] = useState<MembershipCodeGrant>("PREMIUM_MEMBERSHIP");
  const [codeCount, setCodeCount] = useState("1");
  const [codeTargetingEnabled, setCodeTargetingEnabled] = useState(true);
  const [selectedCodeUsers, setSelectedCodeUsers] = useState<AdminUser[]>([]);
  const issuedCodes = useIssuedMembershipCodes();
  const [notification, setNotification] = useState(initialNotification);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<AdminUser[]>([]);
  const [walletIdempotencyKey, setWalletIdempotencyKey] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<OperationStatus>(null);
  const [competitionStatus, setCompetitionStatus] = useState<OperationStatus>(null);
  const [topUpStatus, setTopUpStatus] = useState<OperationStatus>(null);
  const [cashStatus, setCashStatus] = useState<OperationStatus>(null);
  const [codeStatus, setCodeStatus] = useState<OperationStatus>(null);
  const [notificationStatus, setNotificationStatus] = useState<OperationStatus>(null);
  const activeOperation = parseAdminOperation(searchParams.get("operation"));

  useEffect(() => {
    setSelectedUsers([]);
    setUserSearch("");
    setWalletIdempotencyKey(null);
  }, [activeOperation]);

  const usersQuery = useQuery({ queryKey: ["admin-users", userSearch], queryFn: () => getAdminUsers(userSearch), enabled: userSearch.trim().length >= 2 });
  const users = usersQuery.data ?? [];
  const normalMembers = users.filter((user) => user.role === "MEMBER" && user.membershipTier === "NORMAL");
  const tokenUsers = users.filter((user) => user.role === "MEMBER");
  const walletBalanceQueries = useQueries({
    queries: activeOperation === "token-topup" && walletOperation === "REFUND"
      ? selectedUsers.map((user) => ({ queryKey: ["admin-wallet", user.id], queryFn: () => getAdminWallet(user.id) }))
      : [],
  });
  const walletBalanceByUserId = new Map<string, number>();
  walletBalanceQueries.forEach((query, index) => {
    const user = selectedUsers[index];
    if (user && query.data) walletBalanceByUserId.set(user.id, query.data.balance);
  });
  const walletBalanceLoading = walletBalanceQueries.some((query) => query.isPending);
  const walletBalanceError = walletBalanceQueries.some((query) => query.isError);
  const grantOptions: MembershipCodeGrant[] = isSuperAdminRole(me?.role)
    ? ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]
    : ["PREMIUM_MEMBERSHIP"];
  const roleCodeRequiresTarget = codeGrant !== "PREMIUM_MEMBERSHIP";
  const codeUsesTargeting = roleCodeRequiresTarget || codeTargetingEnabled;

  const sessionMutation = useMutation({
    mutationFn: (input: AdminCourtSessionInput) => createAdminCourtSession(input),
    onSuccess: async (createdSessions) => {
      setSession(initialSession);
      const capacity = createdSessions[0]?.capacity ?? 0;
      setSessionStatus({ kind: "success", message: `已新增 ${createdSessions.length} 個一小時場次，每場容量 ${capacity} 人，已同步到管理總覽。` });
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
    mutationFn: () => {
      const targeted = codeUsesTargeting;
      return createAdminMembershipCodes({
        grant: codeGrant,
        count: targeted ? selectedCodeUsers.length : Number(codeCount),
        ...(targeted ? { recipientUserIds: selectedCodeUsers.map((user) => user.id) } : {}),
      });
    },
    onSuccess: (results) => {
      addIssuedMembershipCodes(results);
      const targeted = results.some((result) => result.recipient !== null);
      if (targeted) setSelectedCodeUsers([]);
      void queryClient.invalidateQueries({ queryKey: ["admin-membership-codes"] });
      const queued = results.filter((result) => result.emailStatus === "PENDING").length;
      const skipped = results.filter((result) => result.emailStatus === "SKIPPED_NO_EMAIL").length;
      setCodeStatus({ kind: "success", message: targeted
        ? `已為 ${results.length} 位會員建立入會碼與站內通知；${queued} 組另排入 Email，${skipped} 位沒有 Email。`
        : `已產生 ${results.length} 組${grantLabels[results[0]?.grant ?? codeGrant]}入會碼，請只在需要時交給對方。` });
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

  const topUpMutation = useMutation({
    mutationFn: (idempotencyKey: string) => topUpAdminWallets({
      userIds: selectedUsers.map((user) => user.id),
      amount: Number(topUp.amount),
    }, idempotencyKey),
    onSuccess: async (results) => {
      setTopUp(initialTopUp);
      setSelectedUsers([]);
      setWalletIdempotencyKey(null);
      setTopUpStatus({ kind: "success", message: `已為 ${results.length} 位會員各加值 ${Number(topUp.amount)} Token，並新增現金收入記帳。` });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-accounting"] });
    },
    onError: (error) => setTopUpStatus({ kind: "error", message: errorMessage(error, "Token 加值失敗，所有會員都未完成加值。") }),
  });

  const refundMutation = useMutation({
    mutationFn: (idempotencyKey: string) => refundAdminWallets({
      userIds: selectedUsers.map((user) => user.id),
      amount: Number(topUp.amount),
    }, idempotencyKey),
    onSuccess: async (results) => {
      const amount = Number(topUp.amount);
      setTopUp(initialTopUp);
      setSelectedUsers([]);
      setWalletIdempotencyKey(null);
      setTopUpStatus({ kind: "success", message: `已為 ${results.length} 位會員各退款 ${amount} Token，並新增現金支出記帳。` });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-accounting"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
    },
    onError: (error) => setTopUpStatus({ kind: "error", message: errorMessage(error, "Token 退款失敗，所有會員都未完成退款。") }),
  });

  const cashMutation = useMutation({
    mutationFn: () => recordAdminCashEntry({
      kind: cash.kind,
      amount: Number(cash.amount),
      ...(cash.description.trim() ? { description: cash.description.trim() } : {}),
    }, globalThis.crypto.randomUUID()),
    onSuccess: (entry) => {
      setCash(initialCash);
      setCashStatus({ kind: "success", message: `${entry.kind === "BALL_PURCHASE" ? "買球" : entry.kind === "COURT_RENTAL" ? "場租" : "現金帳"} 已記錄。` });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => setCashStatus({ kind: "error", message: errorMessage(error, "現金記帳失敗，請稍後再試。") }),
  });

  const notificationMutation = useMutation({
    mutationFn: (input: AdminNotificationInput) => publishAdminNotification(input),
    onSuccess: async (result) => {
      setNotification(initialNotification);
      setSelectedUsers([]);
      setNotificationStatus({ kind: "success", message: `通知已發布，送達 ${result.recipientCount} 位會員。` });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => setNotificationStatus({ kind: "error", message: errorMessage(error, "通知發布失敗，請稍後再試。") }),
  });

  function handleSessionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionStatus(null);
    if (!session.startsDate || !session.startsHour || !session.endsHour) {
      setSessionStatus({ kind: "error", message: "請選擇日期與開始、結束整點時間。" });
      return;
    }
    sessionMutation.mutate({
      startsAt: toIsoDateHour(session.startsDate, session.startsHour),
      endsAt: toIsoDateHour(session.startsDate, session.endsHour),
      courtCount: Number(session.courtCount),
    });
  }

  function handleCompetitionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCompetitionStatus(null);
    competitionMutation.mutate({
      title: competition.title.trim(), category: competition.category.trim(), description: competition.description.trim(), startsAt: toIsoDate(competition.startsAt),
      ...(competition.location.trim() ? { location: competition.location.trim() } : {}),
      ...(competition.registrationUrl.trim() ? { registrationUrl: competition.registrationUrl.trim() } : {}), publish: competition.publish,
    });
  }

  function handleTopUpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTopUpStatus(null);
    if (selectedUsers.length === 0) {
      setTopUpStatus({ kind: "error", message: "請至少選擇一位會員。" });
      return;
    }
    const idempotencyKey = walletIdempotencyKey ?? globalThis.crypto.randomUUID();
    if (!walletIdempotencyKey) setWalletIdempotencyKey(idempotencyKey);
    if (walletOperation === "REFUND") {
      refundMutation.mutate(idempotencyKey);
      return;
    }
    topUpMutation.mutate(idempotencyKey);
  }

  function handleCashSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCashStatus(null);
    cashMutation.mutate();
  }

  function handleNotificationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotificationStatus(null);
    if (notification.audience === "INDIVIDUAL" && selectedUsers.length === 0) {
      setNotificationStatus({ kind: "error", message: "指定會員通知至少要選擇一位會員。" });
      return;
    }
    notificationMutation.mutate({
      audience: notification.audience,
      ...(notification.audience === "INDIVIDUAL" ? { individualUserIds: selectedUsers.map((user) => user.id) } : {}),
      title: notification.title.trim(), body: notification.body.trim(), important: notification.important, sendEmail: notification.sendEmail,
    });
  }

  function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCodeStatus(null);
    const targeted = codeUsesTargeting;
    if (targeted && selectedCodeUsers.length === 0) {
      setCodeStatus({ kind: "error", message: roleCodeRequiresTarget ? "管理員角色入會碼必須指定會員。" : "請至少選擇一位一般會員。" });
      return;
    }
    const count = targeted ? selectedCodeUsers.length : Number(codeCount);
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setCodeStatus({ kind: "error", message: "一次只能產生 1 到 50 組入會碼。" });
      return;
    }
    codeMutation.mutate();
  }

  function changeOperation(operation: AdminOperationId): void {
    setSearchParams({ operation }, { replace: true });
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">ADMIN OPERATIONS</span><h2>管理操作</h2><p>新增場次、公告、入會碼、Token 現金加值與系羽記帳。</p></div>
      </section>

      <AdminOperationMenu activeOperation={activeOperation} onChange={changeOperation} />

      <section className="admin-operation-grid admin-operation-grid-single">
        {activeOperation === "membership-code" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">MEMBERSHIP CODE</span><h3>產生入會碼</h3></div><div className="operation-heading-actions"><Link className="text-link" to="/admin/membership-codes">查看全部</Link><span className="operation-icon operation-icon-purple"><KeyRound aria-hidden="true" size={20} /></span></div></div>
          <form onSubmit={handleCodeSubmit}>
            <p className="operation-hint">建立後 7 天內可兌換，每組只能使用一次。入會碼會保留在後台清單；指定會員會在站內通知收到代碼。</p>
            <label className="form-field"><span>入會碼種類</span><select value={codeGrant} onChange={(event) => { const nextGrant = event.target.value as MembershipCodeGrant; setCodeGrant(nextGrant); setCodeTargetingEnabled(nextGrant !== "PREMIUM_MEMBERSHIP" || codeTargetingEnabled); setSelectedCodeUsers([]); }}>{grantOptions.map((grant) => <option key={grant} value={grant}>{grantLabels[grant]}</option>)}</select></label>
            {codeGrant === "PREMIUM_MEMBERSHIP" && <div className="operation-choice-group" role="radiogroup" aria-label="入會碼交付方式">
              <label className={codeTargetingEnabled ? "operation-choice operation-choice-active" : "operation-choice"}><input type="radio" name="membership-code-delivery" checked={codeTargetingEnabled} onChange={() => setCodeTargetingEnabled(true)} /><span><strong>指定一般會員並通知</strong><small>每位會員一組，站內通知會附入會碼；有 Email 時也會寄送。</small></span></label>
              <label className={!codeTargetingEnabled ? "operation-choice operation-choice-active" : "operation-choice"}><input type="radio" name="membership-code-delivery" checked={!codeTargetingEnabled} onChange={() => { setCodeTargetingEnabled(false); setSelectedCodeUsers([]); }} /><span><strong>通用入會碼，手動分享</strong><small>產生後可複製或使用手機分享。</small></span></label>
            </div>}
            {codeUsesTargeting ? <MemberTargetPanel title={roleCodeRequiresTarget ? "選擇授予會員" : "選擇一般會員"} hint={roleCodeRequiresTarget ? "管理員角色入會碼會綁定指定會員，只有該 Portal 帳號可以兌換；代碼會顯示在對方的站內通知。" : "每位選取的目前一般會員會取得一組獨立入會碼，代碼會顯示在對方的站內通知；有 Email 時也會排入寄信。"} emptyMessage="找不到符合的一般會員。" users={normalMembers} value={selectedCodeUsers} onChange={setSelectedCodeUsers} search={userSearch} onSearchChange={setUserSearch} isPending={usersQuery.isPending} isSuccess={usersQuery.isSuccess} isError={usersQuery.isError} balanceByUserId={null} balanceLoading={false} balanceError={false} matchedUserCount={users.length} ineligibleMessage="已找到帳號，但指定入會碼只適用目前的一般會員。" /> : <label className="form-field"><span>一次產生幾筆</span><input type="number" min="1" max="50" value={codeCount} onChange={(event) => setCodeCount(event.target.value)} required /> </label>}
            {codeUsesTargeting && <p className="form-help">目前已選 {selectedCodeUsers.length} 位；送出後會為每位會員產生一組專屬代碼。</p>}
            {issuedCodes.length > 0 && <div className="issued-code-list"><div className="issued-code-list-heading"><span>本次已產生 {issuedCodes.length} 組</span><button className="text-button" type="button" onClick={() => { clearIssuedMembershipCodes(); setCodeStatus(null); }}>清除</button></div>{issuedCodes.map((code) => <div className="issued-code" key={code.id}><span>{grantLabels[code.grant]} · 有效至 {new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(code.expiresAt))}</span>{code.recipient && <small className="issued-code-recipient">站內通知已建立給 {code.recipient.name}{code.recipient.email ? ` · ${code.recipient.email}` : ""} · Email：{membershipCodeEmailStatusLabel(code.emailStatus)}</small>}<strong>{code.code}</strong><div className="issued-code-actions"><button className="button button-quiet" type="button" onClick={() => void copyMembershipCode(code)}>複製</button><button className="button button-quiet" type="button" onClick={() => void shareMembershipCode(code)}>分享</button></div></div>)}</div>}
            <StatusMessage status={codeStatus} />
            <button className="button button-primary" type="submit" disabled={codeMutation.isPending || (codeUsesTargeting && selectedCodeUsers.length === 0)}>{codeMutation.isPending ? "產生中…" : "產生入會碼"}</button>
          </form>
        </article>}

        {activeOperation === "court-session" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COURT SESSION</span><h3>新增場次</h3></div><span className="operation-icon operation-icon-blue"><CalendarPlus aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleSessionSubmit}><div className="form-grid">
            <label className="form-field"><span>開始日期</span><input type="date" value={session.startsDate} onChange={(event) => setSession((current) => ({ ...current, startsDate: event.target.value }))} required /></label>
            <label className="form-field"><span>開始整點</span><select value={session.startsHour} onChange={(event) => setSession((current) => ({ ...current, startsHour: event.target.value }))} required><option value="">選擇時間</option>{wholeHourOptions.map((hour) => <option key={hour} value={hour}>{hour}:00</option>)}</select></label>
            <label className="form-field"><span>結束整點</span><select value={session.endsHour} onChange={(event) => setSession((current) => ({ ...current, endsHour: event.target.value }))} required><option value="">選擇時間</option>{wholeHourOptions.map((hour) => <option key={hour} value={hour}>{hour}:00</option>)}</select></label>
            <label className="form-field"><span>球場數</span><input type="number" min="1" max="100" value={session.courtCount} onChange={(event) => setSession((current) => ({ ...current, courtCount: event.target.value }))} required /></label>
          </div><p className="operation-hint session-pricing-note">場次日期固定使用開始日期。每面場地固定 8 人，目前容量：{Math.max(1, Number(session.courtCount) || 1) * 8} 人。每筆場次固定 1 小時；若選擇 2 小時，系統會自動建立同一天連續的兩個一小時時段。Admin 免費；Premium NT$30／小時；一般會員 NT$60／小時。</p><StatusMessage status={sessionStatus} /><button className="button button-primary" type="submit" disabled={sessionMutation.isPending}>{sessionMutation.isPending ? "新增中…" : "新增場次"}</button></form>
        </article>}

        {activeOperation === "token-topup" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">TOKEN WALLET</span><h3>{walletOperation === "REFUND" ? "會員 Token 退款" : "會員 Token 加值"}</h3></div><span className="operation-icon operation-icon-green"><WalletCards aria-hidden="true" size={20} /></span></div>
          <div className="operation-choice-group operation-choice-group-inline" role="radiogroup" aria-label="Token 錢包操作">
            <label className={walletOperation === "TOPUP" ? "operation-choice operation-choice-active" : "operation-choice"}><input type="radio" name="wallet-operation" checked={walletOperation === "TOPUP"} onChange={() => { setWalletOperation("TOPUP"); setSelectedUsers([]); setWalletIdempotencyKey(null); setTopUpStatus(null); }} /><span><strong>會員 Token 加值</strong><small>會員交現金後，增加 Token 並新增現金收入記帳。</small></span></label>
            <label className={walletOperation === "REFUND" ? "operation-choice operation-choice-active" : "operation-choice"}><input type="radio" name="wallet-operation" checked={walletOperation === "REFUND"} onChange={() => { setWalletOperation("REFUND"); setSelectedUsers([]); setWalletIdempotencyKey(null); setTopUpStatus(null); }} /><span><strong>會員 Token 退款</strong><small>查詢目前 Token 餘額，退款後扣除 Token 並新增現金支出記帳。</small></span></label>
          </div>
          <MemberTargetPanel title={walletOperation === "REFUND" ? "選擇退款會員" : "選擇加值會員"} hint={walletOperation === "REFUND" ? "可一次選擇多位會員；每位會員會扣除相同數量的 Token。只要其中一位餘額不足，整批退款都不會完成。" : "會員交現金給 Admin 後，在這裡選取一位或多位會員；輸入的數量會套用到每位會員，並各自新增現金收入記帳。"} emptyMessage="找不到符合的會員，請換個關鍵字。" users={tokenUsers} value={selectedUsers} onChange={(next) => { setSelectedUsers(next); setWalletIdempotencyKey(null); }} search={userSearch} onSearchChange={setUserSearch} isPending={usersQuery.isPending} isSuccess={usersQuery.isSuccess} isError={usersQuery.isError} balanceByUserId={walletOperation === "REFUND" ? walletBalanceByUserId : null} balanceLoading={walletOperation === "REFUND" ? walletBalanceLoading : false} balanceError={walletOperation === "REFUND" ? walletBalanceError : false} matchedUserCount={users.length} ineligibleMessage="已找到帳號，但管理員不能進行會員 Token 加值或退款；請搜尋 MEMBER 會員。" />
          <form onSubmit={handleTopUpSubmit}>
            <div className="form-grid">
              <label className="form-field"><span>{walletOperation === "REFUND" ? "每位會員退款 Token" : "每位會員加值 Token"}</span><input type="number" min="1" max="1000000" value={topUp.amount} onChange={(event) => { setTopUp((current) => ({ ...current, amount: event.target.value })); setWalletIdempotencyKey(null); }} required /></label>
            </div>
            <p className="form-help">目前已選 {selectedUsers.length} 位會員；整批操作會以同一筆提交完成，失敗時不會只完成部分會員。</p>
            <StatusMessage status={topUpStatus} /><button className="button button-primary" type="submit" disabled={topUpMutation.isPending || refundMutation.isPending || selectedUsers.length === 0 || (walletOperation === "REFUND" && (walletBalanceLoading || walletBalanceError))}>{topUpMutation.isPending || refundMutation.isPending ? (walletOperation === "REFUND" ? "退款中…" : "加值中…") : (walletOperation === "REFUND" ? "確認退款並記帳" : "確認加值並記帳")}</button>
          </form>
        </article>}

        {activeOperation === "cash-accounting" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">CASH ACCOUNTING</span><h3>管理記帳</h3></div><span className="operation-icon operation-icon-green"><WalletCards aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleCashSubmit}>
            <p className="operation-hint">記錄買球、場租與其他現金收入／支出。會員 Token 加值請使用獨立的加值區塊。</p>
            <div className="form-grid">
              <label className="form-field"><span>帳務項目</span><select value={cash.kind} onChange={(event) => setCash((current) => ({ ...current, kind: event.target.value as AdminCashEntryInput["kind"] }))}><option value="BALL_PURCHASE">買球（現金支出）</option><option value="COURT_RENTAL">場租（現金支出）</option><option value="OTHER_INCOME">其他收入</option><option value="OTHER_EXPENSE">其他支出</option></select></label>
              <label className="form-field"><span>金額</span><input type="number" min="1" max="1000000" value={cash.amount} onChange={(event) => setCash((current) => ({ ...current, amount: event.target.value }))} required /></label>
              <label className="form-field form-field-wide"><span>備註</span><input value={cash.description} onChange={(event) => setCash((current) => ({ ...current, description: event.target.value }))} maxLength={500} placeholder="例如：2026 春季新球" /></label>
            </div>
            <StatusMessage status={cashStatus} /><button className="button button-primary" type="submit" disabled={cashMutation.isPending}>{cashMutation.isPending ? "記錄中…" : "確認記帳"}</button>
          </form>
        </article>}

        {activeOperation === "competition" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">COMPETITION</span><h3>新增比賽公告</h3></div><span className="operation-icon operation-icon-orange"><Trophy aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleCompetitionSubmit}><div className="form-grid">
            <label className="form-field form-field-wide"><span>比賽名稱</span><input value={competition.title} onChange={(event) => setCompetition((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
            <label className="form-field"><span>分類</span><input value={competition.category} onChange={(event) => setCompetition((current) => ({ ...current, category: event.target.value }))} required maxLength={100} /></label>
            <label className="form-field"><span>比賽日期</span><input type="date" value={competition.startsAt} onChange={(event) => setCompetition((current) => ({ ...current, startsAt: event.target.value }))} required /></label>
            <label className="form-field"><span>地點</span><input value={competition.location} onChange={(event) => setCompetition((current) => ({ ...current, location: event.target.value }))} maxLength={200} /></label>
            <label className="form-field"><span>報名連結</span><input type="url" value={competition.registrationUrl} onChange={(event) => setCompetition((current) => ({ ...current, registrationUrl: event.target.value }))} placeholder="https://…" maxLength={2000} /></label>
            <label className="form-field form-field-wide"><span>比賽說明</span><textarea value={competition.description} onChange={(event) => setCompetition((current) => ({ ...current, description: event.target.value }))} rows={4} required maxLength={20000} /></label>
          </div><label className="checkbox-field"><input type="checkbox" checked={competition.publish} onChange={(event) => setCompetition((current) => ({ ...current, publish: event.target.checked }))} /><span>建立後立即發布公告</span></label><StatusMessage status={competitionStatus} /><button className="button button-primary" type="submit" disabled={competitionMutation.isPending}>{competitionMutation.isPending ? "新增中…" : "新增比賽公告"}</button></form>
        </article>}

        {activeOperation === "notification" && <article className="panel operation-card">
          <div className="operation-heading"><div><span className="eyebrow">CLUB NOTIFICATION</span><h3>發布系羽通知</h3></div><span className="operation-icon operation-icon-purple"><Bell aria-hidden="true" size={20} /></span></div>
          <form onSubmit={handleNotificationSubmit}><div className="form-grid">
            <label className="form-field"><span>通知對象</span><select value={notification.audience} onChange={(event) => setNotification((current) => ({ ...current, audience: event.target.value as AdminNotificationInput["audience"] }))}><option value="ALL_USERS">所有會員</option><option value="PREMIUM_MEMBERS">Premium 會員</option><option value="NORMAL_MEMBERS">一般會員</option><option value="INDIVIDUAL">指定會員（可多選）</option></select></label>
            <label className="form-field form-field-wide"><span>通知標題</span><input value={notification.title} onChange={(event) => setNotification((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
            <label className="form-field form-field-wide"><span>通知內容</span><textarea value={notification.body} onChange={(event) => setNotification((current) => ({ ...current, body: event.target.value }))} rows={5} required maxLength={10000} /></label>
           </div>{notification.audience === "INDIVIDUAL" && <MemberTargetPanel title="選擇指定會員" hint="同一則通知可以發給一位或多位會員；沒有 Email 的會員仍會收到站內通知。" emptyMessage="找不到符合的會員，請換個關鍵字。" users={users} value={selectedUsers} onChange={setSelectedUsers} search={userSearch} onSearchChange={setUserSearch} isPending={usersQuery.isPending} isSuccess={usersQuery.isSuccess} isError={usersQuery.isError} balanceByUserId={null} balanceLoading={false} balanceError={false} />}<label className="checkbox-field"><input type="checkbox" checked={notification.important} onChange={(event) => setNotification((current) => ({ ...current, important: event.target.checked }))} /><span>標記為重要通知</span></label><label className="checkbox-field"><input type="checkbox" checked={notification.sendEmail} onChange={(event) => setNotification((current) => ({ ...current, sendEmail: event.target.checked }))} /><span>另外寄送 Email（只寄給有 Email 的會員）</span></label><p className="form-help">無論是否寄 Email，會員都會在網站的系羽通知中收到這則通知。</p><StatusMessage status={notificationStatus} /><button className="button button-primary" type="submit" disabled={notificationMutation.isPending}>{notificationMutation.isPending ? "發布中…" : "發布通知"}</button></form>
        </article>}
      </section>
    </div>
  );
}

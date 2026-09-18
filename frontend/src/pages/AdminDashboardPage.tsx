import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  Edit3,
  Megaphone,
  ReceiptText,
  Trash2,
  Trophy,
  UsersRound,
} from "lucide-react";
import type {
  AdminDashboard,
  AdminDashboardDetails,
  CashLedgerEntry,
  CashSummary,
  Competition,
  CourtSession,
} from "@ncu-mis-badminton/api-contract";
import {
  ApiClientError,
  archiveAdminCompetition,
  archiveAdminCourtSession,
  correctAdminCashEntry,
  getAdminAccountingSummary,
  getAdminDashboard,
  getAdminDashboardDetails,
  getAdminSessionDetails,
  joinAdminCourtSession,
  cancelAdminCourtSession,
  resetAdminPenalty,
  updateAdminCompetition,
  updateAdminCourtSession,
  voidAdminCashEntry,
  type AdminCashCorrectionInput,
  type AdminCompetitionInput,
  type AdminCourtSessionInput,
} from "../lib/api-client.js";
import { AdminDetailDrawer } from "../components/AdminDetailDrawer.js";
import {
  CashVoidDialog,
  EditCashDialog,
  EditCompetitionDialog,
  ResetPenaltyDialog,
  EditSessionDialog,
} from "../components/AdminEditDialog.js";
import {
  accountingRangeLabel,
  rangeDates,
  type AccountingRange,
} from "../lib/accounting-range.js";
import { adminOperationPath } from "../lib/admin-operation-menu.js";
import { removeVoidedCashEntry } from "../lib/admin-cash-accounting.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "numeric",
  day: "numeric",
  weekday: "short",
});
const competitionDateFormatter = new Intl.DateTimeFormat("zh-TW", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("zh-TW", {
  hour: "2-digit",
  minute: "2-digit",
});

type DetailSection = AdminDashboardDetails["section"];
type EditableCashEntry = Omit<CashLedgerEntry, "kind"> & {
  kind: Exclude<CashLedgerEntry["kind"], "TOKEN_REFUND">;
};

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError
    ? error.message
    : "管理資料載入失敗，請稍後再試。";
}

function cashKindLabel(kind: string): string {
  return (
    (
      {
        TOKEN_TOPUP: "會員 Token 加值",
        TOKEN_REFUND: "會員 Token 退款",
        BALL_PURCHASE: "買球",
        COURT_RENTAL: "場租",
        OTHER_INCOME: "其他收入",
        OTHER_EXPENSE: "其他支出",
      } as Record<string, string>
    )[kind] ?? kind
  );
}

function confirmAction(message: string): boolean {
  return typeof window === "undefined" || window.confirm(message);
}

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const [detailSection, setDetailSection] = useState<DetailSection | null>(
    null,
  );
  const [sessionDetailId, setSessionDetailId] = useState<string | null>(null);
  const [accountingRange, setAccountingRange] = useState<AccountingRange>("7d");
  const [editingSession, setEditingSession] = useState<CourtSession | null>(
    null,
  );
  const [editingCompetition, setEditingCompetition] =
    useState<Competition | null>(null);
  const [editingCashEntry, setEditingCashEntry] =
    useState<EditableCashEntry | null>(null);
  const [voidingCashEntry, setVoidingCashEntry] =
    useState<CashLedgerEntry | null>(null);
  const [resettingPenalty, setResettingPenalty] =
    useState<AdminDashboardDetails["penalties"][number] | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const dashboardQuery = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => getAdminDashboard(),
  });
  const detailQuery = useQuery({
    queryKey: ["admin-dashboard-details", detailSection],
    queryFn: () => getAdminDashboardDetails(detailSection!),
    enabled: detailSection !== null,
  });
  const sessionDetailQuery = useQuery({
    queryKey: ["admin-session-details", sessionDetailId],
    queryFn: () => getAdminSessionDetails(sessionDetailId!),
    enabled: sessionDetailId !== null,
  });
  const accountingQuery = useQuery({
    queryKey: ["admin-accounting", accountingRange],
    queryFn: () =>
      getAdminAccountingSummary(undefined, rangeDates(accountingRange)),
  });
  const allTimeAccountingQuery = useQuery({
    queryKey: ["admin-accounting", "all"],
    queryFn: () => getAdminAccountingSummary(),
  });

  async function refreshAdminData(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-details"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-accounting"] }),
      queryClient.invalidateQueries({ queryKey: ["court-sessions"] }),
      queryClient.invalidateQueries({ queryKey: ["competitions"] }),
    ]);
  }

  const sessionUpdateMutation = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminCourtSessionInput;
    }) => updateAdminCourtSession(id, input),
    onSuccess: async () => {
      setActionError(null);
      setEditingSession(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const sessionArchiveMutation = useMutation({
    mutationFn: (id: string) => archiveAdminCourtSession(id),
    onSuccess: async () => {
      setActionError(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const sessionParticipationMutation = useMutation({
    mutationFn: ({
      id,
      participating,
    }: {
      id: string;
      participating: boolean;
    }) =>
      participating ? cancelAdminCourtSession(id) : joinAdminCourtSession(id),
    onSuccess: async () => {
      setActionError(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const competitionUpdateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminCompetitionInput }) =>
      updateAdminCompetition(id, input),
    onSuccess: async () => {
      setActionError(null);
      setEditingCompetition(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const competitionArchiveMutation = useMutation({
    mutationFn: (id: string) => archiveAdminCompetition(id),
    onSuccess: async () => {
      setActionError(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const cashVoidMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      voidAdminCashEntry(id, reason),
    onSuccess: async (voidedEntry) => {
      queryClient.setQueriesData<CashSummary>({ queryKey: ["admin-accounting"] }, (summary) => summary ? removeVoidedCashEntry(summary, voidedEntry.id) : summary);
      queryClient.setQueryData<AdminDashboard>(["admin-dashboard"], (dashboard) => {
        if (!dashboard) return dashboard;
        const income = dashboard.accounting.income - (voidedEntry.direction === "INCOME" ? voidedEntry.amount : 0);
        const expense = dashboard.accounting.expense - (voidedEntry.direction === "EXPENSE" ? voidedEntry.amount : 0);
        return {
          ...dashboard,
          accounting: {
            ...dashboard.accounting,
            income,
            expense,
            balance: income - expense,
            recentEntries: dashboard.accounting.recentEntries.filter((entry) => entry.id !== voidedEntry.id),
          },
        };
      });
      setActionError(null);
      setVoidingCashEntry(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const penaltyResetMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => resetAdminPenalty(id, reason),
    onSuccess: async () => {
      setActionError(null);
      setResettingPenalty(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });
  const cashCorrectionMutation = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminCashCorrectionInput;
    }) => correctAdminCashEntry(id, input, globalThis.crypto.randomUUID()),
    onSuccess: async () => {
      setActionError(null);
      setEditingCashEntry(null);
      await refreshAdminData();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  function openDashboardDetail(section: DetailSection): void {
    setSessionDetailId(null);
    setDetailSection(section);
  }
  function openSessionDetail(id: string): void {
    setDetailSection(null);
    setSessionDetailId(id);
  }
  function archiveSession(session: CourtSession): void {
    if (confirmAction("確定要封存這個場次嗎？既有預約與稽核紀錄會保留。"))
      sessionArchiveMutation.mutate(session.id);
  }
  function toggleSessionParticipation(session: CourtSession): void {
    sessionParticipationMutation.mutate({
      id: session.id,
      participating: Boolean(session.adminParticipation),
    });
  }
  function archiveCompetition(competition: Competition): void {
    if (confirmAction("確定要封存這則比賽公告嗎？歷史紀錄會保留。"))
      competitionArchiveMutation.mutate(competition.id);
  }
  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">ADMIN OPERATIONS</span>
          <h2>管理總覽</h2>
          <p>查看近期場次、公告、會員與系羽隊費。</p>
        </div>
      </section>
      {actionError && (
        <div className="inline-error" role="alert">
          {actionError}
        </div>
      )}
      {dashboardQuery.isPending && (
        <div className="loading-state" role="status">
          正在載入管理摘要…
        </div>
      )}
      {dashboardQuery.isError && (
        <div className="inline-error" role="alert">
          {errorMessage(dashboardQuery.error)}{" "}
          <button
            className="text-button"
            type="button"
            onClick={() => void dashboardQuery.refetch()}
          >
            重新載入
          </button>
        </div>
      )}
      {dashboardQuery.isSuccess &&
        (() => {
          const dashboard = dashboardQuery.data;
          const accountingTotals = allTimeAccountingQuery.data ?? {
            income: dashboard.accounting.income,
            expense: dashboard.accounting.expense,
            balance: dashboard.accounting.balance,
            entries: dashboard.accounting.recentEntries,
          };
          const accounting =
            accountingQuery.data ??
            (accountingRange === "all"
              ? accountingTotals
              : { income: 0, expense: 0, balance: 0, entries: [] });
          const sessions = dashboard.recentSessions ?? [];
          const competitions = dashboard.recentCompetitions ?? [];
          return (
            <>
              <section className="admin-metric-grid">
                <button
                  className="metric-card metric-card-button"
                  type="button"
                  aria-controls="admin-detail-drawer"
                  onClick={() => openDashboardDetail("USERS")}
                >
                  <span>
                    <span className="metric-label">會員總數</span>
                    <strong>{dashboard.users.total}</strong>
                    <small>
                      管理員 {dashboard.users.admins} · Premium{" "}
                      {dashboard.users.premium}
                    </small>
                  </span>
                </button>
                <button
                  className="metric-card metric-card-button"
                  type="button"
                  aria-controls="admin-detail-drawer"
                  onClick={() => openDashboardDetail("RESERVATIONS")}
                >
                  <span>
                    <span className="metric-label">已確認預約</span>
                    <strong>{dashboard.reservations.confirmed}</strong>
                    <small>候補 {dashboard.reservations.waitlisted} 筆</small>
                  </span>
                </button>
                <button
                  className="metric-card metric-card-button"
                  type="button"
                  aria-controls="admin-detail-drawer"
                  onClick={() => openDashboardDetail("PENALTIES")}
                >
                  <span>
                    <span className="metric-label">有效 Penalty</span>
                    <strong>{dashboard.activePenalties}</strong>
                    <small>目前處分中的會員</small>
                  </span>
                </button>
              </section>

              <section className="admin-fee-summary panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">CLUB FEES · ALL TIME</span>
                    <h3>隊費與現金</h3>
                  </div>
                  <Link
                    className="text-link"
                    to={adminOperationPath("cash-accounting")}
                  >
                    新增記帳 →
                  </Link>
                </div>
                <div className="fee-summary-grid">
                  <div>
                    <span>現金收入</span>
                    <strong className="fee-income">
                      +{accountingTotals.income.toLocaleString("zh-TW")}
                    </strong>
                  </div>
                  <div>
                    <span>現金支出</span>
                    <strong className="fee-expense">
                      -{accountingTotals.expense.toLocaleString("zh-TW")}
                    </strong>
                  </div>
                  <div>
                    <span>所有期間結餘</span>
                    <strong>
                      {accountingTotals.balance.toLocaleString("zh-TW")}
                    </strong>
                  </div>
                </div>
              </section>

              <section className="admin-overview-grid">
                <article className="panel admin-overview-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">UPCOMING COURTS</span>
                      <h3>近期場次</h3>
                    </div>
                    <Link
                      className="text-link"
                      to={adminOperationPath("court-session")}
                    >
                      新增 →
                    </Link>
                  </div>
                  {sessions.length === 0 ? (
                    <div className="empty-state compact-empty">
                      <span className="empty-icon" aria-hidden="true">
                        <CalendarDays size={24} />
                      </span>
                      <strong>近期沒有場次</strong>
                      <p>新增後會顯示在管理總覽。</p>
                    </div>
                  ) : (
                    <div className="admin-list admin-list-scroll">
                      {sessions.map((session) => (
                        <div
                          className="admin-list-item admin-list-item-stack"
                          key={session.id}
                        >
                          <button
                            className="admin-session-summary"
                            type="button"
                            title="查看場次詳細資料"
                            onClick={() => openSessionDetail(session.id)}
                          >
                            <strong>
                              {dateFormatter.format(new Date(session.startsAt))}
                            </strong>
                            <span className="admin-session-time">
                              {timeFormatter.format(new Date(session.startsAt))}–{timeFormatter.format(new Date(session.endsAt))}
                            </span>
                          </button>
                          <div className="row-actions">
                            <button
                              className={
                                session.adminParticipation
                                  ? "button button-quiet admin-session-participation-button"
                                  : "button button-secondary admin-session-participation-button"
                              }
                              type="button"
                              title={
                                session.adminParticipation
                                  ? "取消這個場次的管理員參與"
                                  : "以管理員身分加入這個場次"
                              }
                              aria-label={
                                session.adminParticipation ? "取消預約" : "預約"
                              }
                              aria-pressed={session.adminParticipation}
                              disabled={sessionParticipationMutation.isPending}
                              onClick={() =>
                                toggleSessionParticipation(session)
                              }
                            >
                              {session.adminParticipation ? "取消預約" : "預約"}
                            </button>
                            <button
                              className="icon-button"
                              type="button"
                              title="查看預約名單與紀錄"
                              aria-label="查看預約名單與紀錄"
                              onClick={() => openSessionDetail(session.id)}
                            >
                              <UsersRound size={16} />
                            </button>
                            <button
                              className="icon-button"
                              type="button"
                              title="編輯場次"
                              aria-label="編輯場次"
                              onClick={() => setEditingSession(session)}
                            >
                              <Edit3 size={16} />
                            </button>
                            <button
                              className="icon-button icon-button-danger"
                              type="button"
                              title="封存場次"
                              aria-label="封存場次"
                              onClick={() => archiveSession(session)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
                <article className="panel admin-overview-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">ANNOUNCEMENTS</span>
                      <h3>最新公告</h3>
                    </div>
                    <Link
                      className="text-link"
                      to={adminOperationPath("competition")}
                    >
                      發布 →
                    </Link>
                  </div>
                  {competitions.length === 0 ? (
                    <div className="empty-state compact-empty">
                      <span className="empty-icon" aria-hidden="true">
                        <Megaphone size={24} />
                      </span>
                      <strong>近期沒有公告</strong>
                      <p>新增比賽公告後會顯示在這裡。</p>
                    </div>
                  ) : (
                    <div className="admin-list admin-list-scroll">
                      {competitions.map((competition) => (
                        <div
                          className="admin-list-item admin-list-item-stack"
                          key={competition.id}
                        >
                          <div>
                            <strong>
                              <Trophy
                                className="inline-icon"
                                aria-hidden="true"
                                size={15}
                              />
                              {competition.title}
                            </strong>
                            <span>
                              {competition.category} ·{" "}
                              {competitionDateFormatter.format(
                                new Date(competition.startsAt),
                              )}
                            </span>
                          </div>
                          <div className="row-actions">
                            <span className="new-badge">已發布</span>
                            <button
                              className="icon-button"
                              type="button"
                              title="編輯公告"
                              aria-label="編輯公告"
                              onClick={() => setEditingCompetition(competition)}
                            >
                              <Edit3 size={16} />
                            </button>
                            <button
                              className="icon-button icon-button-danger"
                              type="button"
                              title="封存公告"
                              aria-label="封存公告"
                              onClick={() => archiveCompetition(competition)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
                <article className="panel admin-overview-panel admin-ledger-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">
                        CASH LEDGER ·{" "}
                        {accountingRangeLabel(accountingRange).toUpperCase()}
                      </span>
                      <h3>最近記帳</h3>
                    </div>
                    <Link
                      className="text-link"
                      to={adminOperationPath("cash-accounting")}
                    >
                      管理 →
                    </Link>
                  </div>
                  <div
                    className="range-tabs"
                    role="tablist"
                    aria-label="記帳期間"
                  >
                    {(
                      [
                        ["7d", "最近 7 天"],
                        ["1m", "最近 1 個月"],
                        ["1y", "最近 1 年"],
                        ["all", "所有期間"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        className={
                          accountingRange === value
                            ? "range-tab range-tab-active"
                            : "range-tab"
                        }
                        type="button"
                        role="tab"
                        aria-selected={accountingRange === value}
                        key={value}
                        onClick={() => setAccountingRange(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {accounting.entries.length === 0 ? (
                    <div className="empty-state compact-empty">
                      <span className="empty-icon" aria-hidden="true">
                        <ReceiptText size={24} />
                      </span>
                      <strong>目前沒有現金帳</strong>
                      <p>會員 Token 加值、買球與場租會記錄在這裡。</p>
                    </div>
                  ) : (
                    <div className="admin-list admin-list-scroll">
                      {accounting.entries.slice(0, 20).map((entry) => (
                        <div
                          className="admin-list-item admin-list-item-stack"
                          key={entry.id}
                        >
                          <div>
                            <strong>{cashKindLabel(entry.kind)}{entry.userName ? ` · ${entry.userName}` : ""}</strong>
                            <span>
                              {entry.description || "無備註"} ·{" "}
                              {new Intl.DateTimeFormat("zh-TW", {
                                month: "numeric",
                                day: "numeric",
                              }).format(new Date(entry.occurredAt))}
                            </span>
                          </div>
                          <div className="row-actions">
                            <strong
                              className={
                                entry.direction === "INCOME"
                                  ? "fee-income"
                                  : "fee-expense"
                              }
                            >
                              {entry.direction === "INCOME" ? "+" : "-"}
                              {entry.amount.toLocaleString("zh-TW")}
                            </strong>
                            {entry.status === "ACTIVE" && (
                              <>
                                {entry.kind !== "TOKEN_REFUND" && <button
                                  className="icon-button"
                                  type="button"
                                  title="更正記帳"
                                  aria-label="更正記帳"
                                  onClick={() => setEditingCashEntry(entry as EditableCashEntry)}
                                >
                                  <Edit3 size={16} />
                                </button>}
                                <button
                                  className="icon-button icon-button-danger"
                                  type="button"
                                  title="作廢記帳"
                                  aria-label="作廢記帳"
                                  disabled={cashVoidMutation.isPending}
                                  onClick={() => {
                                    setActionError(null);
                                    setVoidingCashEntry(entry);
                                  }}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              </section>
            </>
          );
        })()}

      <AdminDetailDrawer
        section={detailSection}
        details={detailQuery.data}
        sessionDetails={sessionDetailQuery.data}
        isLoading={detailQuery.isLoading || sessionDetailQuery.isLoading}
        errorMessage={
          detailQuery.isError
            ? errorMessage(detailQuery.error)
            : sessionDetailQuery.isError
              ? errorMessage(sessionDetailQuery.error)
              : undefined
        }
        onClose={() => {
          setDetailSection(null);
          setSessionDetailId(null);
        }}
        onResetPenalty={(penalty) => {
          setActionError(null);
          setResettingPenalty(penalty);
        }}
      />
      {editingSession && (
        <EditSessionDialog
          session={editingSession}
          pending={sessionUpdateMutation.isPending}
          onClose={() => setEditingSession(null)}
          onSave={(input) =>
            sessionUpdateMutation.mutate({ id: editingSession.id, input })
          }
        />
      )}
      {editingCompetition && (
        <EditCompetitionDialog
          competition={editingCompetition}
          pending={competitionUpdateMutation.isPending}
          onClose={() => setEditingCompetition(null)}
          onSave={(input) =>
            competitionUpdateMutation.mutate({
              id: editingCompetition.id,
              input,
            })
          }
        />
      )}
      {editingCashEntry && (
        <EditCashDialog
          entry={editingCashEntry}
          pending={cashCorrectionMutation.isPending}
          onClose={() => setEditingCashEntry(null)}
          onSave={(input) =>
            cashCorrectionMutation.mutate({ id: editingCashEntry.id, input })
          }
        />
      )}
      {voidingCashEntry && (
        <CashVoidDialog
          entry={voidingCashEntry}
          pending={cashVoidMutation.isPending}
          errorMessage={actionError}
          onClose={() => setVoidingCashEntry(null)}
          onSave={(reason) => cashVoidMutation.mutate({ id: voidingCashEntry.id, reason })}
        />
      )}
      {resettingPenalty && (
        <ResetPenaltyDialog
          penalty={resettingPenalty}
          pending={penaltyResetMutation.isPending}
          errorMessage={actionError}
          onClose={() => setResettingPenalty(null)}
          onSave={(reason) => penaltyResetMutation.mutate({ id: resettingPenalty.id, reason })}
        />
      )}
    </div>
  );
}

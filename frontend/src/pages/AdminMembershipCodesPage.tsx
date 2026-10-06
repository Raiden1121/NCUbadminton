import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, KeyRound, Share2, Trash2 } from "lucide-react";
import type { MembershipCodeRecord } from "@ncu-mis-badminton/api-contract";
import { ApiClientError, deleteAdminMembershipCode, listAdminMembershipCodes } from "../lib/api-client.js";
import { formatMembershipCodeShareText } from "../lib/membership-code-vault.js";

const grantLabels = {
  PREMIUM_MEMBERSHIP: "高級會員",
  ADMIN_ROLE: "管理員",
  SUPER_ADMIN_ROLE: "最高管理員",
} as const;

const statusLabels = {
  UNUSED: "未兌換",
  REDEEMED: "已兌換",
  REVOKED: "已撤銷",
} as const;

const emailStatusLabels = {
  NOT_REQUESTED: "未寄送",
  PENDING: "Email 待寄送",
  PROCESSING: "Email 寄送中",
  SENT: "Email 已寄出",
  FAILED: "Email 寄送失敗",
  SKIPPED_NO_EMAIL: "無法寄送：會員沒有 Email",
} as const;

const dateFormatter = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "numeric", day: "numeric" });

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "入會碼資料載入失敗，請稍後再試。";
}

function confirmDelete(): boolean {
  return typeof window === "undefined" || window.confirm("確定要永久刪除此入會碼嗎？刪除後無法恢復。");
}

export function AdminMembershipCodesPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const codesQuery = useQuery({ queryKey: ["admin-membership-codes"], queryFn: () => listAdminMembershipCodes() });
  const deleteMutation = useMutation({
    mutationFn: (codeId: string) => deleteAdminMembershipCode(codeId),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-membership-codes"] });
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  async function copyCode(record: MembershipCodeRecord): Promise<void> {
    if (!record.code) {
      setActionError("這組入會碼是舊版本建立，只有前綴可查看，完整碼無法恢復。");
      return;
    }
    try {
      await navigator.clipboard.writeText(formatMembershipCodeShareText({ code: record.code, grant: record.grant, expiresAt: record.expiresAt ?? record.createdAt }));
      setActionError(null);
    } catch {
      setActionError("複製失敗，請直接選取畫面上的入會碼。");
    }
  }

  async function shareCode(record: MembershipCodeRecord): Promise<void> {
    if (!record.code) {
      setActionError("這組入會碼是舊版本建立，只有前綴可查看，完整碼無法恢復。");
      return;
    }
    const text = formatMembershipCodeShareText({ code: record.code, grant: record.grant, expiresAt: record.expiresAt ?? record.createdAt });
    if (navigator.share) {
      try {
        await navigator.share({ title: "NCU MIS 羽球社入會碼", text });
        setActionError(null);
      } catch {
        // Closing the native share sheet is not an error.
      }
      return;
    }
    await copyCode(record);
  }

  function deleteCode(record: MembershipCodeRecord): void {
    if (!confirmDelete()) return;
    deleteMutation.mutate(record.id);
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div><span className="eyebrow">MEMBERSHIP CODE ARCHIVE</span><h2>所有入會碼</h2><p>查看已建立的入會碼；未兌換或已撤銷的代碼可以永久刪除。</p></div>
        <Link className="button button-secondary heading-action" to="/admin/operations"><ArrowLeft aria-hidden="true" size={16} />回到管理操作</Link>
      </section>

      {actionError && <div className="inline-error" role="alert">{actionError}</div>}
      {codesQuery.isPending && <div className="loading-state" role="status">正在載入入會碼…</div>}
      {codesQuery.isError && <div className="inline-error" role="alert">{errorMessage(codesQuery.error)} <button className="text-button" type="button" onClick={() => void codesQuery.refetch()}>重新載入</button></div>}
      {codesQuery.isSuccess && codesQuery.data.length === 0 && <div className="panel empty-state compact-empty"><span className="empty-icon" aria-hidden="true"><KeyRound size={24} /></span><strong>目前沒有入會碼</strong><p>回到管理操作建立新的入會碼。</p></div>}
      {codesQuery.isSuccess && codesQuery.data.length > 0 && (
        <section className="panel code-archive-panel" aria-label="所有入會碼">
          <div className="panel-heading"><div><span className="eyebrow">CODE LIST</span><h3>入會碼清單</h3></div><span className="count-badge">{codesQuery.data.length} 組</span></div>
          <div className="code-record-list">
            {codesQuery.data.map((record) => (
              <article className="code-record" key={record.id}>
                <div className="code-record-main">
                  <div className="code-record-meta"><span className={`code-status code-status-${record.status.toLowerCase()}`}>{statusLabels[record.status]}</span><span>{grantLabels[record.grant]}</span></div>
                  <strong>{record.code ?? `前綴：${record.codePrefix}`}</strong>
                  <span>建立於 {dateFormatter.format(new Date(record.createdAt))} · {record.expiresAt ? `有效至 ${dateFormatter.format(new Date(record.expiresAt))}` : "無期限"}</span>
                  {record.recipient && <span className="code-record-recipient">指定會員：{record.recipient.name}{record.recipient.email ? ` · ${record.recipient.email}` : ""}{record.emailStatus !== "NOT_REQUESTED" && " · 站內通知已建立"} · Email：{emailStatusLabels[record.emailStatus]}</span>}
                </div>
                <div className="code-record-actions">
                  {record.code && <><button className="button button-quiet" type="button" onClick={() => void copyCode(record)}>複製</button><button className="button button-quiet" type="button" onClick={() => void shareCode(record)}><Share2 aria-hidden="true" size={14} />分享</button></>}
                  <button className="button button-quiet code-delete-button" type="button" disabled={record.status === "REDEEMED" || deleteMutation.isPending} onClick={() => deleteCode(record)} title={record.status === "REDEEMED" ? "已兌換入會碼需保留紀錄" : "永久刪除入會碼"}><Trash2 aria-hidden="true" size={14} />{record.status === "REDEEMED" ? "保留紀錄" : "永久刪除"}</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

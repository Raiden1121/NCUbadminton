import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboardSource = readFileSync(new URL("../src/pages/AdminDashboardPage.tsx", import.meta.url), "utf8");
const operationsSource = readFileSync(new URL("../src/pages/AdminOperationsPage.tsx", import.meta.url), "utf8");
const editDialogSource = readFileSync(new URL("../src/components/AdminEditDialog.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("admin layout contracts", () => {
  it("keeps the dashboard focused without the operations shortcut or metric icons", () => {
    expect(dashboardSource).not.toContain('to="/admin/operations">管理操作</Link>');
    expect(dashboardSource).not.toContain('className="metric-icon');
  });

  it("exposes a discoverable targeted-member mode and multi-member wording", () => {
    expect(operationsSource).not.toContain('to="/admin">回到管理總覽</Link>');
    expect(operationsSource).toContain("指定一般會員並寄送");
    expect(operationsSource).toContain("每位選取的目前一般會員會取得一組獨立入會碼");
    expect(operationsSource).toContain("操作對象（可多選）");
  });

  it("keeps dashboard shortcuts on the operation selected by the deep link", () => {
    expect(dashboardSource).toContain('to={adminOperationPath("cash-accounting")}');
    expect(dashboardSource).toContain('to={adminOperationPath("court-session")}');
    expect(dashboardSource).toContain('to={adminOperationPath("competition")}');
  });

  it("lets admins join or leave a recent court session from the dashboard", () => {
    expect(dashboardSource).toContain("joinAdminCourtSession");
    expect(dashboardSource).toContain("cancelAdminCourtSession");
    expect(dashboardSource).toContain("預約");
    expect(dashboardSource).toContain("取消預約");
    expect(readFileSync(new URL("../src/components/AdminDetailDrawer.tsx", import.meta.url), "utf8")).toContain("預約名單");
  });

  it("labels checked-in reservations as completed in admin details", () => {
    expect(readFileSync(new URL("../src/components/AdminDetailDrawer.tsx", import.meta.url), "utf8")).toContain('CHECKED_IN: "已完成"');
  });

  it("keeps recent session rows compact and opens the complete time range as detail", () => {
    expect(dashboardSource).toContain("session.endsAt");
    expect(dashboardSource).toContain('className="admin-session-summary"');
    expect(dashboardSource).toContain('className="admin-session-time"');
    expect(dashboardSource).toContain("openSessionDetail(session.id)");
  });

  it("uses the start date for both ends of a new or edited court session", () => {
    expect(operationsSource).not.toContain("endsDate");
    expect(operationsSource).toContain("endsAt: toIsoDateHour(session.startsDate, session.endsHour)");
    expect(editDialogSource).not.toContain("endsDate");
    expect(editDialogSource).toContain("endsAt: toIsoDateHour(startsDate, endsHour)");
  });

  it("locks the page behind the member detail drawer and hides grade text", () => {
    const drawerSource = readFileSync(new URL("../src/components/AdminDetailDrawer.tsx", import.meta.url), "utf8");
    const profileSource = readFileSync(new URL("../src/pages/ProfilePage.tsx", import.meta.url), "utf8");
    expect(drawerSource).toContain('body.style.overflow = "hidden"');
    expect(drawerSource).not.toContain("年級：");
    expect(profileSource).not.toContain('label="年級"');
  });

  it("supports token refunds within the token operation", () => {
    expect(operationsSource).toContain("會員 Token 退款");
    expect(operationsSource).toContain("搜尋會員姓名、學號或 Email");
    expect(operationsSource).toContain("refundAdminWallets");
    expect(operationsSource).toContain("目前 Token 餘額");
    expect(stylesSource).toContain("overscroll-behavior: contain");
  });

  it("clears shared member targets when changing operation context and preserves wallet retries", () => {
    expect(operationsSource).toContain("setSelectedUsers([]);");
    expect(operationsSource).toContain("walletIdempotencyKey");
    expect(operationsSource).toContain("mutationFn: (idempotencyKey: string)");
  });

  it("shows the end time on member and home reservation summaries", () => {
    expect(readFileSync(new URL("../src/pages/ReservationsPage.tsx", import.meta.url), "utf8")).toContain("session.endsAt");
    expect(readFileSync(new URL("../src/pages/HomePage.tsx", import.meta.url), "utf8")).toContain("reservation.endsAt");
  });

  it("keeps member checkboxes compact instead of applying text-input sizing", () => {
    expect(stylesSource).toContain('.form-field input:not([type="checkbox"]):not([type="radio"])');
    expect(stylesSource).toContain('.member-option input[type="checkbox"]');
    expect(stylesSource).toContain("max-height: 168px");
  });
});

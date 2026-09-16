import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboardSource = readFileSync(new URL("../src/pages/AdminDashboardPage.tsx", import.meta.url), "utf8");
const operationsSource = readFileSync(new URL("../src/pages/AdminOperationsPage.tsx", import.meta.url), "utf8");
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
  });

  it("keeps recent session rows compact and opens the complete time range as detail", () => {
    expect(dashboardSource).toContain("session.endsAt");
    expect(dashboardSource).toContain('className="admin-session-summary"');
    expect(dashboardSource).toContain("openSessionDetail(session.id)");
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

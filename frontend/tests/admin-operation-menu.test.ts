import { describe, expect, it } from "vitest";
import { ADMIN_OPERATION_TABS, adminOperationPath, parseAdminOperation } from "../src/lib/admin-operation-menu.js";

describe("admin operation menu", () => {
  it("keeps every admin action in one selectable workspace", () => {
    expect(ADMIN_OPERATION_TABS.map((tab) => tab.id)).toEqual([
      "membership-code",
      "court-session",
      "token-topup",
      "cash-accounting",
      "competition",
      "notification",
    ]);
    expect(ADMIN_OPERATION_TABS.find((tab) => tab.id === "token-topup")?.label).toBe("會員 Token");
  });

  it("creates a deep link for each operation and safely parses the selected tab", () => {
    expect(adminOperationPath("cash-accounting")).toBe("/admin/operations?operation=cash-accounting");
    expect(adminOperationPath("notification")).toBe("/admin/operations?operation=notification");
    expect(parseAdminOperation("competition")).toBe("competition");
    expect(parseAdminOperation("not-an-operation")).toBe("membership-code");
    expect(parseAdminOperation(null)).toBe("membership-code");
  });
});

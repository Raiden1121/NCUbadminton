import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(new URL("../src/pages/ProfilePage.tsx", import.meta.url), "utf8");
const drawerSource = readFileSync(new URL("../src/components/AdminDetailDrawer.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("profile and admin detail presentation", () => {
  it("shows department while keeping grade out of the member-facing UI", () => {
    expect(profileSource).toContain('label="科系"');
    expect(profileSource).toContain("me?.portal.department");
    expect(profileSource).not.toContain('label="年級"');
    expect(drawerSource).toContain("科系");
    expect(drawerSource).not.toContain("年級");
    expect(drawerSource).toContain("user.department");
    expect(profileSource).toContain("violationSummary");
    expect(profileSource).toContain("違規次數");
    expect(profileSource).not.toContain("近 60 天違規次數");
    expect(profileSource).toContain('label="No-show"');
    expect(profileSource).toContain('label="Late cancel"');
    expect(profileSource).toContain("noShowCount");
    expect(profileSource).toContain("lateCancelCount");
    expect(profileSource).toContain("violation-dots");
    expect(profileSource).toContain("violationCyclePeriodLabel");
    expect(profileSource).toContain('label="Penalty 期間"');
    expect(profileSource).not.toContain('label="Penalty" value={penaltyLabel}');
    expect(profileSource).not.toContain("目前沒有有效 Penalty");
    expect(profileSource).toContain("limit={2}");
    expect(profileSource).toContain("limit={4}");
    expect(profileSource).toContain('me?.membership.tier === "NORMAL"');
  });

  it("shows Premium members with a dedicated gold role badge", () => {
    expect(profileSource).toContain("role-premium");
    expect(profileSource).toContain('me?.membership.tier === "PREMIUM"');
    expect(stylesSource).toContain(".role-premium");
  });

  it("keeps every detail drawer tall with its own scroll area", () => {
    expect(stylesSource).toContain(".admin-detail-drawer");
    expect(stylesSource).toContain("height: 92vh");
    expect(stylesSource).toContain(".drawer-content");
    expect(stylesSource).toContain("overflow-y: auto");
    expect(stylesSource).toContain("min-height: 76vh");
  });
});

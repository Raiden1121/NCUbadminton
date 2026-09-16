import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(new URL("../src/pages/ProfilePage.tsx", import.meta.url), "utf8");
const drawerSource = readFileSync(new URL("../src/components/AdminDetailDrawer.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("profile and admin detail presentation", () => {
  it("shows department and grade from the Portal profile", () => {
    expect(profileSource).toContain('label="科系"');
    expect(profileSource).toContain('label="年級"');
    expect(profileSource).toContain("me?.portal.department");
    expect(profileSource).toContain("me?.portal.grade");
    expect(drawerSource).toContain("科系");
    expect(drawerSource).toContain("年級");
    expect(drawerSource).toContain("user.department");
    expect(drawerSource).toContain("user.grade");
  });

  it("keeps every detail drawer tall with its own scroll area", () => {
    expect(stylesSource).toContain(".admin-detail-drawer");
    expect(stylesSource).toContain("height: 92vh");
    expect(stylesSource).toContain(".drawer-content");
    expect(stylesSource).toContain("overflow-y: auto");
  });
});

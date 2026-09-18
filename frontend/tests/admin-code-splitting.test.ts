import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

describe("admin route code splitting", () => {
  it("lazy-loads admin pages instead of placing them in the initial app chunk", () => {
    expect(appSource).toContain('lazy(() => import("./pages/AdminDashboardPage.js")');
    expect(appSource).toContain('lazy(() => import("./pages/AdminOperationsPage.js")');
    expect(appSource).toContain('lazy(() => import("./pages/AdminMembershipCodesPage.js")');
    expect(appSource).toContain('lazy(() => import("./pages/CheckInPage.js")');
    expect(appSource).toContain("<Suspense");
    expect(appSource).not.toMatch(/import \{ AdminDashboardPage \} from/);
    expect(appSource).not.toMatch(/import \{ AdminOperationsPage \} from/);
    expect(appSource).not.toMatch(/import \{ AdminMembershipCodesPage \} from/);
    expect(appSource).not.toMatch(/import \{ CheckInPage \} from/);
  });
});

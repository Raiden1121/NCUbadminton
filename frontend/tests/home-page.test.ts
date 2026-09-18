import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const homeSource = readFileSync(new URL("../src/pages/HomePage.tsx", import.meta.url), "utf8");

describe("home page notification presentation", () => {
  it("keeps social notifications out of the home page because the bell owns that entry point", () => {
    expect(homeSource).not.toContain("getNotifications");
    expect(homeSource).not.toContain("CLUB NEWS");
    expect(homeSource).not.toContain("系羽公告");
  });

  it("keeps the upcoming reservations section as a full-width home section", () => {
    expect(homeSource).toContain('<section className="panel schedule-panel">');
    expect(homeSource).not.toContain('<section className="content-grid">');
  });

  it("labels a checked-in reservation as completed", () => {
    expect(homeSource).toContain('reservation.status === "CHECKED_IN" ? "已完成" : "已確認"');
  });
});

import { describe, expect, it } from "vitest";
import { getLandingPath, getMobileNavigation } from "../src/lib/navigation.js";

describe("mobile navigation", () => {
  it("keeps competition announcements out of the member bottom bar", () => {
    expect(getMobileNavigation("MEMBER").map((item) => item.to)).toEqual(["/", "/reservations", "/wallet", "/profile"]);
    expect(getMobileNavigation("MEMBER").some((item) => item.to === "/competitions")).toBe(false);
  });

  it("gives elevated accounts the four admin actions", () => {
    expect(getMobileNavigation("SUPER_ADMIN").map((item) => item.to)).toEqual(["/admin", "/admin/operations", "/admin/scan", "/profile"]);
    expect(getMobileNavigation("SUPER_ADMIN")[0]?.end).toBe(true);
  });

  it("lands admins on the dashboard while members keep the member home", () => {
    expect(getLandingPath("ADMIN")).toBe("/admin");
    expect(getLandingPath("SUPER_ADMIN")).toBe("/admin");
    expect(getLandingPath("MEMBER")).toBe("/");
  });
});

import { describe, expect, it } from "vitest";
import { normalizeCompetitionUrl, competitionIsVisible } from "../../src/modules/competition/domain/competition.js";

describe("competition domain", () => {
  it("accepts only http(s) external registration links", () => {
    expect(normalizeCompetitionUrl(" https://example.com/register ")).toBe("https://example.com/register");
    expect(normalizeCompetitionUrl("")).toBeNull();
    expect(() => normalizeCompetitionUrl("javascript:alert(1)")).toThrow("http");
  });

  it("shows published competitions until archived", () => {
    const now = new Date("2026-09-15T00:00:00.000Z");
    expect(competitionIsVisible({ publishedAt: new Date("2026-09-01T00:00:00Z"), archivedAt: null }, now)).toBe(true);
    expect(competitionIsVisible({ publishedAt: null, archivedAt: null }, now)).toBe(false);
    expect(competitionIsVisible({ publishedAt: new Date("2026-09-01T00:00:00Z"), archivedAt: new Date("2026-09-10T00:00:00Z") }, now)).toBe(false);
  });
});

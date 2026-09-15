import { describe, expect, it } from "vitest";
import { rankReservationCandidates } from "../../src/modules/reservations/domain/ranking.js";

const candidate = (
  id: string,
  overrides: Partial<Parameters<typeof rankReservationCandidates>[0][number]> = {},
) => ({
  id,
  membershipTier: "NORMAL" as const,
  hasActivePenalty: false,
  isAdmin: false,
  reservedAt: new Date(`2026-09-15T10:0${id.length}:[00]Z`.replace("[", "").replace("]", "")),
  ...overrides,
});

describe("rankReservationCandidates", () => {
  it("lets a premium member displace the last normal member before the one-hour lock", () => {
    const normals = Array.from({ length: 8 }, (_, index) => candidate(`normal-${index}`));
    const ranked = rankReservationCandidates(
      [...normals, candidate("premium", { membershipTier: "PREMIUM" })],
      { capacity: 8, isLocked: false },
    );

    expect(ranked.filter((item) => item.status === "CONFIRMED").map((item) => item.id)).toContain("premium");
    expect(ranked.find((item) => item.id === "normal-7")?.status).toBe("WAITLISTED");
  });

  it("does not reorder existing candidates after the ranking lock", () => {
    const ranked = rankReservationCandidates(
      [
        candidate("normal-1"),
        candidate("normal-2"),
        candidate("premium", { membershipTier: "PREMIUM" }),
      ],
      { capacity: 2, isLocked: true, existingOrder: ["normal-1", "normal-2", "premium"] },
    );

    expect(ranked.map((item) => [item.id, item.status])).toEqual([
      ["normal-1", "CONFIRMED"],
      ["normal-2", "CONFIRMED"],
      ["premium", "WAITLISTED"],
    ]);
  });

  it("prioritizes admin and then applies membership and penalty rules before reserved time", () => {
    const ranked = rankReservationCandidates(
      [
        candidate("normal-penalty", { hasActivePenalty: true }),
        candidate("premium-penalty", { membershipTier: "PREMIUM", hasActivePenalty: true }),
        candidate("admin", { isAdmin: true }),
        candidate("normal"),
        candidate("premium", { membershipTier: "PREMIUM" }),
      ],
      { capacity: 5, isLocked: false },
    );

    expect(ranked.map((item) => item.id)).toEqual([
      "admin",
      "premium",
      "premium-penalty",
      "normal",
      "normal-penalty",
    ]);
  });
});

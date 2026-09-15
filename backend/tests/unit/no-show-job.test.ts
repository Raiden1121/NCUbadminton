import { describe, expect, it } from "vitest";
import { runNoShowJob, type NoShowJobStore } from "../../src/modules/violations/application/no-show-job.js";

describe("no-show job", () => {
  it("processes each eligible reservation once and reports idempotent retries", async () => {
    const calls: string[] = [];
    const store: NoShowJobStore = {
      findEligibleNoShows: async () => [{ reservationId: "reservation-1" }, { reservationId: "reservation-2" }],
      markNoShow: async ({ reservationId }) => {
        calls.push(reservationId);
        return { changed: reservationId === "reservation-1", penaltyCreated: reservationId === "reservation-1" };
      },
    };

    await expect(runNoShowJob({ store, now: new Date("2026-09-15T04:00:00.000Z") })).resolves.toEqual({
      scanned: 2,
      changed: 1,
      penaltiesCreated: 1,
    });
    expect(calls).toEqual(["reservation-1", "reservation-2"]);
  });
});

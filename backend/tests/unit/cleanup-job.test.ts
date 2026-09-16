import { describe, expect, it } from "vitest";
import { runCleanupJob } from "../../src/modules/admin/application/cleanup-job.js";

describe("cleanup job", () => {
  it("expires sessions and competitions through their domain stores", async () => {
    const calls: string[] = [];
    const result = await runCleanupJob({
      reservations: {
        expirePastSessions: async (input) => {
          calls.push(`sessions:${input.now?.toISOString()}`);
          return { scanned: 3, changed: 2 };
        },
      },
      competitions: {
        archivePastCompetitions: async (input) => {
          calls.push(`competitions:${input.now?.toISOString()}`);
          return { scanned: 4, changed: 1 };
        },
      },
      now: new Date("2026-09-16T00:00:00.000Z"),
    });

    expect(result).toEqual({ sessionsScanned: 3, sessionsChanged: 2, competitionsScanned: 4, competitionsChanged: 1 });
    expect(calls).toEqual([
      "sessions:2026-09-16T00:00:00.000Z",
      "competitions:2026-09-16T00:00:00.000Z",
    ]);
  });
});

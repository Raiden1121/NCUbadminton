import { describe, expect, it } from "vitest";
import { runEmailDeliveryBatch, type EmailDeliveryStore } from "../../src/modules/notifications/application/email-worker.js";

describe("email worker", () => {
  it("claims and completes deliveries while retaining failures for retry", async () => {
    const completed: Array<{ id: string; success: boolean }> = [];
    const store: EmailDeliveryStore = {
      claimPending: async () => [
        { id: "delivery-1", email: "one@ncu.edu.tw", subject: "One", body: "body" },
        { id: "delivery-2", email: "two@ncu.edu.tw", subject: "Two", body: "body" },
      ],
      complete: async (input) => { completed.push(input); },
    };
    const result = await runEmailDeliveryBatch({
      store,
      send: async ({ email }) => email.startsWith("one"),
    });

    expect(result).toEqual({ scanned: 2, sent: 1, failed: 1 });
    expect(completed).toEqual([{ id: "delivery-1", success: true }, { id: "delivery-2", success: false }]);
  });
});

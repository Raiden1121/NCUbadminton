import { describe, expect, it } from "vitest";
import {
  deliveryStatusAfterSend,
  notificationAudienceMatches,
  shouldQueueEmail,
  selectNotificationRecipients,
} from "../../src/modules/notifications/domain/notification.js";

const users = [
  { userId: "normal", tier: "NORMAL" as const, email: "normal@ncu.edu.tw", sessionReserver: false },
  { userId: "premium", tier: "PREMIUM" as const, email: "premium@ncu.edu.tw", sessionReserver: true },
  { userId: "no-email", tier: "NORMAL" as const, email: null, sessionReserver: true },
];

describe("notification audience and delivery", () => {
  it("selects recipients by audience without losing users with no email", () => {
    expect(notificationAudienceMatches("PREMIUM_MEMBERS", users[1]!)).toBe(true);
    expect(notificationAudienceMatches("SESSION_RESERVERS", users[2]!)).toBe(true);
    expect(selectNotificationRecipients("NORMAL_MEMBERS", users).map((user) => user.userId)).toEqual(["normal", "no-email"]);
    expect(selectNotificationRecipients("SESSION_RESERVERS", users).map((user) => user.userId)).toEqual(["premium", "no-email"]);
  });

  it("selects multiple explicitly targeted members for one notification", () => {
    expect(selectNotificationRecipients("INDIVIDUAL", users, ["normal", "no-email"]).map((user) => user.userId)).toEqual(["normal", "no-email"]);
  });

  it("marks successful email delivery as sent and retryable failure as failed", () => {
    expect(deliveryStatusAfterSend({ success: true, hasEmail: true })).toBe("SENT");
    expect(deliveryStatusAfterSend({ success: false, hasEmail: true })).toBe("FAILED");
    expect(deliveryStatusAfterSend({ success: false, hasEmail: false })).toBe("SKIPPED_NO_EMAIL");
  });

  it("queues email only for important notifications with an email address", () => {
    expect(shouldQueueEmail({ important: true, email: "member@ncu.edu.tw" })).toBe(true);
    expect(shouldQueueEmail({ important: false, email: "member@ncu.edu.tw" })).toBe(false);
    expect(shouldQueueEmail({ important: true, email: null })).toBe(false);
  });
});

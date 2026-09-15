export type NotificationAudience = "ALL_USERS" | "PREMIUM_MEMBERS" | "NORMAL_MEMBERS" | "SESSION_RESERVERS" | "INDIVIDUAL";
export type NotificationDeliveryStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED_NO_EMAIL";

export interface NotificationRecipientCandidate {
  userId: string;
  tier: "NORMAL" | "PREMIUM";
  email: string | null;
  sessionReserver: boolean;
}

export function notificationAudienceMatches(
  audience: NotificationAudience,
  candidate: NotificationRecipientCandidate,
  individualUserId?: string,
): boolean {
  switch (audience) {
    case "ALL_USERS": return true;
    case "PREMIUM_MEMBERS": return candidate.tier === "PREMIUM";
    case "NORMAL_MEMBERS": return candidate.tier === "NORMAL";
    case "SESSION_RESERVERS": return candidate.sessionReserver;
    case "INDIVIDUAL": return individualUserId === candidate.userId;
  }
}

export function selectNotificationRecipients(
  audience: NotificationAudience,
  candidates: NotificationRecipientCandidate[],
  individualUserId?: string,
): NotificationRecipientCandidate[] {
  return candidates.filter((candidate) => notificationAudienceMatches(audience, candidate, individualUserId));
}

export function deliveryStatusAfterSend(input: { success: boolean; hasEmail: boolean }): NotificationDeliveryStatus {
  if (!input.hasEmail) return "SKIPPED_NO_EMAIL";
  return input.success ? "SENT" : "FAILED";
}

export function shouldQueueEmail(input: { important: boolean; email: string | null }): boolean {
  return input.important && input.email !== null;
}

export type NotificationAudience = "ALL_USERS" | "PREMIUM_MEMBERS" | "NORMAL_MEMBERS" | "SESSION_RESERVERS" | "INDIVIDUAL";
export type NotificationDeliveryStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED_NO_EMAIL";

export interface NotificationRecipientCandidate {
  userId: string;
  tier: "NORMAL" | "PREMIUM";
  email: string | null;
  sessionReserver: boolean;
}

type IndividualUserTarget = readonly string[] | string;

function normalizeIndividualUserTargets(targets?: IndividualUserTarget): readonly string[] {
  if (!targets) return [];
  return typeof targets === "string" ? [targets] : targets;
}

export function notificationAudienceMatches(
  audience: NotificationAudience,
  candidate: NotificationRecipientCandidate,
  individualUserTargets?: IndividualUserTarget,
): boolean {
  switch (audience) {
    case "ALL_USERS": return true;
    case "PREMIUM_MEMBERS": return candidate.tier === "PREMIUM";
    case "NORMAL_MEMBERS": return candidate.tier === "NORMAL";
    case "SESSION_RESERVERS": return candidate.sessionReserver;
    case "INDIVIDUAL": return normalizeIndividualUserTargets(individualUserTargets).includes(candidate.userId);
  }
}

export function selectNotificationRecipients(
  audience: NotificationAudience,
  candidates: NotificationRecipientCandidate[],
  individualUserTargets?: IndividualUserTarget,
): NotificationRecipientCandidate[] {
  return candidates.filter((candidate) => notificationAudienceMatches(audience, candidate, individualUserTargets));
}

export function deliveryStatusAfterSend(input: { success: boolean; hasEmail: boolean }): NotificationDeliveryStatus {
  if (!input.hasEmail) return "SKIPPED_NO_EMAIL";
  return input.success ? "SENT" : "FAILED";
}

export function shouldQueueEmail(input: { important: boolean; email: string | null }): boolean {
  return input.important && input.email !== null;
}

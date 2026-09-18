import { createHmac } from "node:crypto";

/**
 * Returns a stable identifier scoped to one court session without exposing the
 * internal User primary key to other members viewing the participant list.
 */
export function participantPublicId(userId: string, courtSessionId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`session-participant:${courtSessionId}:${userId}`)
    .digest("hex");
}

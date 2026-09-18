import { describe, expect, it } from "vitest";
import { participantPublicId } from "../../src/modules/reservations/domain/participant-identity.js";

describe("participant public identity", () => {
  it("is deterministic for the same participant and session", () => {
    expect(participantPublicId("user-1", "session-1", "test-pepper")).toBe(
      participantPublicId("user-1", "session-1", "test-pepper"),
    );
  });

  it("is scoped to the session and does not expose the user id", () => {
    const publicId = participantPublicId("user-1", "session-1", "test-pepper");

    expect(publicId).not.toBe("user-1");
    expect(publicId).not.toBe(participantPublicId("user-1", "session-2", "test-pepper"));
  });
});

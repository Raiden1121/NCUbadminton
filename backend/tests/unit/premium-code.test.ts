import { describe, expect, it } from "vitest";
import {
  createPremiumCodeValue,
  decryptPremiumCode,
  encryptPremiumCode,
  hashPremiumCode,
  membershipCodeExpiresAt,
  normalizePremiumCode,
  premiumPeriod,
  redeemPremiumCode,
} from "../../src/modules/membership/domain/premium-code.js";
import { createMembershipApplication, premiumSnapshotFromMembership } from "../../src/modules/membership/application/membership-service.js";

describe("premium code domain", () => {
  it("creates a bounded batch of membership codes", async () => {
    let receivedCount = 0;
    const application = createMembershipApplication({
      pepper: "test-pepper",
      store: {
        getMembership: async () => ({ tier: "NORMAL", expiresAt: null }),
        createCode: async () => { throw new Error("single code path should not be used"); },
        createCodes: async (input) => {
          receivedCount = input.count;
          return Array.from({ length: input.count }, (_, index) => ({
            id: `code-${index}`,
            code: `NCU-${index}`,
            codePrefix: `NCU-${index}`,
            grant: input.grant,
            expiresAt: new Date("2026-09-23T00:00:00.000Z"),
          }));
        },
        revokeCode: async () => undefined,
        redeem: async () => ({ premiumExpiresAt: new Date("2026-10-16T00:00:00.000Z"), membershipTier: "NORMAL", expectedGraduationAt: null }),
      },
      now: () => new Date("2026-09-16T00:00:00.000Z"),
    });

    await expect(application.createCodes?.({ createdById: "admin-1", grant: "PREMIUM_MEMBERSHIP", count: 3 })).resolves.toHaveLength(3);
    expect(receivedCount).toBe(3);
    await expect(application.createCodes?.({ createdById: "admin-1", grant: "PREMIUM_MEMBERSHIP", count: 51 })).rejects.toMatchObject({ code: "MEMBERSHIP_CODE_COUNT_INVALID" });
  });

  it("passes one designated recipient per targeted code", async () => {
    let receivedRecipients: string[] | undefined;
    const application = createMembershipApplication({
      pepper: "test-pepper",
      store: {
        getMembership: async () => ({ tier: "NORMAL", expiresAt: null }),
        createCode: async () => { throw new Error("single code path should not be used"); },
        createCodes: async (input) => {
          receivedRecipients = input.recipientUserIds;
          return input.recipientUserIds!.map((recipientUserId, index) => ({
            id: `code-${index}`,
            code: `NCU-${index}`,
            codePrefix: `NCU-${index}`,
            grant: input.grant,
            expiresAt: new Date("2026-09-23T00:00:00.000Z"),
            recipient: { userId: recipientUserId, name: `Member ${index}`, email: `${recipientUserId}@example.test` },
            emailStatus: "PENDING" as const,
          }));
        },
        revokeCode: async () => undefined,
        redeem: async () => ({ premiumExpiresAt: new Date("2026-10-16T00:00:00.000Z"), membershipTier: "NORMAL", expectedGraduationAt: null }),
      },
      now: () => new Date("2026-09-16T00:00:00.000Z"),
    });

    await expect(application.createCodes?.({
      createdById: "admin-1",
      grant: "PREMIUM_MEMBERSHIP",
      count: 2,
      recipientUserIds: ["member-1", "member-2"],
    })).resolves.toHaveLength(2);
    expect(receivedRecipients).toEqual(["member-1", "member-2"]);
  });

  it("normalizes user input before hashing", () => {
    expect(normalizePremiumCode(" ncu-abc 123 ")).toBe("NCU-ABC123");
    expect(hashPremiumCode(" ncu-abc 123 ", "test-pepper")).toBe(
      hashPremiumCode("NCU-ABC123", "test-pepper"),
    );
  });

  it("creates a non-secret display prefix and a cryptographically random code", () => {
    const value = createPremiumCodeValue(() => Buffer.from("123456789012345678", "hex"));
    expect(value).toBe("NCU-123456789012345678");
    expect(value.slice(0, 8)).toBe("NCU-1234");
  });

  it("encrypts and decrypts a generated code without storing it as plaintext", () => {
    const encrypted = encryptPremiumCode("NCU-SECRET", "test-code-secret");
    expect(encrypted).not.toContain("NCU-SECRET");
    expect(decryptPremiumCode(encrypted, "test-code-secret")).toBe("NCU-SECRET");
  });

  it("expires an access code exactly seven days after creation", () => {
    expect(membershipCodeExpiresAt(new Date("2026-09-16T08:00:00.000Z"))).toEqual(new Date("2026-09-23T08:00:00.000Z"));
  });

  it("extends an active premium period from its existing expiry", () => {
    const now = new Date("2026-09-15T00:00:00.000Z");
    expect(
      premiumPeriod({
        now,
        currentExpiresAt: new Date("2026-09-20T00:00:00.000Z"),
        durationDays: 30,
      }),
    ).toEqual({
      startedAt: new Date("2026-09-20T00:00:00.000Z"),
      expiresAt: new Date("2026-10-20T00:00:00.000Z"),
    });
  });

  it("returns an active Premium snapshot without a platform expiry", () => {
    const now = new Date("2026-09-16T00:00:00.000Z");
    expect(premiumSnapshotFromMembership({
      tier: "PREMIUM",
      premiumExpiresAt: null,
      expectedGraduationAt: null,
      now,
    })).toEqual({ tier: "PREMIUM", expiresAt: null, expectedGraduationAt: null });
  });

  it("caps a redeemed period at the expected graduation date", () => {
    const now = new Date("2026-09-15T00:00:00.000Z");
    expect(
      premiumPeriod({
        now,
        currentExpiresAt: null,
        durationDays: 365,
        maximumExpiresAt: new Date("2026-12-31T00:00:00.000Z"),
      }),
    ).toEqual({
      startedAt: now,
      expiresAt: new Date("2026-12-31T00:00:00.000Z"),
    });
  });

  it("hashes and delegates a normalized code without exposing the code", async () => {
    let received: { codeHash: string; userId: string; now: Date } | undefined;
    const now = new Date("2026-09-15T00:00:00.000Z");
    const result = await redeemPremiumCode({
      code: " ncu-demo ",
      userId: "user-1",
      pepper: "test-pepper",
      now,
      store: {
        redeem: async (input) => {
          received = { codeHash: input.codeHash, userId: input.userId, now: input.now };
          return { premiumExpiresAt: new Date("2026-10-15T00:00:00.000Z") };
        },
      },
    });

    expect(result.premiumExpiresAt).toEqual(new Date("2026-10-15T00:00:00.000Z"));
    expect(received).toEqual({ codeHash: hashPremiumCode("NCU-DEMO", "test-pepper"), userId: "user-1", now });
  });

  it("keeps role grants as normal membership in the application response", async () => {
    const application = createMembershipApplication({
      pepper: "test-pepper",
      store: {
        getMembership: async () => ({ tier: "NORMAL", expiresAt: null }),
        createCode: async () => ({
          id: "code-1",
          code: "NCU-ROLE",
          codePrefix: "NCU-ROLE",
          grant: "ADMIN_ROLE",
          expiresAt: new Date("2026-09-23T00:00:00.000Z"),
        }),
        revokeCode: async () => undefined,
        redeem: async () => ({
          premiumExpiresAt: new Date("2026-10-16T00:00:00.000Z"),
          membershipTier: "NORMAL",
          expectedGraduationAt: null,
        }),
      },
      now: () => new Date("2026-09-16T00:00:00.000Z"),
    });

    await expect(application.redeem({ userId: "user-1", code: "NCU-ROLE" })).resolves.toEqual({
      tier: "NORMAL",
      expiresAt: null,
      expectedGraduationAt: null,
    });
  });
});

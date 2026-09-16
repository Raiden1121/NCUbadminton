import type { NormalizedPortalIdentity } from "../domain/portal-identity.js";

export type ProvisionedRole = "MEMBER" | "ADMIN" | "SUPER_ADMIN";
export type ProvisionedMembershipTier = "NORMAL" | "PREMIUM";

export interface ProvisionedAccount {
  id: string;
  role: ProvisionedRole;
  membershipTier: ProvisionedMembershipTier;
  membershipExpiresAt: Date | null;
}

export interface UserProvisioningStore {
  findByPortalId(portalId: bigint): Promise<ProvisionedAccount | null>;
  createNormalUser(input: {
    identity: NormalizedPortalIdentity;
    role: "MEMBER";
    membershipTier: "NORMAL";
  }): Promise<ProvisionedAccount>;
  syncExistingUser(input: {
    userId: string;
    identity: NormalizedPortalIdentity;
  }): Promise<ProvisionedAccount>;
}

export async function provisionPortalUser(input: {
  identity: NormalizedPortalIdentity;
  store: UserProvisioningStore;
}): Promise<ProvisionedAccount & { isFirstLogin: boolean }> {
  const existing = await input.store.findByPortalId(input.identity.portalId);
  if (existing) {
    return {
      ...(await input.store.syncExistingUser({ userId: existing.id, identity: input.identity })),
      isFirstLogin: false,
    };
  }

  return {
    ...(await input.store.createNormalUser({ identity: input.identity, role: "MEMBER", membershipTier: "NORMAL" })),
    isFirstLogin: true,
  };
}

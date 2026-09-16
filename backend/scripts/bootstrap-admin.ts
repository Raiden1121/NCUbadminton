import { Prisma } from "@prisma/client";
import { loadConfig } from "@ncu-mis-badminton/config";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createPrismaClient } from "../src/lib/prisma.js";

loadRootEnv();

const config = loadConfig();
const identifier = (process.argv[2] ?? config.BOOTSTRAP_ADMIN_IDENTIFIER)?.trim();

if (!identifier) {
  throw new Error("Provide a Portal identifier as the first argument or BOOTSTRAP_ADMIN_IDENTIFIER.");
}

const prisma = createPrismaClient();

try {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended('ncu-mis-badminton-admin-bootstrap', 0))`);
    const superAdminCount = await tx.user.count({ where: { role: "SUPER_ADMIN" } });
    if (superAdminCount > 0) throw new Error("Super admin bootstrap has already been completed; use an existing Super Admin session to grant roles.");

    const identity = await tx.portalIdentity.findFirst({
      where: { identifier },
      include: { user: true },
    });
    if (!identity) throw new Error(`No local account found for Portal identifier: ${identifier}`);

    const updated = await tx.user.update({
      where: { id: identity.userId },
      data: { role: "SUPER_ADMIN" },
    });
    await tx.auditLog.create({
      data: {
        action: "ADMIN_BOOTSTRAP",
        entityType: "User",
        entityId: updated.id,
        before: { role: identity.user.role },
        after: { role: updated.role },
      },
    });
    return updated;
  });

  console.log(`Bootstrapped SUPER_ADMIN role for ${identifier} (${result.id}). Remove bootstrap settings after use.`);
} finally {
  await prisma.$disconnect();
}

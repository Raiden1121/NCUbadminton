import { loadConfig } from "@ncu-mis-badminton/config";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createPrismaClient } from "../src/lib/prisma.js";
import { runCleanupJob } from "../src/modules/admin/application/cleanup-job.js";
import { PrismaCompetitionStore } from "../src/modules/competition/infrastructure/prisma-competition-store.js";
import { PrismaReservationStore } from "../src/modules/reservations/infrastructure/prisma-reservation-store.js";

loadRootEnv();
const config = loadConfig();
const prisma = createPrismaClient();

try {
  const result = await runCleanupJob({
    reservations: new PrismaReservationStore(prisma, config.QR_TOKEN_PEPPER),
    competitions: new PrismaCompetitionStore(prisma),
  });
  console.log(JSON.stringify(result));
} finally {
  await prisma.$disconnect();
}

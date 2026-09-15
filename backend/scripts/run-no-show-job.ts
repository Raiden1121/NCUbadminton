import { loadConfig } from "@ncu-mis-badminton/config";
import { loadRootEnv } from "../src/lib/load-env.js";
import { createPrismaClient } from "../src/lib/prisma.js";
import { runNoShowJob } from "../src/modules/violations/application/no-show-job.js";
import { PrismaViolationStore } from "../src/modules/violations/infrastructure/prisma-violation-store.js";

loadRootEnv();

void loadConfig();
const prisma = createPrismaClient();
const store = new PrismaViolationStore(prisma);

try {
  const result = await runNoShowJob({ store });
  console.log(JSON.stringify(result));
} finally {
  await prisma.$disconnect();
}

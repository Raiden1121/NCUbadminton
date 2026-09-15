import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotEnv } from "dotenv";

export function findRootEnvFile(
  cwd: string = process.cwd(),
  fileExists: (candidate: string) => boolean = existsSync,
): string | undefined {
  const candidates = [
    resolve(cwd, ".env"),
    resolve(cwd, "../.env"),
    resolve(cwd, "../../.env"),
  ];
  return candidates.find(fileExists);
}

export function loadRootEnv(): void {
  const envFile = findRootEnvFile();
  if (envFile) loadDotEnv({ path: envFile });
}

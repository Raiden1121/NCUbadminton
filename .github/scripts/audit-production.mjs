// Gate the build on high/critical advisories in production dependencies.
//
// `npm audit` exits non-zero both when it finds advisories and when the
// registry's audit endpoint is unreachable, so a plain `npm audit` turns any
// npm outage into a failed deploy. This separates the two: real findings fail
// the build, registry errors are retried and then reported as a warning.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const ATTEMPTS = 3;
const THRESHOLD = ["high", "critical"];

async function audit() {
  try {
    const { stdout } = await run("npm", ["audit", "--omit=dev", "--omit=optional", "--json"], {
      maxBuffer: 32 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    // npm exits non-zero when advisories exist, but still writes the report.
    if (error.stdout) {
      try {
        return JSON.parse(error.stdout);
      } catch {
        // fall through to the registry-error path below
      }
    }
    return { message: (error.stderr ?? "").trim().split("\n")[0] || String(error) };
  }
}

for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
  const report = await audit();

  // A usable report always carries metadata.vulnerabilities. Registry failures
  // come back as a JSON body with a top-level `message` (and no metadata), so
  // the presence of the counts -- not the absence of an error field -- is what
  // tells the two apart.
  if (!report.metadata?.vulnerabilities) {
    const summary = report.message ?? report.error?.summary ?? "unknown error";
    if (attempt < ATTEMPTS) {
      console.log(`Audit endpoint unavailable (attempt ${attempt}/${ATTEMPTS}): ${summary}`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 15_000));
      continue;
    }
    // Deliberately non-fatal: npm's availability should not decide whether this
    // project can deploy. The warning surfaces in the run summary so the audit
    // still gets a human look.
    console.log(`::warning title=Dependency audit skipped::npm audit endpoint unavailable after ${ATTEMPTS} attempts (${summary}). Production dependencies were NOT checked for advisories.`);
    process.exit(0);
  }

  const counts = report.metadata.vulnerabilities;
  const blocking = THRESHOLD.reduce((total, level) => total + (counts[level] ?? 0), 0);
  const detail = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([level, n]) => `${n} ${level}`)
    .join(", ") || "none";

  console.log(`Advisories in production dependencies: ${detail}`);

  if (blocking > 0) {
    console.log(`::error title=Dependency audit failed::${blocking} advisory/advisories at or above "high".`);
    process.exit(1);
  }
  process.exit(0);
}

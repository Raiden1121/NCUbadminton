export function normalizeCompetitionUrl(value: string): string | null {
  const normalized = value.trim();
  if (!normalized) return null;
  let parsed: URL;
  try { parsed = new URL(normalized); } catch { throw new Error("Registration URL must use http or https"); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("Registration URL must use http or https");
  return parsed.toString();
}

export function competitionIsVisible(
  competition: { publishedAt: Date | null; archivedAt: Date | null },
  now: Date,
): boolean {
  return competition.publishedAt !== null && competition.publishedAt <= now && (competition.archivedAt === null || competition.archivedAt > now);
}

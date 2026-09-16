export interface ExpiringSessionStore {
  expirePastSessions(input: { now: Date }): Promise<{ scanned: number; changed: number }>;
}

export interface ExpiringCompetitionStore {
  archivePastCompetitions(input: { now: Date }): Promise<{ scanned: number; changed: number }>;
}

export async function runCleanupJob(input: {
  reservations: ExpiringSessionStore;
  competitions: ExpiringCompetitionStore;
  now?: Date;
}): Promise<{
  sessionsScanned: number;
  sessionsChanged: number;
  competitionsScanned: number;
  competitionsChanged: number;
}> {
  const now = input.now ?? new Date();
  const [sessions, competitions] = await Promise.all([
    input.reservations.expirePastSessions({ now }),
    input.competitions.archivePastCompetitions({ now }),
  ]);
  return {
    sessionsScanned: sessions.scanned,
    sessionsChanged: sessions.changed,
    competitionsScanned: competitions.scanned,
    competitionsChanged: competitions.changed,
  };
}

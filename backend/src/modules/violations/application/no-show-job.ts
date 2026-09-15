import { isNoShowEligible } from "../domain/penalty.js";

export interface NoShowJobStore {
  findEligibleNoShows(input: { before: Date }): Promise<Array<{ reservationId: string; endsAt?: Date }> >;
  markNoShow(input: { reservationId: string; now: Date }): Promise<{ changed: boolean; penaltyCreated: boolean }>;
}

export async function runNoShowJob(input: {
  store: NoShowJobStore;
  now?: Date;
  graceMinutes?: number;
}): Promise<{ scanned: number; changed: number; penaltiesCreated: number }> {
  const now = input.now ?? new Date();
  const graceMinutes = input.graceMinutes ?? 30;
  const eligible = await input.store.findEligibleNoShows({
    before: new Date(now.getTime() - graceMinutes * 60 * 1000),
  });
  let changed = 0;
  let penaltiesCreated = 0;

  for (const reservation of eligible) {
    if (reservation.endsAt && !isNoShowEligible({ now, endsAt: reservation.endsAt, graceMinutes })) continue;
    const result = await input.store.markNoShow({ reservationId: reservation.reservationId, now });
    if (result.changed) changed += 1;
    if (result.penaltyCreated) penaltiesCreated += 1;
  }

  return { scanned: eligible.length, changed, penaltiesCreated };
}

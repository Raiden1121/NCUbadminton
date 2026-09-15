import { createHmac, randomBytes } from "node:crypto";
import { BUSINESS_TIME_ZONE } from "@ncu-mis-badminton/shared";

export function createQrToken(nextBytes: () => Buffer = () => randomBytes(32)): string {
  return nextBytes().toString("base64url");
}

export function hashQrToken(token: string, pepper: string): string {
  return createHmac("sha256", pepper).update(token).digest("hex");
}

function businessDateKey(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function isSameBusinessDate(value: Date, now: Date, timeZone = BUSINESS_TIME_ZONE): boolean {
  return businessDateKey(value, timeZone) === businessDateKey(now, timeZone);
}

export type CheckInEligibleReservation = { id: string; status: string };

export function selectCheckInReservations<T extends CheckInEligibleReservation>(
  reservations: T[],
  selectedIds: string[],
): T[] {
  const selected = selectedIds.length > 0 ? new Set(selectedIds) : null;
  if (selected && selected.size !== selectedIds.length) throw new Error("Duplicate reservation ids are not allowed");

  const result = reservations.filter((reservation) => selected ? selected.has(reservation.id) : reservation.status === "CONFIRMED");
  if (selected && result.length !== selected.size) throw new Error("Reservation is not eligible for check-in");
  if (result.some((reservation) => reservation.status !== "CONFIRMED")) throw new Error("Reservation is not eligible for check-in");
  return result;
}

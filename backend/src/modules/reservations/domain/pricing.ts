import { AppError } from "../../../lib/errors.js";

export const COURT_CAPACITY_PER_COURT = 8;
export const NORMAL_HOURLY_FEE = 60;
export const PREMIUM_HOURLY_FEE = 30;

export interface CourtSessionPricing {
  normalHourlyFee: number;
  premiumHourlyFee: number;
}

export const COURT_SESSION_PRICING: CourtSessionPricing = {
  normalHourlyFee: NORMAL_HOURLY_FEE,
  premiumHourlyFee: PREMIUM_HOURLY_FEE,
};

function invalidSessionTime(message: string): AppError {
  return new AppError({ statusCode: 400, code: "SESSION_TIME_PRECISION_INVALID", message });
}

export function assertWholeHourSession(input: { startsAt: Date; endsAt: Date }): number {
  const dates = [input.startsAt, input.endsAt];
  if (dates.some((date) => Number.isNaN(date.getTime()))) {
    throw invalidSessionTime("場次時間格式不正確。");
  }
  if (dates.some((date) => date.getUTCMinutes() !== 0 || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0)) {
    throw invalidSessionTime("場次開始與結束時間必須使用整點。");
  }
  const durationMs = input.endsAt.getTime() - input.startsAt.getTime();
  if (durationMs <= 0) {
    throw new AppError({ statusCode: 400, code: "SESSION_TIME_INVALID", message: "場次結束時間必須晚於開始時間。" });
  }
  const hourMs = 60 * 60 * 1000;
  if (durationMs % hourMs !== 0) {
    throw invalidSessionTime("場次長度必須以整小時為單位。");
  }
  return durationMs / hourMs;
}

export function calculateCourtSessionCapacity(courtCount: number): number {
  if (!Number.isInteger(courtCount) || courtCount < 1 || courtCount > 100) {
    throw new AppError({ statusCode: 400, code: "COURT_COUNT_INVALID", message: "場地數量必須是 1 到 100 面。" });
  }
  return courtCount * COURT_CAPACITY_PER_COURT;
}

export function calculateReservationFee(input: {
  membershipTier: "NORMAL" | "PREMIUM";
  isAdmin: boolean;
  startsAt: Date;
  endsAt: Date;
}): number {
  if (input.isAdmin) return 0;
  const hours = assertWholeHourSession({ startsAt: input.startsAt, endsAt: input.endsAt });
  const hourlyFee = input.membershipTier === "PREMIUM" ? PREMIUM_HOURLY_FEE : NORMAL_HOURLY_FEE;
  return hourlyFee * hours;
}

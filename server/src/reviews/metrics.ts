import { z } from 'zod';
export const metricsConfig = {
  bonus: z.coerce
    .number()
    .nonnegative()
    .parse(process.env.REVIEW_RANK_BONUS ?? 2),
  rate: z.coerce
    .number()
    .min(0)
    .max(1)
    .parse(process.env.REVIEW_BADGE_RATE ?? 0.8),
  hours: z.coerce
    .number()
    .nonnegative()
    .parse(process.env.REVIEW_BADGE_HOURS ?? 24),
};
/** Additive term for popularity rankings. */
export const responseBonus = (rate: number) => metricsConfig.bonus * rate;
export const responsible = (m?: { responseRate: number; avgHours: number | null } | null) =>
  !!m && m.responseRate >= metricsConfig.rate && m.avgHours !== null && m.avgHours <= metricsConfig.hours;

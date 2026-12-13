import { asStringRecord } from "./types.ts";

export const BODY_WEIGHT_ID = "a1000000-0000-4000-8000-000000000001";

const WALK_RUN_KMH = 8;

export type WeightEntry = {
  measured_at: string;
  created_at: string;
  value: number;
};

export type DistancePoint = {
  date: string;
  label: string;
  distance: number;
};

export function weightOnOrBefore(entries: WeightEntry[], date: string): number | null {
  let best: WeightEntry | null = null;
  for (const entry of entries) {
    if (entry.value <= 0 || entry.measured_at > date) continue;
    if (
      !best
      || entry.measured_at > best.measured_at
      || (entry.measured_at === best.measured_at && entry.created_at > best.created_at)
    ) {
      best = entry;
    }
  }
  return best?.value ?? null;
}

export function asWeightEntries(value: unknown): WeightEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = asStringRecord(item);
    if (!row || typeof row.measured_at !== "string") return [];
    const raw = row.value;
    const number = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
    if (!Number.isFinite(number)) return [];
    return [{
      measured_at: row.measured_at,
      created_at: typeof row.created_at === "string" ? row.created_at : "",
      value: number,
    }];
  });
}

export function treadmillDistanceKm(speedKmh: number, durationMin: number): number {
  return speedKmh * durationMin / 60;
}

// ACSM flat-treadmill equations. Walking below 8 km/h, running from 8 km/h.
// Grade is incline percent / 100. kcal/min = VO2 × kg / 200.
export function treadmillKcal(speedKmh: number, durationMin: number, inclinePct: number, weightKg: number): number {
  if (weightKg <= 0 || durationMin <= 0 || speedKmh < 0) return 0;
  const speed = speedKmh * 1000 / 60;
  const grade = inclinePct / 100;
  const vo2 = speedKmh < WALK_RUN_KMH
    ? 0.1 * speed + 1.8 * speed * grade + 3.5
    : 0.2 * speed + 0.9 * speed * grade + 3.5;
  return vo2 * weightKg * durationMin / 200;
}

export function summarizeTreadmill(
  segments: Array<{ duration_min: number; speed_kmh: number; incline_pct: number }>,
  weightKg: number | null,
): { durationMin: number; distanceKm: number; kcal: number | null } {
  let durationMin = 0;
  let distanceKm = 0;
  let kcal = 0;
  const knownWeight = weightKg !== null && weightKg > 0;
  for (const segment of segments) {
    durationMin += segment.duration_min;
    distanceKm += treadmillDistanceKm(segment.speed_kmh, segment.duration_min);
    if (knownWeight && weightKg !== null) {
      kcal += treadmillKcal(segment.speed_kmh, segment.duration_min, segment.incline_pct, weightKg);
    }
  }
  return {
    durationMin,
    distanceKm,
    kcal: knownWeight ? Math.round(kcal) : null,
  };
}

export function distanceByDate(
  segments: Array<{ performed_at: string; duration_min: number; speed_kmh: number }>,
  labelFor: (iso: string) => string,
): DistancePoint[] {
  const byDate = new Map<string, number>();
  for (const segment of segments) {
    const distance = treadmillDistanceKm(segment.speed_kmh, segment.duration_min);
    byDate.set(segment.performed_at, (byDate.get(segment.performed_at) ?? 0) + distance);
  }
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, distance]) => ({
      date,
      label: labelFor(date),
      distance: Math.round(distance * 10) / 10,
    }));
}

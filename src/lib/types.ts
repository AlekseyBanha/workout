export type Role = "admin" | "user";

export type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  role: Role;
  created_at: string;
};

export type LogMode = "strength" | "treadmill";

export const exerciseColumns =
  "id, name, muscle_group, log_mode, description, image_path, created_by, created_at";

export type Exercise = {
  id: string;
  name: string;
  muscle_group: string | null;
  log_mode: LogMode;
  description: string | null;
  image_path: string | null;
  created_by: string | null;
  created_at: string;
};

export type Workout = {
  id: string;
  user_id: string;
  performed_at: string;
  title: string | null;
  note: string | null;
  created_at: string;
};

export type Measurement = {
  id: string;
  name: string;
  unit: "см" | "кг";
  hint: string | null;
  image_path: string | null;
  sort_order: number;
  created_at: string;
};

export type BodyEntry = {
  id: string;
  user_id: string;
  measurement_id: string;
  measured_at: string;
  value: number;
  created_at: string;
};

type SetIdentity = {
  id: string;
  workout_id: string;
  user_id: string;
  exercise_id: string;
  set_number: number;
  created_at: string;
};

export type StrengthMetrics = {
  kind: "strength";
  weight: number;
  reps: number;
};

export type TreadmillMetrics = {
  kind: "treadmill";
  duration_min: number;
  speed_kmh: number;
  incline_pct: number;
};

export type SetMetrics = StrengthMetrics | TreadmillMetrics;

export type WorkoutSet = SetIdentity & SetMetrics;

export function metricColumns(input: SetMetrics): {
  weight: number | null;
  reps: number | null;
  duration_min: number | null;
  speed_kmh: number | null;
  incline_pct: number | null;
} {
  if (input.kind === "strength") {
    return {
      weight: input.weight,
      reps: input.reps,
      duration_min: null,
      speed_kmh: null,
      incline_pct: null,
    };
  }
  return {
    weight: null,
    reps: null,
    duration_min: input.duration_min,
    speed_kmh: input.speed_kmh,
    incline_pct: input.incline_pct,
  };
}

export function asStringRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return asStringRecord(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function asProfile(value: unknown): Profile | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const email = asString(row.email);
  const role = row.role === "admin" || row.role === "user" ? row.role : null;
  const createdAt = asString(row.created_at);
  if (!id || !email || !role || !createdAt) return null;
  return {
    id,
    email,
    display_name: asString(row.display_name),
    role,
    created_at: createdAt,
  };
}

export function asExercise(value: unknown): Exercise | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const name = asString(row.name);
  const createdAt = asString(row.created_at);
  if (!id || !name || !createdAt) return null;
  return {
    id,
    name,
    muscle_group: asString(row.muscle_group),
    log_mode: row.log_mode === "treadmill" ? "treadmill" : "strength",
    description: asString(row.description),
    image_path: asString(row.image_path),
    created_by: asString(row.created_by),
    created_at: createdAt,
  };
}

export function asSetMetrics(row: Record<string, unknown>): SetMetrics | null {
  const duration = asNumber(row.duration_min);
  const speed = asNumber(row.speed_kmh);
  const incline = asNumber(row.incline_pct);
  const weight = asNumber(row.weight);
  const reps = asNumber(row.reps);
  const treadmill = duration !== null || speed !== null || incline !== null;
  const strength = weight !== null || reps !== null;
  if (treadmill && !strength && duration !== null && speed !== null && incline !== null) {
    return { kind: "treadmill", duration_min: duration, speed_kmh: speed, incline_pct: incline };
  }
  if (strength && !treadmill && weight !== null && reps !== null) {
    return { kind: "strength", weight, reps };
  }
  return null;
}

export function asMeasurement(value: unknown): Measurement | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const name = asString(row.name);
  const unit = row.unit === "см" || row.unit === "кг" ? row.unit : null;
  const sortOrder = asNumber(row.sort_order);
  const createdAt = asString(row.created_at);
  if (!id || !name || !unit || sortOrder === null || !createdAt) return null;
  return {
    id,
    name,
    unit,
    hint: asString(row.hint),
    image_path: asString(row.image_path),
    sort_order: sortOrder,
    created_at: createdAt,
  };
}

export function asBodyEntry(value: unknown): BodyEntry | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const userId = asString(row.user_id);
  const measurementId = asString(row.measurement_id);
  const measuredAt = asString(row.measured_at);
  const valueNumber = asNumber(row.value);
  const createdAt = asString(row.created_at);
  if (!id || !userId || !measurementId || !measuredAt || valueNumber === null || !createdAt) return null;
  return {
    id,
    user_id: userId,
    measurement_id: measurementId,
    measured_at: measuredAt,
    value: valueNumber,
    created_at: createdAt,
  };
}

export function asWorkout(value: unknown): Workout | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const userId = asString(row.user_id);
  const performedAt = asString(row.performed_at);
  const createdAt = asString(row.created_at);
  if (!id || !userId || !performedAt || !createdAt) return null;
  return {
    id,
    user_id: userId,
    performed_at: performedAt,
    title: asString(row.title),
    note: asString(row.note),
    created_at: createdAt,
  };
}

export function asSet(value: unknown): WorkoutSet | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id);
  const workoutId = asString(row.workout_id);
  const userId = asString(row.user_id);
  const exerciseId = asString(row.exercise_id);
  const setNumber = asNumber(row.set_number);
  const createdAt = asString(row.created_at);
  const metrics = asSetMetrics(row);
  if (!id || !workoutId || !userId || !exerciseId || setNumber === null || !Number.isInteger(setNumber) || !createdAt || !metrics) {
    return null;
  }
  return {
    id,
    workout_id: workoutId,
    user_id: userId,
    exercise_id: exerciseId,
    set_number: setNumber,
    created_at: createdAt,
    ...metrics,
  };
}

export function asList<T>(value: unknown, map: (row: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const item = map(row);
    return item ? [item] : [];
  });
}

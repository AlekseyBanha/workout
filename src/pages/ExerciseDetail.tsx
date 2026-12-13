import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { uk } from "../i18n/uk.ts";
import { useAuth } from "../lib/auth.tsx";
import { formatChartDate, formatDate } from "../lib/dates.ts";
import { formatMeasure, formatWeight } from "../lib/numbers.ts";
import { buildProgressPoints } from "../lib/progression.ts";
import { exerciseImageUrl, supabase } from "../lib/supabase.ts";
import { asWeightEntries, BODY_WEIGHT_ID, distanceByDate, summarizeTreadmill, treadmillDistanceKm, weightOnOrBefore, type WeightEntry } from "../lib/treadmill.ts";
import { asExercise, asSetMetrics, asStringRecord, exerciseColumns, type LogMode, type SetMetrics } from "../lib/types.ts";
import { BackButton, ErrorState, ExerciseThumb, Loading, useTitle } from "../components/ui.tsx";

const ProgressChart = lazy(() => import("../components/ProgressChart.tsx"));
const DistanceChart = lazy(() => import("../components/DistanceChart.tsx"));

type HistoryRow = {
  id: string;
  workoutId: string;
  performedAt: string;
  createdAt: string;
  setNumber: number;
} & SetMetrics;

function parseRows(value: unknown): HistoryRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row, index) => {
    const record = asStringRecord(row);
    if (!record) return [];
    const workoutId = typeof record.workout_id === "string" ? record.workout_id : null;
    const setNumber = Number(record.set_number);
    const metrics = asSetMetrics(record);
    const embedded = Array.isArray(record.workouts) ? record.workouts[0] : record.workouts;
    const workout = asStringRecord(embedded);
    const performedAt = workout && typeof workout.performed_at === "string" ? workout.performed_at : null;
    const createdAt = workout && typeof workout.created_at === "string" ? workout.created_at : null;
    if (!workoutId || !performedAt || !createdAt || !metrics || !Number.isInteger(setNumber) || setNumber <= 0) return [];
    return [{
      id: typeof record.id === "string" ? record.id : `${workoutId}-${index}`,
      workoutId,
      performedAt,
      createdAt,
      setNumber,
      ...metrics,
    }];
  });
}

function rowText(set: HistoryRow): string {
  if (set.kind === "treadmill") {
    const distance = formatMeasure(treadmillDistanceKm(set.speed_kmh, set.duration_min));
    return `${formatWeight(set.duration_min)} ${uk.workout.min} · ${formatMeasure(set.speed_kmh)} ${uk.workout.kmh} · ${formatWeight(set.incline_pct)}% · ${distance} ${uk.workout.km}`;
  }
  return `${formatWeight(set.weight)} ${uk.kg} × ${set.reps}`;
}

export function ExerciseDetailPage() {
  const { id = "" } = useParams();
  const { profile } = useAuth();
  const [name, setName] = useState("");
  const [muscle, setMuscle] = useState<string | null>(null);
  const [logMode, setLogMode] = useState<LogMode>("strength");
  const [description, setDescription] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [phase, setPhase] = useState<"loading" | "error" | "missing" | "ready">("loading");
  const [reload, setReload] = useState(0);
  useTitle(name || uk.exercises.title);

  useEffect(() => {
    if (!supabase || !id) return;
    let active = true;
    setPhase("loading");
    const client = supabase;
    const weightsQuery = profile
      ? client.from("body_entries").select("measured_at, created_at, value").eq("user_id", profile.id).eq("measurement_id", BODY_WEIGHT_ID)
      : Promise.resolve({ data: [], error: null });
    Promise.all([
      client.from("exercises").select(exerciseColumns).eq("id", id).maybeSingle(),
      client
        .from("workout_sets")
        .select("id, weight, reps, duration_min, speed_kmh, incline_pct, set_number, workout_id, workouts!inner(performed_at, created_at)")
        .eq("exercise_id", id),
      weightsQuery,
    ]).then(([exerciseRes, setsRes, weightRes]) => {
      if (!active) return;
      if (exerciseRes.error || setsRes.error) {
        setPhase("error");
        return;
      }
      const exercise = asExercise(exerciseRes.data);
      if (!exercise) {
        setPhase("missing");
        return;
      }
      setName(exercise.name);
      setMuscle(exercise.muscle_group);
      setLogMode(exercise.log_mode);
      setDescription(exercise.description);
      setImage(exerciseImageUrl(exercise.image_path));
      setRows(parseRows(setsRes.data));
      setWeights(weightRes.error ? [] : asWeightEntries(weightRes.data));
      setPhase("ready");
    });
    return () => {
      active = false;
    };
  }, [id, profile, reload]);

  const groups = [...rows]
    .sort((a, b) => b.performedAt.localeCompare(a.performedAt) || b.createdAt.localeCompare(a.createdAt) || a.setNumber - b.setNumber)
    .reduce<Array<{ key: string; label: string; performedAt: string; sets: HistoryRow[] }>>((list, row) => {
      const key = `${row.performedAt}:${row.workoutId}`;
      const group = list.find((item) => item.key === key);
      if (group) group.sets.push(row);
      else list.push({ key, label: formatDate(row.performedAt), performedAt: row.performedAt, sets: [row] });
      return list;
    }, []);

  const strengthRows = rows.filter((row): row is Extract<HistoryRow, { kind: "strength" }> => row.kind === "strength");
  const treadmillRows = rows.filter((row): row is Extract<HistoryRow, { kind: "treadmill" }> => row.kind === "treadmill");
  const points = buildProgressPoints(
    strengthRows.map((row) => ({ performed_at: row.performedAt, weight: row.weight, reps: row.reps })),
    formatChartDate,
  );
  const distancePoints = distanceByDate(
    treadmillRows.map((row) => ({
      performed_at: row.performedAt,
      duration_min: row.duration_min,
      speed_kmh: row.speed_kmh,
    })),
    formatChartDate,
  );
  const minWeight = strengthRows.reduce((min, row) => Math.min(min, row.weight), Number.POSITIVE_INFINITY);
  const maxWeight = strengthRows.reduce((max, row) => Math.max(max, row.weight), 0);
  const treadmillTotals = summarizeTreadmill(treadmillRows, null);
  const sessionDistances = new Map<string, number>();
  for (const row of treadmillRows) {
    const distance = treadmillDistanceKm(row.speed_kmh, row.duration_min);
    sessionDistances.set(row.workoutId, (sessionDistances.get(row.workoutId) ?? 0) + distance);
  }
  const longest = [...sessionDistances.values()].reduce((best, distance) => Math.max(best, distance), 0);

  if (phase === "loading") return <Loading />;
  if (phase === "error") return <ErrorState message={uk.detail.error} onRetry={() => setReload((value) => value + 1)} />;
  if (phase === "missing") return <ErrorState message={uk.detail.notFound} />;

  return (
    <div className="space-y-4">
      <BackButton to="/exercises" />
      <div className="overflow-hidden rounded-3xl border border-line bg-panel">
        <div className="aspect-square">
          <ExerciseThumb src={image} alt={name} />
        </div>
        <div className="space-y-2 px-4 py-4">
          <h1 className="text-2xl font-semibold">{name}</h1>
          {muscle ? <p className="text-sm text-muted">{muscle}</p> : null}
          <p className="whitespace-pre-wrap text-sm">{description?.trim() || uk.detail.descriptionEmpty}</p>
        </div>
      </div>
      <section className="rounded-3xl border border-line bg-panel p-4">
        <h2 className="text-lg font-semibold">{uk.detail.chart}</h2>
        {logMode === "treadmill" ? (
          distancePoints.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{uk.detail.empty}</p>
          ) : (
            <>
              <dl className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-ink px-3 py-3">
                  <dt className="text-xs text-muted">{uk.detail.distance}</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{formatMeasure(treadmillTotals.distanceKm)} {uk.workout.km}</dd>
                </div>
                <div className="rounded-2xl bg-ink px-3 py-3">
                  <dt className="text-xs text-muted">{uk.detail.totalTime}</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{formatWeight(treadmillTotals.durationMin)} {uk.workout.min}</dd>
                </div>
                <div className="rounded-2xl bg-ink px-3 py-3">
                  <dt className="text-xs text-muted">{uk.detail.longest}</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{formatMeasure(longest)} {uk.workout.km}</dd>
                </div>
              </dl>
              <Suspense fallback={<Loading />}>
                <DistanceChart points={distancePoints} />
              </Suspense>
            </>
          )
        ) : points.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{uk.detail.empty}</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-ink px-3 py-3">
                <dt className="text-xs text-muted">{uk.detail.minWeight}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{formatWeight(minWeight)} {uk.kg}</dd>
              </div>
              <div className="rounded-2xl bg-ink px-3 py-3">
                <dt className="text-xs text-muted">{uk.detail.maxWeight}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{formatWeight(maxWeight)} {uk.kg}</dd>
              </div>
            </dl>
            <Suspense fallback={<Loading />}>
              <ProgressChart points={points} />
            </Suspense>
          </>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{uk.detail.history}</h2>
        {groups.length === 0 ? <p className="text-sm text-muted">{uk.detail.empty}</p> : null}
        {groups.map((group) => {
          const segments = group.sets.filter((set): set is Extract<HistoryRow, { kind: "treadmill" }> => set.kind === "treadmill");
          const summary = segments.length > 0
            ? summarizeTreadmill(segments, weightOnOrBefore(weights, group.performedAt))
            : null;
          return (
            <article key={group.key} className="rounded-3xl border border-line bg-panel p-4">
              <h3 className="font-medium">{group.label}</h3>
              <ul className="mt-2 space-y-1">
                {group.sets
                  .sort((a, b) => a.setNumber - b.setNumber)
                  .map((set) => (
                    <li key={set.id} className="flex justify-between gap-3 text-sm tabular-nums">
                      <span className="text-muted">{set.setNumber}</span>
                      <span className="text-right">{rowText(set)}</span>
                    </li>
                  ))}
              </ul>
              {summary ? (
                <p className="mt-3 text-sm text-muted">
                  <span className="tabular-nums">
                    {formatWeight(summary.durationMin)} {uk.workout.min}
                    {" · "}
                    {formatMeasure(summary.distanceKm)} {uk.workout.km}
                    {summary.kcal !== null ? ` · ~${summary.kcal} ${uk.workout.kcal}` : ""}
                  </span>
                  {summary.kcal !== null ? (
                    <span className="tabular-nums"> · {uk.workout.approx}</span>
                  ) : (
                    <>
                      {" · "}
                      <Link to="/measurements" className="text-lime">{uk.workout.needWeight}</Link>
                    </>
                  )}
                </p>
              ) : null}
            </article>
          );
        })}
      </section>
    </div>
  );
}

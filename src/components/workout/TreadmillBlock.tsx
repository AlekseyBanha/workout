import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { fill, uk } from "../../i18n/uk.ts";
import { formatMeasure, formatWeight, isHalfStep, isTenthStep, parseDecimal, roundToHalf, roundToTenth } from "../../lib/numbers.ts";
import { prefillForNextSet, previousSetFor, type TreadmillSnapshot } from "../../lib/progression.ts";
import { summarizeTreadmill, treadmillDistanceKm, treadmillKcal } from "../../lib/treadmill.ts";
import type { Exercise, TreadmillMetrics, WorkoutSet } from "../../lib/types.ts";
import { chipButton, chipDanger, ConfirmDialog, fieldClass, primaryButton } from "../ui.tsx";
import { NumberStepper } from "./NumberStepper.tsx";

type Draft = { duration: string; speed: string; incline: string };
type TreadmillSet = Extract<WorkoutSet, { kind: "treadmill" }>;

function emptyDraft(): Draft {
  return { duration: "", speed: "", incline: "0" };
}

function draftFrom(set: TreadmillMetrics): Draft {
  return {
    duration: formatWeight(set.duration_min),
    speed: formatMeasure(set.speed_kmh),
    incline: formatWeight(set.incline_pct),
  };
}

function segmentText(set: TreadmillMetrics): string {
  return `${formatWeight(set.duration_min)} ${uk.workout.min} · ${formatMeasure(set.speed_kmh)} ${uk.workout.kmh} · ${formatWeight(set.incline_pct)}%`;
}

export function TreadmillBlock({
  exercise,
  sets,
  previous,
  busy,
  bodyWeightKg,
  onSaveWeight,
  onAdd,
  onUpdate,
  onDelete,
  onRemove,
}: {
  exercise: Exercise;
  sets: TreadmillSet[];
  previous: TreadmillSnapshot[];
  busy: boolean;
  bodyWeightKg: number | null;
  onSaveWeight: (value: number) => Promise<boolean>;
  onAdd: (input: TreadmillMetrics) => Promise<boolean>;
  onUpdate: (set: WorkoutSet, input: TreadmillMetrics) => Promise<boolean>;
  onDelete: (set: WorkoutSet) => Promise<void>;
  onRemove: () => void;
}) {
  const titleId = useId();
  const errorId = useId();
  const weightTitleId = useId();
  const weightId = useId();
  const weightErrorId = useId();
  const nextNumber = (sets[sets.length - 1]?.set_number ?? 0) + 1;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(emptyDraft);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [setToDelete, setSetToDelete] = useState<WorkoutSet | null>(null);
  const [weightDraft, setWeightDraft] = useState("");
  const [weightError, setWeightError] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  const seeded = useRef(false);
  const totals = useMemo(() => summarizeTreadmill(sets, bodyWeightKg), [sets, bodyWeightKg]);
  const source = useMemo(() => previousSetFor(previous, nextNumber), [previous, nextNumber]);

  useEffect(() => {
    if (seeded.current) return;
    const prefill = prefillForNextSet(previous, nextNumber);
    if (!prefill || prefill.kind !== "treadmill") return;
    seeded.current = true;
    setDraft((current) => (current.duration || current.speed ? current : draftFrom(prefill)));
  }, [previous, nextNumber]);

  function readDraft(value: Draft): TreadmillMetrics | null {
    const duration = parseDecimal(value.duration);
    const speed = parseDecimal(value.speed);
    const incline = parseDecimal(value.incline);
    if (duration === null || duration < 0.5 || duration > 300 || !isHalfStep(duration)) {
      setError(uk.errors.duration);
      return null;
    }
    if (speed === null || speed < 0.1 || speed > 30 || !isTenthStep(speed)) {
      setError(uk.errors.speed);
      return null;
    }
    if (incline === null || incline < 0 || incline > 15 || !isHalfStep(incline)) {
      setError(uk.errors.incline);
      return null;
    }
    setError("");
    return {
      kind: "treadmill",
      duration_min: roundToHalf(duration),
      speed_kmh: roundToTenth(speed),
      incline_pct: roundToHalf(incline),
    };
  }

  async function saveWeight(event: FormEvent) {
    event.preventDefault();
    if (savingWeight) return;
    const parsed = parseDecimal(weightDraft);
    if (parsed === null || parsed <= 0 || parsed > 400 || !isTenthStep(parsed)) {
      setWeightError(uk.measurements.valueError);
      return;
    }
    setWeightError("");
    setSavingWeight(true);
    const ok = await onSaveWeight(roundToTenth(parsed));
    setSavingWeight(false);
    if (!ok) setWeightError(uk.workout.saveError);
  }

  async function addSegment(event: FormEvent) {
    event.preventDefault();
    if (adding) return;
    const parsed = readDraft(draft);
    if (!parsed) return;
    const snapshot = draft;
    const following = prefillForNextSet(previous, nextNumber + 1);
    const nextDraft = following && following.kind === "treadmill" ? draftFrom(following) : emptyDraft();
    setDraft(nextDraft);
    setAdding(true);
    let ok = false;
    try {
      ok = await onAdd(parsed);
    } finally {
      setAdding(false);
    }
    if (ok) return;
    setDraft((current) => (
      current.duration === nextDraft.duration && current.speed === nextDraft.speed && current.incline === nextDraft.incline
        ? snapshot
        : current
    ));
  }

  return (
    <section className="rounded-3xl border border-line bg-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={titleId} className="text-lg font-semibold">{exercise.name}</h3>
          {exercise.muscle_group ? <p className="text-sm text-muted">{exercise.muscle_group}</p> : null}
        </div>
        <button type="button" className={`${chipDanger} shrink-0 whitespace-nowrap`} onClick={onRemove}>
          {uk.workout.removeExercise}
        </button>
      </div>

      <div className="mt-3 rounded-2xl bg-ink px-3 py-3">
        <p className="text-xs uppercase tracking-wide text-muted">{uk.workout.lastTime}</p>
        {previous.length === 0 ? (
          <p className="mt-1 text-sm">{uk.workout.noHistory}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {previous.map((set) => (
              <li
                key={set.set_number}
                className={`rounded-full px-3 py-1 text-sm tabular-nums ${source?.set_number === set.set_number ? "bg-lime/15 text-lime" : "bg-panel-2"}`}
              >
                {segmentText(set)}
              </li>
            ))}
          </ul>
        )}
      </div>

      {sets.length > 0 ? (
        <div className="mt-3 rounded-2xl bg-ink px-3 py-3">
          <p className="text-sm tabular-nums">
            {formatWeight(totals.durationMin)} {uk.workout.min}
            {" · "}
            {formatMeasure(totals.distanceKm)} {uk.workout.km}
            {totals.kcal !== null ? ` · ~${totals.kcal} ${uk.workout.kcal}` : ""}
          </p>
          {totals.kcal !== null ? <p className="mt-1 text-xs text-muted">{uk.workout.approx}</p> : null}
        </div>
      ) : null}

      {bodyWeightKg === null ? (
        <form className="mt-3 space-y-2 rounded-2xl bg-ink px-3 py-3" aria-labelledby={weightTitleId} onSubmit={(event) => void saveWeight(event)}>
          <p id={weightTitleId} className="text-sm">{uk.workout.needWeight}</p>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={weightId} className="mb-1.5 block text-sm text-muted">{uk.workout.weight}, {uk.kg}</label>
              <input
                id={weightId}
                name="body_weight"
                className={fieldClass}
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-invalid={weightError ? true : undefined}
                aria-describedby={weightError ? weightErrorId : undefined}
                value={weightDraft}
                onChange={(event) => setWeightDraft(event.target.value)}
              />
            </div>
            <button type="submit" className="h-12 shrink-0 rounded-xl bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50" disabled={busy || savingWeight}>
              {savingWeight ? uk.saving : uk.save}
            </button>
          </div>
          {weightError ? <p id={weightErrorId} role="alert" className="text-sm text-danger">{weightError}</p> : null}
        </form>
      ) : null}

      <ul className="mt-3 space-y-2">
        {sets.map((set) => {
          const kcal = bodyWeightKg !== null && bodyWeightKg > 0
            ? Math.round(treadmillKcal(set.speed_kmh, set.duration_min, set.incline_pct, bodyWeightKg))
            : null;
          return (
            <li key={set.id} className="rounded-2xl border border-line px-3 py-2">
              {editingId === set.id ? (
                <div className="space-y-3">
                  <NumberStepper
                    label={uk.workout.duration}
                    name="duration_min"
                    value={editDraft.duration}
                    step={0.5}
                    min={0.5}
                    invalid={Boolean(error)}
                    describedBy={error ? errorId : undefined}
                    onChange={(duration) => setEditDraft((current) => ({ ...current, duration }))}
                  />
                  <NumberStepper
                    label={uk.workout.speed}
                    name="speed_kmh"
                    value={editDraft.speed}
                    step={0.1}
                    min={0.1}
                    tenth
                    invalid={Boolean(error)}
                    describedBy={error ? errorId : undefined}
                    onChange={(speed) => setEditDraft((current) => ({ ...current, speed }))}
                  />
                  <NumberStepper
                    label={uk.workout.incline}
                    name="incline_pct"
                    value={editDraft.incline}
                    step={0.5}
                    min={0}
                    invalid={Boolean(error)}
                    describedBy={error ? errorId : undefined}
                    onChange={(incline) => setEditDraft((current) => ({ ...current, incline }))}
                  />
                  {error ? <p id={errorId} role="alert" className="text-sm text-danger">{error}</p> : null}
                  <button
                    type="button"
                    className="h-12 w-full rounded-xl bg-lime px-3 text-sm font-semibold text-ink disabled:opacity-50"
                    disabled={busy || savingEdit}
                    onClick={() => {
                      const parsed = readDraft(editDraft);
                      if (!parsed || savingEdit) return;
                      setSavingEdit(true);
                      void onUpdate(set, parsed).then((ok) => {
                        if (ok) setEditingId((current) => current === set.id ? null : current);
                      }).finally(() => setSavingEdit(false));
                    }}
                  >
                    {savingEdit ? uk.saving : uk.save}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 tabular-nums">
                    <span className="mr-2 text-muted">{set.set_number}</span>
                    {segmentText(set)}
                    {" · "}
                    {formatMeasure(treadmillDistanceKm(set.speed_kmh, set.duration_min))} {uk.workout.km}
                    {kcal !== null ? ` · ${fill(uk.workout.segmentKcal, { kcal })}` : ""}
                  </p>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      className={chipButton}
                      onClick={() => {
                        setEditingId(set.id);
                        setEditDraft(draftFrom(set));
                        setError("");
                      }}
                    >
                      {uk.edit}
                    </button>
                    <button type="button" className={chipDanger} onClick={() => setSetToDelete(set)}>
                      {uk.delete}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form className="mt-4 space-y-3" aria-labelledby={titleId} onSubmit={(event) => void addSegment(event)}>
        <NumberStepper
          label={uk.workout.duration}
          name="duration_min"
          value={draft.duration}
          step={0.5}
          min={0.5}
          invalid={Boolean(error) && editingId === null}
          describedBy={error && editingId === null ? errorId : undefined}
          onChange={(duration) => setDraft((current) => ({ ...current, duration }))}
        />
        <NumberStepper
          label={uk.workout.speed}
          name="speed_kmh"
          value={draft.speed}
          step={0.1}
          min={0.1}
          tenth
          invalid={Boolean(error) && editingId === null}
          describedBy={error && editingId === null ? errorId : undefined}
          onChange={(speed) => setDraft((current) => ({ ...current, speed }))}
        />
        <NumberStepper
          label={uk.workout.incline}
          name="incline_pct"
          value={draft.incline}
          step={0.5}
          min={0}
          enterKeyHint="done"
          invalid={Boolean(error) && editingId === null}
          describedBy={error && editingId === null ? errorId : undefined}
          onChange={(incline) => setDraft((current) => ({ ...current, incline }))}
        />
        {error && editingId === null ? <p id={errorId} role="alert" className="text-sm text-danger">{error}</p> : null}
        <button type="submit" className={primaryButton} disabled={busy || adding}>
          {adding ? uk.saving : uk.workout.addSegment}
        </button>
      </form>
      {setToDelete ? (
        <ConfirmDialog
          body={uk.workout.deleteSetConfirm}
          confirmLabel={uk.delete}
          busy={busy}
          onClose={() => setSetToDelete(null)}
          onConfirm={() => {
            const target = setToDelete;
            setSetToDelete(null);
            void onDelete(target);
          }}
        />
      ) : null}
    </section>
  );
}

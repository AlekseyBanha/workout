import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { fill, uk } from "../../i18n/uk.ts";
import { formatWeight, isHalfStep, parseDecimal } from "../../lib/numbers.ts";
import {
  prefillForNextSet,
  previousSetFor,
  suggestProgression,
  type ProgressionSettings,
  type ProgressionSuggestion,
  type SetSnapshot,
  type StrengthSnapshot,
  type TreadmillSnapshot,
} from "../../lib/progression.ts";
import type { Exercise, SetMetrics, WorkoutSet } from "../../lib/types.ts";
import { armLockScreenRest, cancelLockScreenArm } from "../../lib/lock-screen-rest.ts";
import { chipButton, chipDanger, ConfirmDialog, fieldClass, primaryButton } from "../ui.tsx";
import { NumberStepper } from "./NumberStepper.tsx";
import { TreadmillBlock } from "./TreadmillBlock.tsx";

type Draft = { weight: string; reps: string };

function draftFrom(weight: number, reps: number): Draft {
  return { weight: formatWeight(weight), reps: String(reps) };
}

function draftMatches(draft: Draft, suggestion: ProgressionSuggestion): boolean {
  const weight = parseDecimal(draft.weight);
  const reps = Number(draft.reps);
  return weight === suggestion.weight && reps === suggestion.reps;
}

type StrengthSet = Extract<WorkoutSet, { kind: "strength" }>;

export function ExerciseBlock({
  exercise,
  sets,
  previous,
  settings,
  busy,
  bodyWeightKg,
  onSaveWeight,
  onAdd,
  onUpdate,
  onDelete,
  onRemove,
}: {
  exercise: Exercise;
  sets: WorkoutSet[];
  previous: SetSnapshot[];
  settings: ProgressionSettings;
  busy: boolean;
  bodyWeightKg: number | null;
  onSaveWeight: (value: number) => Promise<boolean>;
  onAdd: (input: SetMetrics) => Promise<boolean>;
  onUpdate: (set: WorkoutSet, input: SetMetrics) => Promise<boolean>;
  onDelete: (set: WorkoutSet) => Promise<void>;
  onRemove: () => void;
}) {
  if (exercise.log_mode === "treadmill") {
    return (
      <TreadmillBlock
        exercise={exercise}
        sets={sets.filter((set): set is Extract<WorkoutSet, { kind: "treadmill" }> => set.kind === "treadmill")}
        previous={previous.filter((set): set is TreadmillSnapshot => set.kind === "treadmill")}
        busy={busy}
        bodyWeightKg={bodyWeightKg}
        onSaveWeight={onSaveWeight}
        onAdd={onAdd}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onRemove={onRemove}
      />
    );
  }
  return (
    <StrengthBlock
      exercise={exercise}
      sets={sets.filter((set): set is StrengthSet => set.kind === "strength")}
      previous={previous.filter((set): set is StrengthSnapshot => set.kind === "strength")}
      settings={settings}
      busy={busy}
      onAdd={onAdd}
      onUpdate={onUpdate}
      onDelete={onDelete}
      onRemove={onRemove}
    />
  );
}

function StrengthBlock({
  exercise,
  sets,
  previous,
  settings,
  busy,
  onAdd,
  onUpdate,
  onDelete,
  onRemove,
}: {
  exercise: Exercise;
  sets: StrengthSet[];
  previous: StrengthSnapshot[];
  settings: ProgressionSettings;
  busy: boolean;
  onAdd: (input: SetMetrics) => Promise<boolean>;
  onUpdate: (set: WorkoutSet, input: SetMetrics) => Promise<boolean>;
  onDelete: (set: WorkoutSet) => Promise<void>;
  onRemove: () => void;
}) {
  const titleId = useId();
  const errorId = useId();
  const nextNumber = (sets[sets.length - 1]?.set_number ?? 0) + 1;
  const [draft, setDraft] = useState<Draft>({ weight: "", reps: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>({ weight: "", reps: "" });
  const [error, setError] = useState("");
  const [pulse, setPulse] = useState(0);
  const [adding, setAdding] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [setToDelete, setSetToDelete] = useState<WorkoutSet | null>(null);
  const seeded = useRef(false);

  useEffect(() => {
    if (seeded.current) return;
    const prefill = prefillForNextSet(previous, nextNumber);
    if (!prefill || prefill.kind !== "strength") return;
    seeded.current = true;
    setDraft((current) => (current.weight || current.reps ? current : draftFrom(prefill.weight, prefill.reps)));
  }, [previous, nextNumber]);

  const suggestion = useMemo(
    () => suggestProgression(previous, nextNumber, settings),
    [previous, nextNumber, settings],
  );
  const source = useMemo(() => previousSetFor(previous, nextNumber), [previous, nextNumber]);
  const applied = suggestion ? draftMatches(draft, suggestion) : false;

  useEffect(() => {
    if (pulse === 0) return;
    const timer = window.setTimeout(() => setPulse(0), 700);
    return () => window.clearTimeout(timer);
  }, [pulse]);

  function applySuggestion() {
    if (!suggestion) return;
    setDraft(draftFrom(suggestion.weight, suggestion.reps));
    setError("");
    setPulse((value) => value + 1);
  }

  function readDraft(value: Draft): { weight: number; reps: number } | null {
    const weight = parseDecimal(value.weight);
    const reps = Number(value.reps);
    if (weight === null || weight < 0 || weight > 999 || !isHalfStep(weight)) {
      setError(weight === null || weight < 0 ? uk.errors.weight : uk.errors.weightStep);
      return null;
    }
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) {
      setError(uk.errors.reps);
      return null;
    }
    setError("");
    return { weight, reps };
  }

  async function addSet() {
    if (adding) return;
    const parsed = readDraft(draft);
    if (!parsed) return;
    const snapshot = draft;
    const following = prefillForNextSet(previous, nextNumber + 1);
    const nextDraft = following && following.kind === "strength" ? draftFrom(following.weight, following.reps) : { weight: "", reps: "" };
    setDraft(nextDraft);
    setAdding(true);
    armLockScreenRest();
    let ok = false;
    try {
      ok = await onAdd({ kind: "strength", weight: parsed.weight, reps: parsed.reps });
    } finally {
      setAdding(false);
    }
    if (ok) return;
    cancelLockScreenArm();
    setDraft((current) => current.weight === nextDraft.weight && current.reps === nextDraft.reps ? snapshot : current);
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
                {formatWeight(set.weight)} {uk.kg} × {set.reps}
              </li>
            ))}
          </ul>
        )}
      </div>

      {suggestion ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-lime/10 px-3 py-3">
          <p className="text-sm font-medium text-lime">
            {suggestion.kind === "weight"
              ? fill(uk.workout.suggestWeight, {
                step: formatWeight(suggestion.step),
                weight: formatWeight(suggestion.weight),
                reps: suggestion.reps,
              })
              : fill(uk.workout.suggestReps, {
                step: suggestion.step,
                weight: formatWeight(suggestion.weight),
                reps: suggestion.reps,
              })}
          </p>
          <button
            type="button"
            className="rounded-full bg-lime px-3 py-1.5 text-sm font-semibold text-ink"
            onPointerDown={(event) => {
              event.preventDefault();
              applySuggestion();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              applySuggestion();
            }}
          >
            {applied ? uk.workout.applied : uk.workout.apply}
          </button>
        </div>
      ) : null}

      <ul className="mt-3 space-y-2">
        {sets.map((set) => (
          <li key={set.id} className="rounded-2xl border border-line px-3 py-2">
            {editingId === set.id ? (
              <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <input
                  className={fieldClass}
                  inputMode="decimal"
                  aria-label={uk.workout.weight}
                  value={editDraft.weight}
                  onChange={(event) => setEditDraft((current) => ({ ...current, weight: event.target.value }))}
                />
                <input
                  className={fieldClass}
                  inputMode="numeric"
                  aria-label={uk.workout.reps}
                  value={editDraft.reps}
                  onChange={(event) => setEditDraft((current) => ({ ...current, reps: event.target.value }))}
                />
                <button
                  type="button"
                  className="h-12 rounded-xl bg-lime px-3 text-sm font-semibold text-ink disabled:opacity-50"
                  disabled={busy || savingEdit}
                  onClick={() => {
                    const parsed = readDraft(editDraft);
                    if (!parsed || savingEdit) return;
                    setSavingEdit(true);
                    void onUpdate(set, { kind: "strength", weight: parsed.weight, reps: parsed.reps }).then((ok) => {
                      if (ok) setEditingId((current) => current === set.id ? null : current);
                    }).finally(() => setSavingEdit(false));
                  }}
                >
                  {savingEdit ? uk.saving : uk.save}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <p className="tabular-nums">
                  <span className="mr-2 text-muted">{set.set_number}</span>
                  {formatWeight(set.weight)} {uk.kg} × {set.reps}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={chipButton}
                    onClick={() => {
                      setEditingId(set.id);
                      setEditDraft(draftFrom(set.weight, set.reps));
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
        ))}
      </ul>

      <form className="mt-4" aria-labelledby={titleId} onSubmit={(event: FormEvent) => { event.preventDefault(); void addSet(); }}>
        <div className="grid grid-cols-2 gap-3">
          <NumberStepper
            label={uk.workout.weight}
            name="weight"
            value={draft.weight}
            step={0.5}
            min={0}
            pulse={pulse > 0}
            invalid={Boolean(error)}
            describedBy={error ? errorId : undefined}
            onChange={(weight) => setDraft((current) => ({ ...current, weight }))}
          />
          <NumberStepper
            label={uk.workout.reps}
            name="reps"
            value={draft.reps}
            step={1}
            integer
            pulse={pulse > 0}
            enterKeyHint="done"
            invalid={Boolean(error)}
            describedBy={error ? errorId : undefined}
            onChange={(reps) => setDraft((current) => ({ ...current, reps }))}
          />
        </div>
        {error ? <p id={errorId} role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
        <button type="submit" className={`${primaryButton} mt-3`} disabled={busy || adding}>
          {adding ? uk.saving : uk.workout.addSet}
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

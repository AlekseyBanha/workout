import { useId } from "react";
import { uk } from "../../i18n/uk.ts";
import { formatMeasure, formatWeight, parseDecimal, roundToHalf, roundToTenth } from "../../lib/numbers.ts";
import { numberClass } from "../ui.tsx";

export function NumberStepper({
  label,
  value,
  step,
  min = step,
  integer = false,
  tenth = false,
  pulse = false,
  invalid = false,
  describedBy,
  name,
  enterKeyHint,
  onChange,
}: {
  label: string;
  value: string;
  step: number;
  min?: number;
  integer?: boolean;
  tenth?: boolean;
  pulse?: boolean;
  invalid?: boolean;
  describedBy?: string;
  name?: string;
  enterKeyHint?: "done" | "next";
  onChange: (value: string) => void;
}) {
  const id = useId();

  function bump(direction: number) {
    const current = parseDecimal(value) ?? 0;
    const raw = current + direction * step;
    const next = integer
      ? Math.max(min, Math.round(raw))
      : tenth
        ? Math.max(min, roundToTenth(raw))
        : Math.max(min, roundToHalf(raw));
    onChange(integer ? String(Math.round(next)) : tenth ? formatMeasure(next) : formatWeight(next));
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-muted">{label}</label>
      <div className="grid grid-cols-[3rem_1fr_3rem] gap-2">
        <button type="button" className="h-16 rounded-2xl border border-line text-2xl" aria-label={uk.workout.decrease} onClick={() => bump(-1)}>
          −
        </button>
        <input
          id={id}
          name={name}
          className={`${numberClass}${pulse ? " ring-2 ring-lime" : ""}`}
          inputMode={integer ? "numeric" : "decimal"}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={enterKeyHint}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="h-16 rounded-2xl border border-line text-2xl" aria-label={uk.workout.increase} onClick={() => bump(1)}>
          +
        </button>
      </div>
    </div>
  );
}

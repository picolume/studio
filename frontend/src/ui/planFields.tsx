import { useState } from 'react';
import { formatLength, MAX_POSITION, MIN_LENGTH, MM, parseLength } from '../core/drawing';
import type { LengthUnit } from '../core/model';

export function LengthInput({
  label,
  value,
  unit,
  onValue,
  onClear,
  hint,
  signed = false,
  zero = false,
}: {
  label: string;
  value: number | null;
  unit: LengthUnit;
  onValue: (mm: number) => void;
  /** Allows a blank value, meaning unknown. */
  onClear?: () => void;
  hint?: string;
  signed?: boolean;
  zero?: boolean;
}) {
  const [text, input] = useState<string | null>(null);
  const parsed = text === null ? null : parseLength(text, unit);
  const invalid =
    !!text?.trim() &&
    (parsed === null || Math.abs(parsed) > MAX_POSITION || (!signed && parsed < (zero ? 0 : MIN_LENGTH)));
  return (
    <label className="planLength">
      {label}
      <input
        aria-label={label}
        aria-invalid={invalid}
        title={invalid ? 'Try 36, 3 ft 2 in or 914 mm' : undefined}
        placeholder={hint ?? formatLength(36 * MM.in, unit)}
        value={text ?? (value === null ? '' : formatLength(value, unit))}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          if (text?.trim() === '' && value !== null) onClear?.();
          else if (parsed !== null && !invalid) onValue(parsed);
          input(null);
        }}
      />
    </label>
  );
}
export function NameInput({
  label,
  value,
  onValue,
}: {
  label: string;
  value: string;
  onValue: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        key={value}
        aria-label={label}
        defaultValue={value}
        maxLength={32}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const name = e.target.value.trim();
          if (!name) e.target.value = value;
          else if (name !== value) onValue(name);
        }}
      />
    </label>
  );
}

/** Blank means unknown. A number box would have to show a count nobody confirmed. */
export function CountInput({
  label,
  hint = 'Unknown',
  value,
  min,
  change,
}: {
  label: string;
  hint?: string;
  value: number | null;
  min: number;
  change: (count: number | null) => void;
}) {
  const [text, input] = useState<string | null>(null);
  return (
    <label className="numBox">
      <input
        aria-label={label}
        type="number"
        placeholder={hint}
        min={min}
        max={4096}
        value={text ?? value ?? ''}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          // Invalid text also reads as blank. Keep the last count in that case.
          if (text !== null && !e.target.validity?.badInput) {
            const next = text === '' ? null : Math.max(min, Math.min(4096, Math.round(+text)));
            if (next !== value) change(next);
          }
          input(null);
        }}
      />
    </label>
  );
}

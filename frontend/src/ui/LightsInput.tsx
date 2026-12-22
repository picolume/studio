import { useState } from 'react';
import { formatLights, parseLights } from '../core/layers';
import type { LightRange } from '../core/model';

/** Takes "83–89, 100". Keeps the last good value until the text makes sense. */
export function LightsInput({
  label,
  lights,
  leds,
  empty,
  change,
}: {
  label: string;
  lights: LightRange[];
  leds: number;
  /** What no numbers means here. */
  empty: string;
  change: (lights: LightRange[]) => void;
}) {
  const [text, input] = useState<string | null>(null);
  const read = text === null ? lights : parseLights(text, leds);
  return (
    <label>
      {label}
      <input
        aria-label={label}
        aria-invalid={!read}
        placeholder={empty}
        value={text ?? formatLights(lights)}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') input(null);
        }}
        onBlur={() => {
          if (text !== null && read && formatLights(read) !== formatLights(lights)) change(read);
          input(null);
        }}
      />
      {!read && <small role="alert">Use numbers from 1 to {leds}, like 83–89, 100. List each light once.</small>}
    </label>
  );
}

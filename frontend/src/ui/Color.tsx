import { Check } from 'lucide-react';
import { HEX_RE } from '../core/effects';
const swatches = [
  '#ffffff',
  '#ff5576',
  '#ff9e43',
  '#ffdf58',
  '#44e790',
  '#32e1da',
  '#38ceff',
  '#5681ff',
  '#af80ff',
  '#fa62c4',
];
export function Color({ value, change, label }: { value: string; change: (v: string) => void; label: string }) {
  return (
    <div className="color">
      <div className="between">
        <span>{label}</span>
        <div className="hex">
          <label style={{ background: value }}>
            <input type="color" aria-label={label} value={value} onChange={(e) => change(e.target.value)} />
          </label>
          <input
            key={value}
            aria-label="Hex color"
            defaultValue={value.toUpperCase()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const v = '#' + e.target.value.replace('#', '').trim();
              if (HEX_RE.test(v)) change(v.toLowerCase());
              else e.target.value = value;
            }}
          />
        </div>
      </div>
      <div className="swatches">
        {swatches.map((v) => (
          <button
            key={v}
            aria-label={v}
            title={v}
            style={{ background: v }}
            className={v === value.toLowerCase() ? 'picked' : ''}
            onClick={() => change(v)}
          >
            {v === value.toLowerCase() && <Check size={13} strokeWidth={3} />}
          </button>
        ))}
      </div>
    </div>
  );
}

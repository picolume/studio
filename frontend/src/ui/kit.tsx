import {
  useState,
  useRef,
  useEffect,
  type ReactNode,
  type PointerEvent as ReactPointer,
  type CSSProperties,
} from 'react';
import { clamp } from './session';
import { ChevronDown } from 'lucide-react';
export function Btn({
  title,
  onClick,
  children,
  active = false,
  disabled = false,
  className = '',
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      title={title}
      aria-label={title}
      className={className + (active ? ' active' : '')}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Menu({
  title,
  children,
  label,
  end = false,
  up = false,
}: {
  title: string;
  children: ReactNode;
  label: ReactNode;
  end?: boolean;
  up?: boolean;
}) {
  const [open, toggle] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) toggle(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false);
    };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', out);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <Btn title={title} active={open} onClick={() => toggle(!open)}>
        {label}
        <ChevronDown size={13} />
      </Btn>
      {open && (
        <div
          className="popup"
          style={{ [end ? 'right' : 'left']: 0, [up ? 'bottom' : 'top']: 'calc(100% + 7px)' }}
          onClick={() => toggle(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}
export function Num({
  value,
  onValue,
  min = 0,
  max = 99999,
  unit = '',
  label,
  step = 1,
}: {
  value: number;
  onValue: (x: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  label: string;
  step?: number;
}) {
  const [v, input] = useState<string | null>(null);
  return (
    <label className="numBox">
      <input
        aria-label={label}
        type="number"
        step={step}
        min={min}
        max={max}
        value={v ?? +value.toFixed(3)}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') input(null);
        }}
        onBlur={() => {
          if (v != null && v !== '' && Number.isFinite(+v))
            onValue(clamp(step === 1 ? Math.round(+v) : +v, min, max));
          input(null);
        }}
      />
      {unit}
    </label>
  );
}
export const tint = (color: string) => ({ '--tint': color }) as CSSProperties;
export function drag(
  e: ReactPointer,
  move: (dx: number, dy: number, ev: PointerEvent) => void,
  stop: (cancel: boolean) => void = () => {},
) {
  const { clientX: x, clientY: y } = e;
  function tracking(ev: PointerEvent) {
    move(ev.clientX - x, ev.clientY - y, ev);
  }
  function finish(ev: Event) {
    window.removeEventListener('pointermove', tracking);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    window.removeEventListener('blur', finish);
    stop(ev.type !== 'pointerup');
  }
  window.addEventListener('pointermove', tracking);
  for (const name of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(name, finish);
}

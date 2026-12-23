import { useEffect, useRef } from 'react';
import { History as Clock } from 'lucide-react';
import { MAX_HISTORY, useEditor } from '../state/store';
import { goToStep } from '../state/commands';
import { Menu } from './kit';

interface Row {
  label: string;
  count: number;
  /** The place in the history just after the last of them. */
  to: number;
}
/** Changes in the order they were made. The same change made several times in a row is one row. */
export function historyRows(past: { label: string }[], future: { label: string }[]) {
  const rows = (entries: { label: string }[], from: number) => {
    const list: Row[] = [];
    entries.forEach(({ label }, i) => {
      const last = list.at(-1);
      if (last?.label === label) {
        last.count++;
        last.to = from + i + 1;
      } else list.push({ label, count: 1, to: from + i + 1 });
    });
    return list;
  };
  return { done: rows(past, 0), undone: rows([...future].reverse(), past.length) };
}

function Steps() {
  const past = useEditor((s) => s.past),
    future = useEditor((s) => s.future);
  const now = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    now.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const { done, undone } = historyRows(past, future);
  const row = ({ label, count, to }: Row, state: string) => (
    <button
      key={to}
      ref={state === 'now' ? now : undefined}
      className={state}
      aria-current={state === 'now' ? 'step' : undefined}
      title={state === 'now' ? 'The show as it is' : state === 'undone' ? 'Redo to here' : 'Undo back to here'}
      onClick={() => goToStep(to)}
    >
      {label}
      {count > 1 && <small>×{count}</small>}
    </button>
  );
  return (
    <>
      <div className="menuTitle">History</div>
      {row(
        { label: past.length >= MAX_HISTORY ? 'Oldest change kept' : 'Show as opened', count: 1, to: 0 },
        done.length ? '' : 'now',
      )}
      {done.map((r, i) => row(r, i === done.length - 1 ? 'now' : ''))}
      {undone.map((r) => row(r, 'undone'))}
    </>
  );
}
export function HistoryMenu() {
  const empty = useEditor((s) => !s.past.length && !s.future.length);
  return (
    <div className="historyMenu">
      <Menu title="History" end disabled={empty} label={<Clock />}>
        <Steps />
      </Menu>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { allActions, findActions, type Action } from './actions';

export function CommandList({ close }: { close: () => void }) {
  const [text, type] = useState('');
  const [at, move] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const actions = useMemo(allActions, []);
  const found = useMemo(() => findActions(actions, text), [actions, text]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' });
  }, [at, found]);
  function run(action?: Action) {
    if (!action || action.off?.()) return;
    // First, because many commands open a window of their own.
    close();
    void action.run();
  }
  return (
    <dialog
      role="dialog"
      open
      className="commandList"
      aria-label="Find a command"
      onKeyDown={(e) => {
        const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        } else if (e.key === 'Enter') run(found[at]);
        else if (by && found.length)
          move(
            Math.abs(by) > 1
              ? Math.max(0, Math.min(found.length - 1, at + by))
              : (at + by + found.length) % found.length,
          );
        else return;
        e.preventDefault();
      }}
    >
      <label className="commandSearch">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="command-results"
          aria-activedescendant={found[at] && 'command-' + at}
          aria-label="Find a command"
          placeholder="What do you want to do?"
          value={text}
          onChange={(e) => {
            type(e.target.value);
            move(0);
          }}
        />
      </label>
      <div className="commandResults" id="command-results" role="listbox" aria-label="Commands" ref={list}>
        {found.map((a, i) => (
          <div
            key={a.group + a.name + i}
            id={'command-' + i}
            role="option"
            aria-selected={i === at}
            aria-disabled={a.off?.() || undefined}
            onPointerMove={() => i !== at && move(i)}
            onClick={() => run(a)}
          >
            {a.icon}
            <span>{a.name}</span>
            <small>{a.group}</small>
            {a.keys && <kbd>{a.keys}</kbd>}
          </div>
        ))}
        {!found.length && <p>No command matches “{text.trim()}”.</p>}
      </div>
    </dialog>
  );
}

import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { roam } from './kit';
import './menus.css';

/** One choice, or null for a line between groups. */
export type MenuItem = {
  name: string;
  icon?: ReactNode;
  /** The shortcut that does the same. */
  keys?: string;
  off?: boolean;
  danger?: boolean;
  run: () => void;
} | null;

interface Opened {
  title: string;
  items: MenuItem[];
  x: number;
  y: number;
  /** Gets the keyboard back. */
  from: HTMLElement | null;
}
const useOpened = create<{ menu: Opened | null }>(() => ({ menu: null }));
export const closeContextMenu = () => useOpened.setState({ menu: null });

export function contextMenu(e: MouseEvent, title: string, items: MenuItem[]) {
  e.preventDefault();
  e.stopPropagation();
  // The menu key on the keyboard has no pointer position in some browsers.
  const r = e.currentTarget.getBoundingClientRect();
  const pointed = e.clientX || e.clientY;
  const from = document.activeElement;
  useOpened.setState({
    menu: {
      title,
      items,
      x: pointed ? e.clientX : r.left + 12,
      y: pointed ? e.clientY : r.top + 12,
      from: from instanceof HTMLElement ? from : null,
    },
  });
}

export function ContextMenu() {
  const menu = useOpened((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!menu || !el) return;
    // Beside the pointer, or on its other side where there is no room.
    const { width, height } = el.getBoundingClientRect();
    const fit = (at: number, size: number, room: number) =>
      Math.max(6, at + size + 6 > room ? Math.min(at - size, room - size - 6) : at);
    el.style.left = fit(menu.x, width, window.innerWidth) + 'px';
    el.style.top = fit(menu.y, height, window.innerHeight) + 'px';
    el.focus();
    const away = (e: Event) => {
      if (!(e.target instanceof Node && el.contains(e.target))) closeContextMenu();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('wheel', away, true);
    window.addEventListener('blur', away);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('resize', away);
    };
  }, [menu]);
  if (!menu) return null;
  const close = () => {
    closeContextMenu();
    if (menu.from?.isConnected) menu.from.focus({ preventScroll: true });
  };
  // Lines only between choices.
  const items = menu.items.filter((item, i, all) => item || (all[i - 1] && all.slice(i).some(Boolean)));
  return (
    <div
      className="popup contextMenu"
      role="menu"
      aria-label={menu.title}
      tabIndex={-1}
      ref={ref}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        // Shortcuts would change the show behind the menu.
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault();
          close();
        } else if (roam(e, e.currentTarget)) e.preventDefault();
      }}
    >
      <div className="menuTitle">{menu.title}</div>
      {items.map((item, i) =>
        item ? (
          <button
            key={i}
            role="menuitem"
            disabled={item.off}
            className={item.danger ? 'danger' : ''}
            onClick={() => {
              close();
              item.run();
            }}
          >
            {item.icon}
            {item.name}
            {item.keys && <kbd>{item.keys}</kbd>}
          </button>
        ) : (
          <hr key={i} />
        ),
      )}
    </div>
  );
}

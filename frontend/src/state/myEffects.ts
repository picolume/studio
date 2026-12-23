import { create } from 'zustand';
import {
  forFile,
  isEffect,
  keepEffect,
  mergeEffects,
  putEffect,
  readEffects,
  renameEffect,
  writeEffects,
  type Reusable,
} from '../core/myEffects';
import type { Proposal } from '../core/proposals';
import { getBackend } from '../platform/backend';
import { toast } from './store';

/** Effects kept on this computer. They belong to the person, so undoing a show edit never touches them. */
interface MyEffects {
  phase: 'loading' | 'ready' | 'failed';
  items: Reusable[];
  error: string;
}
export const useMyEffects = create<MyEffects>(() => ({ phase: 'loading', items: [], error: '' }));
const set = useMyEffects.setState;
const store = () => getBackend().effects;

async function read() {
  const text = await store().read();
  return { text, items: text ? readEffects(text) : [] };
}
/** Another Studio window may have changed them, so the panel reads them again each time it opens. */
export async function loadMyEffects() {
  try {
    const { items } = await read();
    set((s) =>
      s.phase === 'ready' && writeEffects(s.items) === writeEffects(items)
        ? s
        : { phase: 'ready', items, error: '' },
    );
  } catch (e) {
    set({ phase: 'failed', items: [], error: (e as Error).message });
  }
}
/** Changes start from what is stored now. A list that cannot be read is never written over. */
async function apply(recipe: (items: Reusable[]) => Reusable[]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { text, items } = await read();
    const next = recipe(items);
    if (next === items || (await store().write(text, writeEffects(next))))
      return set({ phase: 'ready', items: next, error: '' });
  }
  throw Error('Another Studio window is changing My effects. Try again.');
}
async function change(recipe: (items: Reusable[]) => Reusable[]) {
  try {
    await apply(recipe);
    return true;
  } catch (e) {
    toast((e as Error).message, 'error');
    return false;
  }
}

/** Saves from the effect editor. Returns what went wrong, so the editor can stay open and say so. */
export async function saveEdited(make: () => Reusable): Promise<string | null> {
  try {
    const item = make();
    await apply((items) => putEffect(items, item));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export async function keep(item: Reusable) {
  const had = useMyEffects.getState().items.some((s) => s.id === item.id);
  let name = item.name;
  const done = await change((items) => {
    const next = keepEffect(items, item);
    name = next.find((s) => s.id === item.id)!.name;
    return next;
  });
  if (done) toast((had ? 'Updated ' : 'Kept ') + name + ' in My effects');
  return done;
}
/** Keeps the effects an approved draft asked for. One at a time, because each save starts from what the last one stored. */
export async function keepFrom({ show, keeps }: Proposal) {
  for (const id of keeps) {
    const item = show.library?.filter(isEffect).find((s) => s.id === id);
    if (item) await keep(item);
  }
}
export const forget = (id: string) => change((items) => items.filter((s) => s.id !== id));
export const describe = (id: string, over: { name?: string; note?: string }) =>
  change((items) =>
    items.map((s) => {
      if (s.id !== id) return s;
      const copy = structuredClone(s);
      if (over.name !== undefined) {
        const taken = items.find(
          (o) => o.id !== id && o.kind === s.kind && o.name.toLowerCase() === over.name!.trim().toLowerCase(),
        );
        if (taken) throw Error('Another effect has that name');
        renameEffect(copy, over.name.trim());
      }
      if (over.note !== undefined) copy.note = over.note;
      return copy;
    }),
  );

export async function addFromFile() {
  let incoming: Reusable[];
  try {
    const text = await store().open();
    if (text === null) return;
    incoming = readEffects(text);
  } catch (e) {
    return toast((e as Error).message, 'error');
  }
  let result = { added: 0, already: 0 };
  const done = await change((items) => {
    const merged = mergeEffects(items, incoming);
    result = merged;
    return merged.added ? merged.items : items;
  });
  const { added, already } = result;
  if (done)
    toast(
      (added
        ? 'Added ' + added + (added === 1 ? ' effect' : ' effects') + ' to My effects'
        : 'Nothing new to add') + (already ? ' · ' + already + ' already there' : ''),
    );
}
/** True when a file was saved. */
export async function saveToFile(items: Reusable[], name: string) {
  try {
    const path = await store().save(
      (name.replace(/[^a-z0-9 _-]/gi, '-').trim() || 'Effects') + '.lumeffects',
      writeEffects(forFile(items)),
    );
    if (path) toast('Saved ' + (items.length === 1 ? items[0]!.name : items.length + ' effects') + ' to a file');
    return !!path;
  } catch (e) {
    toast((e as Error).message, 'error');
    return false;
  }
}

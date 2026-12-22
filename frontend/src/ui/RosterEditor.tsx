import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { create } from 'zustand';
import type { Draft } from 'immer';
import type { Id, Show } from '../core/model';
import { MAX_PROP_ID } from '../core/model';
import { newId } from '../core/ids';
import {
  addGroup,
  addPerformer,
  addProfile,
  addSection,
  assignPropsInOrder,
  COLOR_ORDERS,
  compareLabels,
  deleteGroup,
  deletePerformers,
  deleteProfile,
  deleteSection,
  groupsFromSections,
  LED_TYPES,
  MAX_LEDS,
  renamePerformer,
  RosterError,
  rosterIssues,
  setGroupMembers,
  setProfile,
  setPropId,
  setSection,
  tracksUsingGroup,
  updateProfile,
} from '../core/roster';
import { edit, toast, useEditor } from '../state/store';
import { changeHardware } from './AssignmentReview';
import { Icon } from './icons';
import { openDesigner } from './PropDesigner';

type Tab = 'performers' | 'groups' | 'sections' | 'hardware';
const useRoster = create<{ open: boolean; tab: Tab }>()(() => ({ open: false, tab: 'performers' }));
export const openRoster = (tab: Tab = 'performers') => useRoster.setState({ open: true, tab });
const close = () => useRoster.setState({ open: false });

/** Runs a roster change as one undo step; roster rule violations become a toast instead of a crash. */
function change(label: string, fn: (d: Show) => void): boolean {
  try {
    edit(label, (d: Draft<Show>) => fn(d as Show));
    return true;
  } catch (e) {
    if (e instanceof RosterError) {
      toast(e.message, 'error');
      return false;
    }
    throw e;
  }
}

/** Hardware changes can leave clips behind, so those are reviewed before they apply. */
function hardware(label: string, recipe: (d: Show) => void, cancel?: () => void) {
  try {
    changeHardware({ label, recipe, cancel });
  } catch (e) {
    if (!(e instanceof RosterError)) throw e;
    toast(e.message, 'error');
    cancel?.();
  }
}

const commitOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
  if (e.key === 'Escape') {
    e.currentTarget.value = e.currentTarget.defaultValue;
    e.currentTarget.blur();
  }
};

// ------------------------------------------------------------ performers

function PerformersTab({ show }: { show: Show }) {
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'label' | 'prop'>('label');
  const [selected, setSelected] = useState<Set<Id>>(new Set());
  const [startProp, setStartProp] = useState(1);
  const lastClicked = useRef<number | null>(null);

  const issues = useMemo(() => rosterIssues(show), [show]);
  const dupIds = useMemo(() => new Set([...issues.duplicateProps.values()].flat()), [issues]);
  const issueIds = useMemo(() => new Set([...dupIds, ...issues.noProp, ...issues.noProfile]), [dupIds, issues]);
  const groupCount = useMemo(() => {
    const m = new Map<Id, number>();
    for (const g of show.groups) for (const id of g.performerIds) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [show.groups]);
  const inDrill = useMemo(() => new Set(show.drill.flatMap((s) => Object.keys(s.positions))), [show.drill]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return show.performers
      .filter((p) =>
        sectionFilter === 'all' ? true : sectionFilter === 'none' ? !p.sectionId : p.sectionId === sectionFilter,
      )
      .filter((p) => !issuesOnly || issueIds.has(p.id))
      .filter((p) => !q || p.label.toLowerCase().includes(q) || String(p.propId ?? '') === q)
      .sort((a, b) =>
        sortBy === 'prop'
          ? (a.propId ?? 999) - (b.propId ?? 999) || compareLabels(a.label, b.label)
          : compareLabels(a.label, b.label),
      );
  }, [show.performers, query, sectionFilter, issuesOnly, issueIds, sortBy]);

  const sel = rows.filter((r) => selected.has(r.id)).map((r) => r.id);
  const toggle = (index: number, shift: boolean) => {
    const id = rows[index]!.id;
    setSelected((s) => {
      const n = new Set(s);
      const on = !n.has(id);
      if (shift && lastClicked.current != null) {
        const [a, b] = [Math.min(lastClicked.current, index), Math.max(lastClicked.current, index)];
        for (let i = a; i <= b; i++) on ? n.add(rows[i]!.id) : n.delete(rows[i]!.id);
      } else on ? n.add(id) : n.delete(id);
      return n;
    });
    lastClicked.current = index;
  };
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <>
      <div className="stats">
        <div className="stat">
          <b>{show.performers.length}</b>
          <span>Performers</span>
        </div>
        <div className={`stat ${issues.duplicateProps.size ? 'warn' : 'mut'}`}>
          <b>{issues.duplicateProps.size}</b>
          <span>Prop IDs used twice</span>
        </div>
        <div className={`stat ${issues.noProp.length ? 'warn' : 'mut'}`}>
          <b>{issues.noProp.length}</b>
          <span>Without a prop</span>
        </div>
        <div className={`stat ${issues.noProfile.length ? 'warn' : 'mut'}`}>
          <b>{issues.noProfile.length}</b>
          <span>Props without hardware</span>
        </div>
      </div>

      <div className="dev-tools">
        <label className="lib-search" style={{ margin: 0, width: 200 }}>
          <Icon name="search" size={13} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Label or prop #"
            aria-label="Find performer"
          />
        </label>
        <select
          className="inp"
          style={{ width: 160 }}
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          aria-label="Section filter"
        >
          <option value="all">All sections</option>
          {show.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="none">No section</option>
        </select>
        <label className="chk">
          <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} />
          Needs attention
        </label>
        <span style={{ flex: 1 }} />
        <div className="seg" role="radiogroup" aria-label="Sort">
          <button
            role="radio"
            aria-checked={sortBy === 'label'}
            className={sortBy === 'label' ? 'on' : ''}
            onClick={() => setSortBy('label')}
          >
            By label
          </button>
          <button
            role="radio"
            aria-checked={sortBy === 'prop'}
            className={sortBy === 'prop' ? 'on' : ''}
            onClick={() => setSortBy('prop')}
          >
            By prop
          </button>
        </div>
        <button
          className="sm-btn"
          onClick={() => {
            const id = newId('perf');
            change('Add performer', (d) => {
              addPerformer(d, id, {
                sectionId: sectionFilter !== 'all' && sectionFilter !== 'none' ? sectionFilter : null,
              });
            });
          }}
        >
          <Icon name="plus" size={13} />
          Performer
        </button>
      </div>

      {sel.length > 0 && (
        <div
          className="note-box"
          style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}
        >
          <b>{sel.length} selected</b>
          <span className="pair">
            <label className="u" htmlFor="ro-start">
              Number props from
            </label>
            <input
              id="ro-start"
              className="inp mono"
              type="number"
              min={1}
              max={MAX_PROP_ID}
              value={startProp}
              onChange={(e) => setStartProp(Number(e.target.value) || 1)}
              style={{ width: 64 }}
            />
            <button
              className="sm-btn"
              onClick={() => {
                let r = { first: 0, last: 0 };
                if (
                  change('Number props', (d) => {
                    r = assignPropsInOrder(d, sel, startProp);
                  })
                )
                  toast(`Props ${r.first}–${r.last} assigned in the order shown`);
              }}
            >
              Apply
            </button>
          </span>
          <select
            className="inp"
            style={{ width: 150 }}
            value=""
            aria-label="Set section"
            onChange={(e) => {
              const v = e.target.value;
              if (v) change('Set section', (d) => setSection(d, sel, v === '__none' ? null : v));
            }}
          >
            <option value="">Set section…</option>
            {show.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="__none">No section</option>
          </select>
          <select
            className="inp"
            style={{ width: 160 }}
            value=""
            aria-label="Set hardware"
            onChange={(e) => {
              const v = e.target.value;
              if (v) hardware('Set hardware', (d) => setProfile(d, sel, v === '__none' ? null : v));
            }}
          >
            <option value="">Set hardware…</option>
            {show.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.ledCount} LEDs
              </option>
            ))}
            <option value="__none">No hardware</option>
          </select>
          <button
            className="sm-btn"
            onClick={() => {
              const id = newId('group');
              if (
                change('New group', (d) => {
                  addGroup(d, id, 'New group', sel);
                })
              ) {
                toast(`Made a group of ${sel.length}. Rename it on the Groups tab.`);
              }
            }}
          >
            Make group
          </button>
          <button
            className="sm-btn"
            style={{ marginLeft: 'auto', color: 'var(--bad)' }}
            onClick={() => {
              if (
                change(`Delete ${sel.length} performer${sel.length > 1 ? 's' : ''}`, (d) =>
                  deletePerformers(d, sel),
                )
              ) {
                setSelected(new Set());
                toast(`Deleted ${sel.length}. Ctrl+Z to undo.`);
              }
            }}
          >
            <Icon name="trash" size={13} />
            Delete
          </button>
        </div>
      )}

      <div className="table-wrap" style={{ maxHeight: 'calc(100vh - 360px)', overflow: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th style={{ width: 28 }}>
                <input
                  type="checkbox"
                  aria-label="Select all shown"
                  checked={allOn}
                  onChange={() => setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id)))}
                />
              </th>
              <th>Label</th>
              <th>Section</th>
              <th>Prop #</th>
              <th>Hardware</th>
              <th>Groups</th>
              <th>Drill</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const dup = dupIds.has(p.id);
              const noHw = p.propId != null && !show.profiles.some((x) => x.id === p.profileId);
              return (
                <tr key={p.id} style={selected.has(p.id) ? { background: 'var(--accent-soft)' } : undefined}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.label}`}
                      checked={selected.has(p.id)}
                      onChange={() => undefined}
                      onClick={(e) => toggle(i, e.shiftKey)}
                    />
                  </td>
                  <td>
                    <input
                      key={p.label}
                      className="inp mono"
                      defaultValue={p.label}
                      aria-label="Label"
                      style={{ width: 90 }}
                      onKeyDown={commitOnEnter}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== p.label && !change('Rename performer', (d) => renamePerformer(d, p.id, v)))
                          e.target.value = p.label;
                      }}
                    />
                  </td>
                  <td>
                    <select
                      className="inp"
                      value={p.sectionId ?? ''}
                      aria-label="Section"
                      style={{ width: 140 }}
                      onChange={(e) => change('Set section', (d) => setSection(d, [p.id], e.target.value || null))}
                    >
                      <option value="">—</option>
                      {show.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      key={`${p.id}-${p.propId}`}
                      className="inp mono"
                      type="number"
                      min={1}
                      max={MAX_PROP_ID}
                      defaultValue={p.propId ?? ''}
                      aria-label="Prop number"
                      placeholder="—"
                      style={{ width: 70, ...(dup ? { borderColor: 'var(--bad)', color: 'var(--bad)' } : {}) }}
                      title={dup ? 'Another performer has this prop ID' : undefined}
                      onKeyDown={commitOnEnter}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const v = raw === '' ? null : Number(raw);
                        if (v === p.propId) return;
                        let r = { takenFrom: null as string | null };
                        if (
                          change('Set prop', (d) => {
                            r = setPropId(d, p.id, v);
                          })
                        ) {
                          if (r.takenFrom) toast(`Prop #${v} moved from ${r.takenFrom} to ${p.label}`);
                        } else e.target.value = p.propId == null ? '' : String(p.propId);
                      }}
                    />
                  </td>
                  <td>
                    <select
                      className="inp"
                      value={p.profileId ?? ''}
                      aria-label="Hardware"
                      style={{ width: 170, ...(noHw ? { borderColor: 'var(--bad)' } : {}) }}
                      onChange={(e) => {
                        const v = e.target.value || null;
                        hardware('Set hardware', (d) => setProfile(d, [p.id], v));
                      }}
                    >
                      <option value="">{p.propId != null ? 'None (receiver assumes 164 LEDs)' : '—'}</option>
                      {show.profiles.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} · {x.ledCount}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="num">{groupCount.get(p.id) ?? 0}</td>
                  <td>
                    {inDrill.has(p.id) ? (
                      <span className="sdot current" title="Has drill" />
                    ) : (
                      <span style={{ color: 'var(--fg-3)' }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={7} style={{ color: 'var(--fg-3)' }}>
                  No performers match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ color: 'var(--fg-3)', fontSize: 12, marginTop: 8 }}>
        Shift-click checkboxes to select a range. "Number props from" numbers the selection in the order shown and
        skips IDs other performers hold.
      </p>
    </>
  );
}

// ------------------------------------------------------------ groups

function GroupsTab({ show }: { show: Show }) {
  const [active, setActive] = useState<Id | null>(show.groups[0]?.id ?? null);
  const group = show.groups.find((g) => g.id === active) ?? show.groups[0];
  const members = new Set(group?.performerIds ?? []);
  const bySection = useMemo(() => {
    const out: { id: string; name: string; color: string; people: Show['performers'] }[] = show.sections.map(
      (s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        people: show.performers
          .filter((p) => p.sectionId === s.id)
          .sort((a, b) => compareLabels(a.label, b.label)),
      }),
    );
    const none = show.performers
      .filter((p) => !p.sectionId || !show.sections.some((s) => s.id === p.sectionId))
      .sort((a, b) => compareLabels(a.label, b.label));
    if (none.length) out.push({ id: '__none', name: 'No section', color: '#888888', people: none });
    return out.filter((s) => s.people.length);
  }, [show.sections, show.performers]);

  const setMembers = (ids: Id[]) => group && change('Change group', (d) => setGroupMembers(d, group.id, ids));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)', gap: 14 }}>
      <div>
        <div className="dev-tools">
          <button
            className="sm-btn"
            onClick={() => {
              const id = newId('group');
              if (
                change('New group', (d) => {
                  addGroup(d, id);
                })
              )
                setActive(id);
            }}
          >
            <Icon name="plus" size={13} />
            Group
          </button>
          <button
            className="sm-btn"
            title="One group per section, with the section's members"
            onClick={() => {
              let r = { created: 0, updated: 0 };
              if (
                change('Groups from sections', (d) => {
                  r = groupsFromSections(d, () => newId('group'));
                })
              )
                toast(`${r.created} group${r.created === 1 ? '' : 's'} created, ${r.updated} refreshed`);
            }}
          >
            From sections
          </button>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'calc(100vh - 260px)', overflow: 'auto' }}>
          <table style={{ minWidth: 0 }}>
            <tbody>
              {show.groups.map((g) => {
                const users = tracksUsingGroup(show, g.id);
                return (
                  <tr
                    key={g.id}
                    onClick={() => setActive(g.id)}
                    style={{ cursor: 'pointer', background: g.id === group?.id ? 'var(--panel-3)' : undefined }}
                  >
                    <td style={{ width: 12 }}>
                      <span className="sdot" style={{ background: g.color, borderRadius: 2 }} />
                    </td>
                    <td>
                      {g.name}
                      <div style={{ color: 'var(--fg-3)', fontSize: 11.5 }}>
                        {g.performerIds.length} performers
                        {users.length ? ` · ${users.length} track${users.length > 1 ? 's' : ''}` : ''}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {group ? (
        <div>
          <div className="dev-tools">
            <input
              key={group.id + group.name}
              className="inp"
              defaultValue={group.name}
              aria-label="Group name"
              style={{ width: 200 }}
              onKeyDown={commitOnEnter}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== group.name)
                  change('Rename group', (d) => {
                    const g = d.groups.find((x) => x.id === group.id);
                    if (g) g.name = v;
                  });
              }}
            />
            <input
              type="color"
              value={group.color}
              aria-label="Group color"
              onChange={(e) => {
                const v = e.target.value;
                change('Group color', (d) => {
                  const g = d.groups.find((x) => x.id === group.id);
                  if (g) g.color = v;
                });
              }}
            />
            <span style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>
              {group.performerIds.length} of {show.performers.length}
            </span>
            <span style={{ flex: 1 }} />
            <button className="sm-btn" onClick={() => setMembers(show.performers.map((p) => p.id))}>
              All
            </button>
            <button className="sm-btn" onClick={() => setMembers([])}>
              None
            </button>
            <button
              className="sm-btn"
              style={{ color: 'var(--bad)' }}
              disabled={tracksUsingGroup(show, group.id).length > 0}
              title={
                tracksUsingGroup(show, group.id).length
                  ? `Used by ${tracksUsingGroup(show, group.id).join(', ')}`
                  : 'Delete group'
              }
              onClick={() => {
                if (change('Delete group', (d) => deleteGroup(d, group.id))) setActive(null);
              }}
            >
              <Icon name="trash" size={13} />
              Delete
            </button>
          </div>
          {tracksUsingGroup(show, group.id).length > 0 && (
            <p style={{ margin: '0 0 8px', color: 'var(--fg-3)', fontSize: 12 }}>
              Lit by {tracksUsingGroup(show, group.id).join(', ')}.
            </p>
          )}
          <div style={{ maxHeight: 'calc(100vh - 300px)', overflow: 'auto' }}>
            {bySection.map((s) => {
              const ids = s.people.map((p) => p.id);
              const all = ids.every((id) => members.has(id));
              return (
                <div key={s.id} style={{ marginBottom: 12 }}>
                  <label className="chk" style={{ marginBottom: 6 }}>
                    <input
                      type="checkbox"
                      checked={all}
                      onChange={() =>
                        setMembers(all ? [...members].filter((id) => !ids.includes(id)) : [...members, ...ids])
                      }
                    />
                    <span className="sdot" style={{ background: s.color, borderRadius: 2 }} />
                    <b style={{ color: 'var(--fg)' }}>{s.name}</b>
                  </label>
                  <div className="chips">
                    {s.people.map((p) => (
                      <button
                        key={p.id}
                        className="chip"
                        style={{
                          cursor: 'pointer',
                          border: 0,
                          ...(members.has(p.id)
                            ? { background: 'var(--accent)', color: 'var(--accent-ink)' }
                            : {}),
                        }}
                        aria-pressed={members.has(p.id)}
                        onClick={() =>
                          setMembers(
                            members.has(p.id) ? [...members].filter((x) => x !== p.id) : [...members, p.id],
                          )
                        }
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p style={{ color: 'var(--fg-3)' }}>No groups yet.</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ sections

function SectionsTab({ show }: { show: Show }) {
  return (
    <>
      <div className="dev-tools">
        <button
          className="sm-btn"
          onClick={() => {
            const id = newId('sec');
            change('Add section', (d) => {
              addSection(d, id);
            });
          }}
        >
          <Icon name="plus" size={13} />
          Section
        </button>
        <span style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>
          Sections organize the roster and color the props view. Groups decide what tracks light.
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Color</th>
              <th>Name</th>
              <th>Performers</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {show.sections.map((s) => (
              <tr key={s.id}>
                <td>
                  <input
                    type="color"
                    value={s.color}
                    aria-label={`${s.name} color`}
                    onChange={(e) => {
                      const v = e.target.value;
                      change('Section color', (d) => {
                        const x = d.sections.find((y) => y.id === s.id);
                        if (x) x.color = v;
                      });
                    }}
                  />
                </td>
                <td>
                  <input
                    key={s.id + s.name}
                    className="inp"
                    defaultValue={s.name}
                    aria-label="Section name"
                    style={{ width: 220 }}
                    onKeyDown={commitOnEnter}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== s.name)
                        change('Rename section', (d) => {
                          const x = d.sections.find((y) => y.id === s.id);
                          if (x) x.name = v;
                        });
                    }}
                  />
                </td>
                <td className="num">{show.performers.filter((p) => p.sectionId === s.id).length}</td>
                <td>
                  <button
                    className="sm-btn"
                    style={{ color: 'var(--bad)' }}
                    onClick={() => change('Delete section', (d) => deleteSection(d, s.id))}
                  >
                    <Icon name="trash" size={13} />
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {!show.sections.length && (
              <tr>
                <td colSpan={4} style={{ color: 'var(--fg-3)' }}>
                  No sections yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------ hardware

function HardwareTab({ show }: { show: Show }) {
  const numField = (
    id: Id,
    key: 'ledCount' | 'brightnessCap',
    value: number,
    min: number,
    max: number,
    label: string,
    toStored = (v: number) => v,
    fromStored = (v: number) => v,
  ) => (
    <input
      key={`${id}-${key}-${value}`}
      className="inp mono"
      type="number"
      min={min}
      max={max}
      defaultValue={fromStored(value)}
      aria-label={label}
      style={{ width: 80 }}
      onKeyDown={commitOnEnter}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (!Number.isFinite(v) || toStored(v) === value) return;
        const input = e.target;
        hardware(
          `Change ${label.toLowerCase()}`,
          (d) => updateProfile(d, id, { [key]: toStored(v) }),
          () => (input.value = String(fromStored(value))),
        );
      }}
    />
  );
  return (
    <>
      <div className="dev-tools">
        <button
          className="sm-btn"
          onClick={() => {
            const id = newId('prof');
            change('Add hardware', (d) => {
              addProfile(d, id);
            });
          }}
        >
          <Icon name="plus" size={13} />
          Hardware
        </button>
        <span style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>
          Each receiver gets these settings in show.bin. LED type and color order must match the strip, or colors
          come out wrong.
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>LEDs</th>
              <th>LED type</th>
              <th>Color order</th>
              <th>Max brightness</th>
              <th>Props</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {show.profiles.map((p) => {
              const users = show.performers.filter((x) => x.profileId === p.id && x.propId != null).length;
              return (
                <tr key={p.id}>
                  <td>
                    <input
                      key={p.id + p.name}
                      className="inp"
                      defaultValue={p.name}
                      aria-label="Hardware name"
                      style={{ width: 160 }}
                      onKeyDown={commitOnEnter}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== p.name)
                          change('Rename hardware', (d) => updateProfile(d, p.id, { name: v }));
                      }}
                    />
                    {p.id === show.legacyDefaultProfileId && (
                      <div style={{ fontSize: 11, marginTop: 4 }}>Also used for unassigned IDs</div>
                    )}
                    <button className="sm-btn" onClick={() => openDesigner(p.id)}>
                      {p.design ? 'Edit design' : 'Design prop'}
                    </button>
                  </td>
                  <td>{numField(p.id, 'ledCount', p.ledCount, 1, MAX_LEDS, 'LED count')}</td>
                  <td>
                    <select
                      className="inp"
                      value={p.ledType}
                      aria-label="LED type"
                      style={{ width: 150 }}
                      onChange={(e) =>
                        change('Change LED type', (d) =>
                          updateProfile(d, p.id, { ledType: Number(e.target.value) }),
                        )
                      }
                    >
                      {LED_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="inp"
                      value={p.colorOrder}
                      aria-label="Color order"
                      style={{ width: 80 }}
                      onChange={(e) =>
                        change('Change color order', (d) =>
                          updateProfile(d, p.id, { colorOrder: Number(e.target.value) }),
                        )
                      }
                    >
                      {COLOR_ORDERS.map((o, i) => (
                        <option key={o} value={i}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className="pair">
                      {numField(
                        p.id,
                        'brightnessCap',
                        p.brightnessCap,
                        0,
                        100,
                        'Max brightness',
                        (v) => Math.round((Math.max(0, Math.min(100, v)) / 100) * 255),
                        (v) => Math.round((v / 255) * 100),
                      )}
                      <span className="u">%</span>
                    </span>
                  </td>
                  <td className="num">{users}</td>
                  <td>
                    <button
                      className="sm-btn"
                      style={{ color: 'var(--bad)' }}
                      title={users ? `${users} props use this; they will have no hardware` : 'Delete'}
                      onClick={() => hardware('Delete hardware', (d) => deleteProfile(d, p.id))}
                    >
                      <Icon name="trash" size={13} />
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
            {!show.profiles.length && (
              <tr>
                <td colSpan={7} style={{ color: 'var(--fg-3)' }}>
                  No hardware yet. Add one, then assign it to performers.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------ shell

export function RosterEditor() {
  const { open, tab } = useRoster();
  const show = useEditor((s) => s.show);
  if (!open) return null;
  const tabs: [Tab, string][] = [
    ['performers', 'Performers'],
    ['groups', 'Groups'],
    ['sections', 'Sections'],
    ['hardware', 'Hardware'],
  ];
  return (
    <div
      className="overlay"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input, select')) close();
      }}
    >
      <div className="scrim" style={{ background: 'rgba(5,8,12,.35)' }} onClick={close} />
      <aside className="drawer" role="dialog" aria-label="Roster" style={{ width: 'min(1000px, 100%)' }}>
        <div className="drawer-head">
          <div>
            <h2>Roster</h2>
            <p>Performers, the props they carry, and the groups tracks light</p>
          </div>
          <button className="x" aria-label="Close" autoFocus onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="tabs" role="tablist" style={{ padding: '6px 18px 0' }}>
          {tabs.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={`tab ${tab === id ? 'on' : ''}`}
              onClick={() => useRoster.setState({ tab: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="drawer-body">
          {tab === 'performers' && <PerformersTab show={show} />}
          {tab === 'groups' && <GroupsTab show={show} />}
          {tab === 'sections' && <SectionsTab show={show} />}
          {tab === 'hardware' && <HardwareTab show={show} />}
        </div>
      </aside>
    </div>
  );
}

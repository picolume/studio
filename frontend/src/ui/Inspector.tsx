import { useEffect, useRef, useState, memo } from 'react';
import {
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Copy,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Users,
  Settings2,
  Plus,
  Music2,
  Search,
  WandSparkles,
  RotateCcw,
  Check,
  Layers,
  ArrowRight,
  Lock,
  Palette as PaletteIcon,
} from 'lucide-react';
import { useEditor, edit, toast, beginGesture } from '../state/store';
import { beat, get, select, useSpace, space, seek, dialog } from './session';
import { Btn, Num, Menu, tint } from './kit';
import type { Clip, Track, Show, ParamValue } from '../core/model';
import { addClip, targetTrackId, snapBeat, duplicateSelection, deleteSelection } from '../state/commands';
import { EFFECTS, paramsFor, CATEGORIES, HEX_RE } from '../core/effects';
import { Glyph } from './Timeline';
import { openRoster } from './RosterEditor';
import { phrases, palettes, compose, type Phrase, type Palette } from '../core/phrases';
import { evalClip } from '../core/render';
import { TempoMap } from '../core/tempo';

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
const previewTempo = new TempoMap([{ startBeat: 0, bpm: 120, beatsPerMeasure: 4 }]);
function Art({ clip, mini = false }: { clip: Clip; mini?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!,
      c = cv.getContext('2d')!;
    const w = (cv.width = mini ? 256 : 580),
      h = (cv.height = mini ? 94 : 180);
    let raf = 0,
      last = 0;
    const draw = (now: number) => {
      if (!mini) raf = requestAnimationFrame(draw);
      if (now - last < 35) return;
      last = now;
      const n = mini ? 46 : 90;
      const t = now % 4000;
      const sample = { ...clip, start: 0, length: 8 };
      c.fillStyle = '#0d0c18';
      c.fillRect(0, 0, w, h);
      const base = String(clip.params.color ?? '#995aff');
      const g = c.createRadialGradient(w * 0.5, h * 0.45, 1, w * 0.5, h * 0.45, w * 0.5);
      if (HEX_RE.test(base)) {
        g.addColorStop(0, base + '36');
        g.addColorStop(1, base + '00');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
      c.globalCompositeOperation = 'lighter';
      const seed = clip.effect.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
      for (let j = 0; j < 13; j++) {
        for (let i = 0; i < n; i++) {
          const u = i / n,
            phase = u * 6.28 + j * 0.11 + seed + now * 0.00045;
          const v = Math.sin(phase * (1 + (seed % 4) * 0.18)) * 0.22 + 0.12 * Math.cos(phase * 2 + j * 0.07);
          const x = u * w,
            y = h * (0.5 + v + (j - 6) * 0.015);
          const rgb = evalClip(sample, { startMs: 0, endMs: 4000 }, previewTempo, t, i, n, j, {
            x: u * 100,
            y: 20,
          });
          const col = 'rgb(' + rgb.join(',') + ')';
          const k = 1 - Math.abs(j - 6) / 8;
          c.fillStyle = col;
          c.globalAlpha = k * 0.12;
          c.fillRect(x - 5, y - 5, 11, 11);
          c.globalAlpha = 0.16 + k * 0.74;
          c.fillRect(x, y, mini ? 2 : 3, mini ? 2 : 3);
          if (HEX_RE.test(base)) {
            c.globalAlpha = 0.23;
            c.fillStyle = base;
            c.fillRect(x, y, 2, 2);
          }
        }
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    };
    draw(mini ? 1250 : performance.now());
    if (!mini && raf === 0) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [clip, mini]);
  return <canvas ref={ref} className="art" aria-label="Effect illustration" />;
}
function Color({ value, change, label }: { value: string; change: (v: string) => void; label: string }) {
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
function ParamSlider({
  label,
  p,
  value,
  max,
}: {
  label: string;
  p: 'speed' | 'width';
  value: number;
  max: number;
}) {
  const ref = useRef<ReturnType<typeof beginGesture>>();
  const [num, local] = useState(value);
  const selected = get().selection.clipIds;
  const apply = (v: number) => (d: Show) => {
    for (const c of d.clips) if (selected.includes(c.id)) c.params[p] = v;
  };
  const done = () => {
    ref.current?.commit(label, apply(num));
    ref.current = undefined;
  };
  return (
    <div>
      <div className="between">
        <span>{label}</span>
        <span className="readout">{p === 'width' ? Math.round(value * 100) + '%' : value.toFixed(2) + '×'}</span>
      </div>
      <input
        aria-label={label}
        type="range"
        min=".05"
        step=".05"
        max={max}
        value={value}
        style={tint(((value - 0.05) / (max - 0.05)) * 100 + '%')}
        onPointerDown={() => {
          ref.current = beginGesture();
          local(value);
        }}
        onChange={(e) => {
          const v = +e.target.value;
          local(v);
          if (ref.current) ref.current.preview(apply(v));
          else edit(label, apply(v));
        }}
        onPointerUp={done}
        onPointerCancel={done}
        onBlur={done}
      />
    </div>
  );
}
function ClipEditor({ clip: c, track: t }: { clip: Clip; track: Track }) {
  const show = useEditor((s) => s.show);
  const def = EFFECTS[c.effect];
  const update = (fn: (c: Clip) => void) => edit('Edit clip', (d) => fn(d.clips.find((a) => a.id === c.id)!));
  const param = (k: string, v: ParamValue) =>
    update((c) => {
      c.params[k] = v;
    });
  const params = def?.params ?? [];
  const color = String(c.params.color ?? '#af80ff');
  return (
    <>
      <section className="details">
        <div className="between">
          <div className="tag">
            <em style={{ background: show.groups.find((g) => g.id === t.groupId)?.color }} />
            {t.name}
          </div>
          <div className="inline">
            <Btn title="Duplicate clip (Ctrl D)" disabled={t.lock} onClick={duplicateSelection}>
              <Copy />
            </Btn>
            <Btn title="Delete clip" disabled={t.lock} onClick={deleteSelection}>
              <Trash2 />
            </Btn>
          </div>
        </div>
        <div className="effectName">
          <span style={tint(color)}>
            <Glyph id={c.effect} />
          </span>
          <select
            aria-label="Effect"
            value={c.effect}
            disabled={t.lock}
            onChange={(e) =>
              update((c) => {
                c.effect = e.target.value;
                c.params = paramsFor(c.effect, { color });
              })
            }
          >
            {!def && <option>{c.effect}</option>}
            {Object.values(EFFECTS).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
        <Art clip={c} />
        {t.lock && (
          <button className="soft" onClick={() => select([], t.id)}>
            <Lock />
            Track locked
          </button>
        )}
      </section>
      <fieldset disabled={t.lock}>
        <section>
          <h4>Timing</h4>
          <div className="two">
            <div>
              Start
              <Num
                label="Start beat"
                value={c.start}
                max={show.lengthBeats - c.length}
                unit="beat"
                step={0.25}
                onValue={(v) => {
                  update((c) => {
                    c.start = v;
                  });
                  seek(v);
                }}
              />
            </div>
            <div>
              Duration
              <Num
                label="Duration"
                value={c.length}
                min={0.125}
                max={show.lengthBeats - c.start}
                unit="beats"
                step={0.25}
                onValue={(v) =>
                  update((c) => {
                    c.length = v;
                  })
                }
              />
            </div>
          </div>
        </section>
        {params.length > 0 && (
          <section className="params">
            <div className="between">
              <h4>Effect controls</h4>
              <Btn
                title="Reset to defaults"
                onClick={() =>
                  update((c) => {
                    c.params = paramsFor(c.effect);
                  })
                }
              >
                <RotateCcw size={14} />
              </Btn>
            </div>
            {params.includes('color') && (
              <Color
                label={params.includes('color2') ? 'Primary' : 'Color'}
                value={color}
                change={(v) => param('color', v)}
              />
            )}
            {params.includes('color2') && (
              <Color
                label="Secondary"
                value={String(c.params.color2 ?? '#000000')}
                change={(v) => param('color2', v)}
              />
            )}
            {params.includes('speed') && (
              <ParamSlider label="Speed" p="speed" max={5} value={Number(c.params.speed ?? 1)} />
            )}
            {params.includes('width') && (
              <ParamSlider label="Width" p="width" max={1} value={Number(c.params.width ?? 0.25)} />
            )}
            {params.includes('reverse') && (
              <div className="between">
                Reverse
                <button
                  role="switch"
                  aria-label="Reverse"
                  aria-checked={!!c.params.reverse}
                  className="switch"
                  onClick={() => param('reverse', !c.params.reverse)}
                >
                  <span />
                </button>
              </div>
            )}
            {params.includes('direction') && (
              <label>
                Direction
                <select value={String(c.params.direction)} onChange={(e) => param('direction', e.target.value)}>
                  <option value="lr">Left to right</option>
                  <option value="rl">Right to left</option>
                  <option value="fb">Front to back</option>
                  <option value="co">Center out</option>
                </select>
              </label>
            )}
          </section>
        )}
      </fieldset>
      <section>
        <button className="soft wide" onClick={() => space({ tab: 'Effects' })}>
          <Sparkles />
          Browse effects
          <ArrowRight />
        </button>
      </section>
    </>
  );
}
function TrackEditor({ track: t }: { track: Track }) {
  const s = useEditor((s) => s.show),
    idx = s.tracks.indexOf(t);
  const change = (fn: (t: Track) => void) => edit('Edit track', (d) => fn(d.tracks[idx]!));
  function move(by: number) {
    edit('Reorder tracks', (d) => {
      d.tracks.splice(idx + by, 0, ...d.tracks.splice(idx, 1));
    });
  }
  return (
    <>
      <section>
        <h4>Track</h4>
        <label>
          Name
          <input
            value={t.name}
            onChange={(e) =>
              change((t) => {
                t.name = e.target.value;
              })
            }
          />
        </label>
        <label>
          Target group
          <select
            value={t.groupId}
            onChange={(e) =>
              change((t) => {
                t.groupId = e.target.value;
              })
            }
          >
            {s.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · {g.performerIds.length}
              </option>
            ))}
          </select>
        </label>
        <button className="soft" onClick={() => openRoster('groups')}>
          <Users />
          Edit groups
        </button>
      </section>
      <section>
        <div className="between">
          <h4>Priority {idx + 1}</h4>
          <div className="inline">
            <Btn title="Raise priority" disabled={!idx} onClick={() => move(-1)}>
              <ArrowUp />
            </Btn>
            <Btn title="Lower priority" disabled={idx === s.tracks.length - 1} onClick={() => move(1)}>
              <ArrowDown />
            </Btn>
          </div>
        </div>
        <p>Higher tracks take priority when two clips light the same prop.</p>
        <button className="soft wide" onClick={() => space({ tab: 'Effects' })}>
          <Plus />
          Add an effect
        </button>
        <button
          className="soft wide"
          onClick={() =>
            change((t) => {
              t.lock = !t.lock;
            })
          }
        >
          <Lock />
          {t.lock ? 'Unlock' : 'Lock'} track
        </button>
        <button
          className="soft wide danger"
          disabled={t.lock}
          onClick={() =>
            edit('Remove track', (d) => {
              d.tracks.splice(idx, 1);
              d.clips = d.clips.filter((c) => c.trackId !== t.id);
            })
          }
        >
          <Trash2 />
          Remove track and clips
        </button>
      </section>
    </>
  );
}
function PhraseTool() {
  const [pattern, choose] = useState<Phrase>('Cascade'),
    [palette, pick] = useState<Palette>('Aurora'),
    [length, duration] = useState(16);
  return (
    <section>
      <h4>Score a phrase</h4>
      <div className="two">
        <select value={pattern} aria-label="Phrase" onChange={(e) => choose(e.target.value as Phrase)}>
          {phrases.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select value={length} aria-label="Phrase duration" onChange={(e) => duration(+e.target.value)}>
          {[4, 8, 16, 32].map((b) => (
            <option key={b} value={b}>
              {b} beats
            </option>
          ))}
        </select>
      </div>
      <Menu
        title="Choose palette"
        label={
          <>
            <PaletteIcon />
            {palette}
            <PaletteDots name={palette} />
          </>
        }
      >
        {(Object.keys(palettes) as Palette[]).map((k) => (
          <button key={k} onClick={() => pick(k)}>
            {k}
            <PaletteDots name={k} />
          </button>
        ))}
      </Menu>
      <p>Replaces up to {length} beats from the playhead on all unlocked tracks. Undo in one step.</p>
      <button
        className="soft wide accent"
        onClick={() => {
          const b = snapBeat(beat());
          let ids: string[] = [];
          edit('Compose ' + pattern, (d) => {
            ids = compose(d, b, length, pattern, palette);
          });
          if (!ids.length) return toast('Choose an earlier beat or unlock a track');
          seek(b);
          toast('Scored ' + ids.length + ' clips');
        }}
      >
        <WandSparkles />
        Apply phrase
      </button>
    </section>
  );
}
function PaletteDots({ name }: { name: Palette }) {
  return (
    <span className="inline">
      {palettes[name].map((c) => (
        <em key={c} style={{ background: c }} />
      ))}
    </span>
  );
}
function Library() {
  const [query, search] = useState('');
  const [generate, toggle] = useState(false);
  const s = useEditor((s) => s.show);
  const t = s.tracks.find((t) => t.id === targetTrackId());
  return (
    <>
      <div className="libraryMode">
        <button className={!generate ? 'active' : ''} onClick={() => toggle(false)}>
          <Layers size={14} />
          Library
        </button>
        <button className={generate ? 'active' : ''} onClick={() => toggle(true)}>
          <WandSparkles size={14} />
          Phrases
        </button>
      </div>
      {generate ? (
        <PhraseTool />
      ) : (
        <section>
          <div className="search">
            <Search />
            <input
              placeholder="Search effects"
              aria-label="Find an effect"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <p>
            Drag to the timeline or click to add to <b>{t?.name ?? 'a track'}</b> at the playhead.
          </p>
          {CATEGORIES.map((cat) => {
            const defs = Object.values(EFFECTS).filter(
              (d) => d.category === cat.id && d.name.toLowerCase().includes(query.toLowerCase()),
            );
            return defs.length ? (
              <div key={cat.id}>
                <h4>{cat.label}</h4>
                <div className="tiles">
                  {defs.map((d) => (
                    <button
                      key={d.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('application/x-picolume-effect', d.id)}
                      title={d.description}
                      onClick={() => {
                        addClip(d.id, t?.id ?? null, snapBeat(beat()));
                        space({ tab: 'Inspector' });
                      }}
                    >
                      <Art
                        mini
                        clip={{ id: '', trackId: '', start: 0, length: 8, effect: d.id, params: d.defaults }}
                      />
                      <span>
                        <Glyph id={d.id} />
                        {d.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null;
          })}
        </section>
      )}
    </>
  );
}
export const Inspector = memo(function Inspector() {
  const tab = useSpace((s) => s.tab);
  const { clipIds, trackId } = useEditor((s) => s.selection);
  const s = useEditor((s) => s.show),
    c = s.clips.find((c) => c.id === clipIds[0]),
    t = s.tracks.find((t) => t.id === (c?.trackId ?? trackId));
  return (
    <aside className="panel">
      <div className="tabs">
        <button className={tab === 'Inspector' ? 'on' : ''} onClick={() => space({ tab: 'Inspector' })}>
          <SlidersHorizontal />
          Inspector
        </button>
        <button className={tab === 'Effects' ? 'on' : ''} onClick={() => space({ tab: 'Effects' })}>
          <Sparkles />
          Effects
        </button>
      </div>
      <div className="scroll" key={tab + (c?.id ?? trackId ?? '')}>
        {tab === 'Effects' ? (
          <Library />
        ) : clipIds.length > 1 ? (
          <section>
            <h4>{clipIds.length} clips selected</h4>
            <Color
              label="Recolor selection"
              value={String(c?.params.color ?? '#ffffff')}
              change={(v) =>
                edit('Recolor clips', (d) => {
                  for (const a of d.clips)
                    if (clipIds.includes(a.id) && !d.tracks.find((t) => t.id === a.trackId)?.lock)
                      a.params.color = v;
                })
              }
            />
            <button className="wide soft" onClick={duplicateSelection}>
              <Copy />
              Duplicate
            </button>
            <button className="wide soft" onClick={deleteSelection}>
              <Trash2 />
              Delete unlocked
            </button>
          </section>
        ) : t && c ? (
          <ClipEditor clip={c} track={t} />
        ) : t ? (
          <TrackEditor track={t} />
        ) : (
          <>
            <section>
              <h4>Show</h4>
              <h2>{s.name}</h2>
              <p>
                {s.performers.length} performers · {s.tracks.length} tracks · {s.lengthBeats} beats
              </p>
              <button className="soft wide" onClick={() => dialog('project')}>
                <Settings2 />
                Show settings
              </button>
              <button className="soft wide" onClick={() => dialog('music')}>
                <Music2 />
                Soundtrack
              </button>
              <button className="soft wide" onClick={() => openRoster()}>
                <Users />
                Roster & hardware
              </button>
              <button className="soft wide" onClick={() => space({ tab: 'Effects' })}>
                <Layers />
                Add an effect
              </button>
            </section>
            <PhraseTool />
          </>
        )}
      </div>
    </aside>
  );
});

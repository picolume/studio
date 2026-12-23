import { useEffect, useRef, useState, memo } from 'react';
import {
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Copy,
  AlignHorizontalDistributeCenter,
  GitCompare,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Users,
  Settings2,
  Plus,
  Music2,
  Search,
  RotateCcw,
  Layers,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useEditor, edit, beginGesture } from '../state/store';
import { get, select, useSpace, space, seek, dialog } from './session';
import { Btn, Num, tint } from './kit';
import { Color } from './Color';
import { Art } from './Art';
import { EffectEditor } from './EffectEditor';
import { EffectDetails, EffectLibrary } from './EffectLibrary';
import { StepControls } from './StepControls';
import { SaveLayered, SavedControls } from './SavedLooks';
import { clipPlace, putLook } from '../core/library';
import { passagesOf } from '../core/review';
import { BlendControls, LayerControls } from './Layers';
import { LightInspector } from './LightInspector';
import { forPart, withPart, stripLength } from '../core/segments';
import { Keyframes } from './Keyframes';
import type { Clip, Track, Show, ParamValue, StripSegment } from '../core/model';
import { duplicateSelection, deleteSelection } from '../state/commands';
import { CUSTOM, effectName, lightColor, startCustom } from '../core/customEffect';
import { EFFECTS, paramsFor } from '../core/effects';
import { targetProfile } from '../core/sequenceStart';
import { EffectDesigner } from './EffectDesigner';
import { Glyph } from './Timeline';
import { openRoster } from './RosterEditor';
import { buildFrameContext, litPerformers, propScene } from '../core/render';
import { tempoMapOf } from '../core/tempo';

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
/** Explains any light on a prop this track lights, at the playhead. */
function OneLight({ track }: { track: Track }) {
  const [open, toggle] = useState(false);
  const [light, inspect] = useState<number | null>(0);
  const [person, choose] = useState('');
  const show = useEditor((s) => s.show);
  const ms = useEditor((s) => (open ? s.playheadMs : 0));
  const view = useSpace((s) => s.layerView);
  const people = litPerformers(show, track.groupId);
  const performer = people.find((p) => p.id === person) ?? people[0];
  const scene =
    open && performer
      ? propScene(buildFrameContext(show, tempoMapOf(show.tempo), ms, view), show.performers.indexOf(performer))
      : null;
  return (
    <section>
      <button className="soft wide" aria-expanded={open} disabled={!performer} onClick={() => toggle(!open)}>
        <Search />
        {open ? 'Close light details' : 'Explain a light'}
      </button>
      {scene && (
        <div className="oneLight">
          <label>
            Prop
            <select aria-label="Prop to explain" value={performer!.id} onChange={(e) => choose(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <LightInspector
            scene={scene}
            cap={show.profiles.find((p) => p.id === performer!.profileId)!.brightnessCap}
            light={light}
            inspect={inspect}
            clipName={(id) => {
              const clip = show.clips.find((c) => c.id === id)!;
              return (
                (clip.segments ? clip.segments.length + ' parts' : effectName(clip)) +
                ' at beat ' +
                +clip.start.toFixed(3)
              );
            }}
          />
          <small>At the playhead, after every track, layer and blend.</small>
        </div>
      )}
    </section>
  );
}
const recolor = <T extends Pick<StripSegment, 'custom' | 'keys' | 'params'>>(look: T, color: string): T =>
  look.custom
    ? look
    : {
        ...look,
        ...(look.keys && { keys: look.keys.map((k) => ({ ...k, color })) }),
        params: { ...look.params, color },
      };
function ClipEditor({ clip: c, track: t }: { clip: Clip; track: Track }) {
  const layerView = useSpace((s) => s.layerView);
  // Leaving the clip must not leave anything hidden on the field.
  useEffect(() => () => space({ layerView: null }), [c.id]);
  const show = useEditor((s) => s.show);
  const [selectedPart, focus] = useState(0);
  const part = c.segments?.[selectedPart] ? selectedPart : 0;
  const def = EFFECTS[c.effect];
  const update = (fn: (c: Clip) => void) => edit('Edit clip', (d) => fn(d.clips.find((a) => a.id === c.id)!));
  const param = (k: string, v: ParamValue) =>
    update((c) => {
      c.params[k] = v;
    });
  const params = def?.params ?? [];
  const color = lightColor(c);
  const profile = targetProfile(show, c.trackId);
  const total = c.segments ? stripLength(c.segments) : (profile?.ledCount ?? 164);
  const drawn = !!profile?.design && profile.ledCount === total;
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
        {c.segments ? (
          <label>
            Strip part
            <select aria-label="Strip part" value={part} onChange={(e) => focus(+e.target.value)}>
              {c.segments.map((p, i) => (
                <option key={i} value={i}>
                  {p.name} · {p.leds} LEDs
                </option>
              ))}
            </select>
          </label>
        ) : (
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
                  delete c.keys;
                  delete c.custom;
                  delete c.saved;
                  if (c.effect === CUSTOM) {
                    c.params = {};
                    c.custom = startCustom('Traveling light', color);
                  } else c.params = paramsFor(c.effect, { color });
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
        )}
        <Art clip={c} />
        <button
          className="soft wide"
          disabled={!litPerformers(show, t.groupId).length}
          title="Try other looks for this passage without changing the show"
          onClick={() => space({ compare: { clipId: c.id, part: c.segments?.[part]!.name ?? null } })}
        >
          <GitCompare />
          Compare looks{c.segments ? ' for ' + c.segments[part]!.name : ''}
        </button>
        {c.segments && (
          <button
            className="soft wide"
            disabled={t.lock || !litPerformers(show, t.groupId).length}
            title="Change when each part starts, settles or moves on without touching the others"
            onClick={() => space({ partTiming: { clipId: c.id, part: c.segments![part]!.name } })}
          >
            <AlignHorizontalDistributeCenter />
            Part timing
          </button>
        )}
        {!!c.segments?.[part]!.later && (
          <small>
            {c.segments[part]!.name} moves on to{' '}
            {c.segments[part]!.later!.length === 1 ? 'another look' : 'other looks'} in this clip. The controls
            below change only the look it starts with.
          </small>
        )}
        {t.lock && (
          <button className="soft" onClick={() => select([], t.id)}>
            <Lock />
            Track locked
          </button>
        )}
      </section>
      <fieldset disabled={t.lock}>
        {c.segments && (
          <section className="partInspector">
            <StepControls
              key={c.id + ':' + part}
              step={forPart(c, part)}
              leds={c.segments[part]!.leds}
              drawn={drawn}
              hideDuration
              place={clipPlace(c.id, part)}
              update={(next) =>
                update((clip) => {
                  clip.segments = withPart(c, part, next).segments;
                })
              }
            />
          </section>
        )}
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
        {!c.segments && (
          <section>
            <SavedControls
              key={c.id}
              look={c}
              leds={total}
              place={clipPlace(c.id)}
              change={(next) => update((clip) => putLook(clip, next))}
            />
          </section>
        )}
        <section className="clipBlend">
          <BlendControls
            step={c}
            change={(blend) =>
              update((clip) => {
                if (blend) clip.blend = blend;
                else delete clip.blend;
              })
            }
          />
        </section>
        {c.custom && (
          <section>
            <EffectDesigner
              key={c.id}
              effect={c.custom}
              leds={total}
              drawn={drawn}
              change={(custom) =>
                update((clip) => {
                  clip.custom = custom;
                })
              }
            />
          </section>
        )}
        {def?.kind === 'native' && (
          <section>
            <Keyframes
              key={c.id}
              step={c}
              change={(keys) =>
                update((clip) => {
                  clip.keys = keys;
                })
              }
            />
          </section>
        )}
        {params.length > 0 && (
          <section className="params">
            <div className="between">
              <h4>Effect controls</h4>
              <Btn
                title="Reset to defaults"
                onClick={() =>
                  update((c) => {
                    c.params = paramsFor(c.effect);
                    delete c.keys;
                  })
                }
              >
                <RotateCcw size={14} />
              </Btn>
            </div>
            {!c.keys && params.includes('color') && (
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
            {!c.keys && params.includes('speed') && (
              <ParamSlider label="Speed" p="speed" max={5} value={Number(c.params.speed ?? 1)} />
            )}
            {!c.keys && params.includes('width') && (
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
            {(c.effect === 'fieldWipe' || c.effect === 'prism') && (
              <button
                className="soft wide"
                onClick={() => {
                  const here = passagesOf(show).find((p) => c.start >= p.start && c.start < p.end);
                  space({ dialog: 'review', reviewAt: here?.key });
                }}
              >
                See who it reaches
              </button>
            )}
          </section>
        )}
        <section>
          <LayerControls
            key={c.id}
            step={c}
            leds={total}
            parts={c.segments ?? (profile?.ledCount === total ? (profile.design?.parts ?? []) : [])}
            drawn={drawn}
            clipId={c.id}
            placed
            view={layerView ?? null}
            look={(layerView) => space({ layerView })}
            change={(layers) =>
              update((clip) => {
                if (layers) clip.layers = layers;
                else delete clip.layers;
              })
            }
          />
          <SaveLayered key={c.id + ':save'} clip={c} leds={total} />
        </section>
      </fieldset>
      <OneLight track={t} />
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
          <EffectLibrary />
        ) : clipIds.length > 1 ? (
          <section>
            <h4>{clipIds.length} clips selected</h4>
            <Color
              label="Recolor selection"
              value={c ? lightColor(c, '#ffffff') : '#ffffff'}
              change={(v) =>
                edit('Recolor clips', (d) => {
                  for (const a of d.clips)
                    if (clipIds.includes(a.id) && !d.tracks.find((t) => t.id === a.trackId)?.lock) {
                      if (a.segments)
                        // One color would erase a designed palette.
                        a.segments = a.segments.map((p) =>
                          p.custom && !p.later
                            ? p
                            : {
                                ...recolor(p, v),
                                ...(p.later && { later: p.later.map((next) => recolor(next, v)) }),
                              },
                        );
                      else if (!a.custom) {
                        a.params.color = v;
                        a.keys = a.keys?.map((k) => ({ ...k, color: v }));
                      }
                    }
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
        )}
      </div>
      <EffectDetails />
      <EffectEditor />
    </aside>
  );
});

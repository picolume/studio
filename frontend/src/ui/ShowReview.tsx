import { useMemo, useState } from 'react';
import { Headphones, Plus } from 'lucide-react';
import { positionAt } from '../core/drill';
import { newId } from '../core/ids';
import type { Clip, Id, Phrase, Show } from '../core/model';
import { addPhrase, exactTime } from '../core/music';
import {
  clipLooks,
  describePeople,
  openPoints,
  reviewShow,
  type FieldReach,
  type PassageReview,
  type ShowReview as Review,
} from '../core/review';
import { useAudio } from '../state/audio';
import * as cmd from '../state/commands';
import { compiled, edit, toast, useEditor } from '../state/store';
import { dialog, select, space, useSpace } from './session';
import './review.css';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const span = (t: { startMs: number; endMs: number }) => exactTime(t.startMs) + ' to ' + exactTime(t.endMs);

/** Keeps what somebody typed as one undo step. */
function Note({
  label,
  hint,
  value,
  onValue,
}: {
  label: string;
  hint: string;
  value: string;
  onValue: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <textarea
        key={value}
        aria-label={label}
        placeholder={hint}
        defaultValue={value}
        maxLength={500}
        rows={2}
        onBlur={(e) => {
          const text = e.target.value.trim();
          if (text !== value) onValue(text);
        }}
      />
    </label>
  );
}

function endingText({ musicMs, lightsMs, showMs }: Review['ending']) {
  const after = musicMs === null ? null : lightsMs - musicMs;
  const music =
    after === null
      ? 'Studio does not know when the music ends. Attach the recording in Soundtrack.'
      : `The music ends at ${exactTime(musicMs!)}. ` +
        (after > 0.5
          ? `The lights carry on for ${exactTime(after)} after it.`
          : after < -0.5
            ? `Its last ${exactTime(-after)} is dark.`
            : 'The lights end with it.');
  const rest = showMs - lightsMs;
  return `The last light goes out at ${exactTime(lightsMs)}${rest > 0.5 ? `, ${exactTime(rest)} before the show ends` : ''}. ${music}`;
}

function tags(r: PassageReview) {
  const open = openPoints(r);
  return [
    open.blocked && 'Not on receivers',
    open.unlit && 'Unlit',
    open.hidden && 'Hidden clip',
    open.field && 'Field effect',
    open.formation && 'Formation',
    open.differs && 'Difference',
  ].filter((t) => t !== false);
}

function ClipLink({ clip }: { clip: Clip }) {
  return (
    <button
      className="textLink"
      title="Show this clip on the timeline"
      onClick={() => {
        cmd.setPlaying(false);
        cmd.seekBeat(clip.start);
        select([clip.id], clip.trackId);
        space({ dialog: null, mode: 'Sequence' });
      }}
    >
      {clipLooks(clip)}
    </button>
  );
}

function Field({ show, reach }: { show: Show; reach: FieldReach }) {
  const order = new Map(reach.arrivals.flatMap((a, i) => a.performers.map((id) => [id, i] as const)));
  const covered = new Set(reach.hidden.map((h) => h.performer));
  const last = Math.max(1, reach.arrivals.length - 1);
  return (
    <svg
      className="reachField"
      viewBox="-2 -2 104 57.3"
      role="img"
      aria-label="Order the effect reaches each prop"
    >
      <rect width="100" height="53.3" />
      {show.performers.map((p) => {
        const at = positionAt(show, p.id, reach.clip.start);
        const i = order.get(p.id);
        const label =
          p.label +
          (i === undefined
            ? ' · not reached'
            : ' · ' + exactTime(reach.arrivals[i]!.ms) + (covered.has(p.id) ? ' · covered by another clip' : ''));
        return (
          <circle
            key={p.id}
            cx={at.x}
            cy={53.3 - at.y}
            r="1.3"
            className={i === undefined ? 'missed' : covered.has(p.id) ? 'covered' : ''}
            style={i === undefined ? undefined : { ['--k' as string]: 100 - (75 * i) / last + '%' }}
          >
            <title>{label}</title>
          </circle>
        );
      })}
    </svg>
  );
}
function Reach({ show, reach }: { show: Show; reach: FieldReach }) {
  const wipe = reach.clip.effect === 'fieldWipe';
  const who = (ids: readonly Id[]) => describePeople(show, ids);
  const byClip = new Map<Clip, Id[]>();
  for (const { performer, by } of reach.hidden) byClip.set(by, [...(byClip.get(by) ?? []), performer]);
  return (
    <div className="reach">
      <Field show={show} reach={reach} />
      <div>
        <b>
          <ClipLink clip={reach.clip} /> · {span(reach)}
        </b>
        <ol>
          {reach.arrivals.map((a, i) => (
            <li key={a.band}>
              {wipe ? <time>{exactTime(a.ms)}</time> : <span>Color {i + 1}</span>} {who(a.performers)}
            </li>
          ))}
        </ol>
        {[...byClip].map(([by, ids]) => (
          <p className="warning" key={by.id}>
            {who(ids)} {ids.length === 1 ? 'shows' : 'show'} <ClipLink clip={by} /> instead{' '}
            {wipe ? 'when it arrives' : 'when it starts'}.
          </p>
        ))}
        {reach.moving.length > 0 && (
          <p className="warning">
            {who(reach.moving)} {reach.moving.length === 1 ? 'moves' : 'move'} to another part of the field{' '}
            {wipe ? 'before it arrives' : 'while it plays'}. Studio times it from where they stand when the clip
            starts.
          </p>
        )}
        {reach.unplaced.length > 0 && (
          <p className="warning">
            No formation places {who(reach.unplaced)}, so the effect uses a spot in a default line.
          </p>
        )}
        {reach.noProp.length > 0 && <p className="warning">No prop for {who(reach.noProp)}.</p>}
      </div>
    </div>
  );
}

function Detail({ show, r }: { show: Show; r: PassageReview }) {
  const recording = useAudio((s) => s.recording);
  const { passage } = r;
  const who = (ids: readonly Id[]) => describePeople(show, ids);
  const change = (label: string, recipe: (p: Phrase) => void) =>
    edit(label, (d) => recipe(d.music!.phrases.find((p) => p.id === passage.phrase)!));
  function name() {
    try {
      const id = newId('phrase');
      edit('Add phrase', (d) =>
        addPhrase(d, recording, {
          id,
          label: passage.label === 'Not in a phrase' ? 'New phrase' : passage.label.slice(0, 60),
          start: passage.start,
          end: passage.end,
        }),
      );
      space({ reviewAt: id });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  return (
    <div className="reviewDetail" key={passage.key}>
      <div className="between">
        <div>
          <h3>{passage.label}</h3>
          <span>
            {span(r)} · {count(+(passage.end - passage.start).toFixed(2), 'count')}
            {passage.role ? ' · ' + passage.role : ''}
          </span>
        </div>
        <button
          className="soft"
          onClick={() => {
            const end = Math.min(passage.end, show.lengthBeats);
            useEditor.setState({ loop: { on: true, startBeat: passage.start, endBeat: end } });
            cmd.setPlaying(false);
            cmd.seekBeat(passage.start);
            cmd.setPlaying(true);
          }}
        >
          <Headphones />
          Loop this passage
        </button>
      </div>
      {passage.phrase ? (
        <section>
          <Note
            label="What to look for"
            hint="What somebody watching should see"
            value={passage.brief ?? ''}
            onValue={(v) =>
              change('Describe ' + passage.label, (p) => {
                if (v) p.brief = v;
                else delete p.brief;
              })
            }
          />
          <Note
            label="Different from the design"
            hint="Leave empty when it matches"
            value={passage.differs ?? ''}
            onValue={(v) =>
              change('Note a difference in ' + passage.label, (p) => {
                // Somebody agreed to the old wording, not to this one.
                delete p.agreed;
                if (v) p.differs = v;
                else delete p.differs;
              })
            }
          />
          {passage.differs && (
            <label className="inline agreed">
              <input
                type="checkbox"
                checked={!!passage.agreed}
                onChange={(e) =>
                  change(e.target.checked ? 'Agree to a difference' : 'Reopen a difference', (p) => {
                    if (e.target.checked) p.agreed = true;
                    else delete p.agreed;
                  })
                }
              />
              The director agrees to this difference
            </label>
          )}
        </section>
      ) : (
        <section>
          <p>Name this stretch to describe what it should look like. It then has its own row on the run sheet.</p>
          <button className="soft" onClick={name}>
            <Plus />
            Make it a phrase
          </button>
        </section>
      )}
      <section>
        <h4>Who shows what</h4>
        <table>
          <tbody>
            {r.shows.map(({ seat, stretches }) => (
              <tr key={seat.key}>
                <th scope="row">
                  {seat.name}
                  <small>{count(seat.performers.length, 'prop')}</small>
                </th>
                <td>
                  {stretches.map((s) => (
                    <div key={s.startMs}>
                      {stretches.length > 1 && <time>{exactTime(s.startMs)}</time>}{' '}
                      {s.clip ? <ClipLink clip={s.clip} /> : <span className="warning">Nothing</span>}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {r.unlit.map((u) => (
          <p className="warning" key={u.seat.key + u.startMs}>
            No clip lights {u.seat.name} from {span(u)}. Add a black Solid if the darkness is meant.
          </p>
        ))}
        {r.hidden.map((h) => (
          <p className="warning" key={h.seat.key + h.clip.id + h.by.id + h.startMs}>
            <ClipLink clip={h.by} /> covers <ClipLink clip={h.clip} /> on {h.seat.name} from {span(h)}.
          </p>
        ))}
        {r.blocked.length > 0 && (
          <p className="error">
            Receivers cannot play {count(r.blocked.length, 'clip')} here.{' '}
            <button className="textLink" onClick={() => dialog('export')}>
              See why
            </button>
          </p>
        )}
      </section>
      {r.reaches.length > 0 && (
        <section>
          <h4>Across the field</h4>
          {r.reaches.map((reach) => (
            <Reach key={reach.clip.id} show={show} reach={reach} />
          ))}
        </section>
      )}
      {r.formations.length > 0 && (
        <section>
          <h4>Formations arriving</h4>
          {r.formations.map(({ set, ms, longest, missing, close }) => (
            <div key={set.id}>
              <b>{set.label || 'Untitled'}</b> · {exactTime(ms)}
              {longest &&
                ` · longest move ${longest.yards.toFixed(1)} yards by ${who([longest.performer])}` +
                  (longest.counts > 0
                    ? ` in ${count(+longest.counts.toFixed(2), 'count')}, ${longest.seconds.toFixed(1)} s`
                    : ', with no time to move')}
              {missing.length > 0 && <p className="warning">No position for {who(missing)}.</p>}
              {close.slice(0, 5).map((c) => (
                <p className="warning" key={c.performers.join()}>
                  {who(c.performers)} stand {c.yards.toFixed(1)} yards apart.
                </p>
              ))}
              {close.length > 5 && <p className="warning">{close.length - 5} more pairs are this close.</p>}
            </div>
          ))}
        </section>
      )}
      {(r.cues.length > 0 || r.moments.length > 0) && (
        <section>
          <h4>Moments</h4>
          <ul>
            {r.cues.map((c) => (
              <li key={c.slot}>
                <time>{exactTime(c.ms)}</time> Remote {c.slot} · {c.label}
              </li>
            ))}
            {r.moments.map((m, i) => (
              <li key={i}>
                <time>{exactTime(m.ms)}</time> {m.label}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ShowReview() {
  const show = useEditor((s) => s.committedShow);
  const review = useMemo(() => reviewShow(show, compiled(show)), [show]);
  const wanted = useSpace((s) => s.reviewAt);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const all = review.passages.map((r) => ({ r, tags: tags(r) }));
  const listed = onlyOpen ? all.filter((p) => p.tags.length) : all;
  const at = listed.find((p) => p.r.passage.key === wanted) ?? listed[0];
  const phrases = all.filter((p) => p.r.passage.phrase);
  const differ = phrases.filter((p) => p.r.passage.differs);
  const agreed = differ.filter((p) => p.r.passage.agreed).length;
  return (
    <>
      <div className="reviewTop">
        <p>
          {review.counted
            ? `${count(phrases.length, 'phrase')}. ${differ.length ? `${differ.length} differ from the design, ${agreed} agreed.` : 'None is marked as different from the design.'} `
            : 'This show has no phrases yet, so it is divided at its rehearsal marks. '}
          {endingText(review.ending)}
        </p>
        {review.noProp.length > 0 && (
          <p className="warning">No prop for {describePeople(show, review.noProp)}. Nothing can light them.</p>
        )}
        {review.noTrack.length > 0 && (
          <p className="warning">No track lights {describePeople(show, review.noTrack)}.</p>
        )}
      </div>
      <div className="showReview">
        <div className="passageList">
          <label className="inline">
            <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
            Only passages to look at ({all.filter((p) => p.tags.length).length})
          </label>
          {!listed.length && <p>Nothing left to look at.</p>}
          <ul>
            {listed.map(({ r, tags }) => (
              <li key={r.passage.key}>
                <button
                  className={r === at?.r ? 'active' : ''}
                  aria-pressed={r === at?.r}
                  onClick={() => space({ reviewAt: r.passage.key })}
                >
                  <time>{exactTime(r.startMs)}</time>
                  <span className={r.passage.phrase ? '' : 'loose'}>{r.passage.label}</span>
                  <small>{tags.join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {at && <Detail key={at.r.passage.key} show={show} r={at.r} />}
      </div>
    </>
  );
}

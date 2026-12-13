import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import {
  defaultLayout,
  partTemplates,
  startingSteps,
  targetProfile,
  type PartCount,
  type StartLayout,
} from '../core/sequenceStart';
import type { SequenceStep } from '../core/model';
import { partColors } from '../core/props';
import { useEditor } from '../state/store';
import { targetTrackId } from '../state/commands';
import { Btn } from './kit';

export function TargetTrack({ value, change }: { value: string; change: (id: string) => void }) {
  const tracks = useEditor((s) => s.show.tracks);
  return (
    <div>
      Target track
      <select aria-label="Sequence target track" value={value} onChange={(e) => change(e.target.value)}>
        {!tracks.length && <option value="">No tracks</option>}
        {tracks.map((t) => (
          <option key={t.id} value={t.id} disabled={t.lock}>
            {t.name}
            {t.lock ? ' (locked)' : ''}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SequenceStart({
  create,
  close,
}: {
  create: (steps: SequenceStep[], trackId: string) => void;
  close: () => void;
}) {
  const show = useEditor((s) => s.show);
  const [trackId, target] = useState(() => targetTrackId() ?? '');
  const profile = targetProfile(show, trackId);
  const leds = profile?.ledCount ?? 164;
  const [layout, choose] = useState(() => defaultLayout(profile));
  const [count, split] = useState<PartCount>(2);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const parts = profile?.design?.parts;
  const steps = startingSteps(profile, layout, count);
  const preview = steps[0]!.segments;

  const options: { id: StartLayout; title: string; detail: string; disabled?: boolean }[] = [
    {
      id: 'strip',
      title: 'Entire strip',
      detail: 'One effect across all ' + leds + ' LEDs. You can split it later.',
    },
    {
      id: 'profile',
      title: 'Use prop profile',
      disabled: !parts,
      detail: parts
        ? profile!.name +
          ' · ' +
          parts
            .slice(0, 3)
            .map((p) => p.name)
            .join(' / ') +
          (parts.length > 3 ? ' +' + (parts.length - 3) : '')
        : 'Save a layout in Prop designer to use it here.',
    },
    {
      id: 'template',
      title: 'Start from a template',
      detail: leds < 2 ? 'Templates need at least two LEDs.' : 'Try a pattern with equally sized parts.',
      disabled: leds < 2,
    },
  ];
  return (
    <dialog
      ref={ref}
      className="sequenceStart"
      aria-label="New sequence"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title between">
        <h2>New sequence</h2>
        <Btn title="Close new sequence" onClick={close}>
          <X />
        </Btn>
      </div>
      <div className="dialogBody">
        <TargetTrack
          value={trackId}
          change={(id) => {
            target(id);
            choose(defaultLayout(targetProfile(show, id)));
            split(2);
          }}
        />
        <h4>Starting layout</h4>
        {options.map((o) => (
          <label className="startOption" key={o.id}>
            <input
              type="radio"
              name="layout"
              value={o.id}
              aria-label={o.title}
              checked={layout === o.id}
              disabled={o.disabled}
              onChange={() => choose(o.id)}
            />
            <span>
              <b>{o.title}</b>
              <small>{o.detail}</small>
            </span>
          </label>
        ))}
        {layout === 'template' && (
          <select
            aria-label="Sequence template"
            value={count}
            onChange={(e) => split(+e.target.value as PartCount)}
          >
            {partTemplates.map((t) => (
              <option value={t.count} key={t.count} disabled={leds < t.count}>
                {t.count} parts · {t.label}
              </option>
            ))}
          </select>
        )}
        <div className="startPreview" aria-hidden="true">
          {preview ? (
            preview.map((p, i) => (
              <span key={i} style={{ flex: p.leds, background: partColors[i % partColors.length] }} />
            ))
          ) : (
            <span style={{ flex: 1, background: partColors[0] }} />
          )}
        </div>
        <div aria-live="polite">
          {leds} LEDs · {preview ? preview.length + ' parts' : 'Entire strip'}
        </div>
      </div>
      <div className="seqFooter between">
        <button className="soft" onClick={close}>
          Cancel
        </button>
        <button className="primary" onClick={() => create(steps, trackId)}>
          Continue <ArrowRight />
        </button>
      </div>
    </dialog>
  );
}

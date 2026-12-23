import { useRef, type ReactNode } from 'react';
import { readReference, referenceTypes, setReference, useReferences, type Reference } from './planReference';

/** The picture behind a drawing. y grows down here and up in the picture's own position. */
export function ReferenceImage({ reference: r }: { reference: Reference | undefined }) {
  if (!r?.visible) return null;
  return (
    <image
      href={r.url}
      width={r.width}
      height={r.height}
      opacity={r.opacity}
      pointerEvents="none"
      transform={`translate(${r.x} ${-r.y}) rotate(${r.rotation}) scale(${r.mmPerPixel}) translate(${-r.width / 2} ${-r.height / 2})`}
    />
  );
}

/** Adds, shows and removes a picture to trace. Children add tools that need a real scale. */
export function ReferencePanel({
  id,
  view,
  hidden,
  loaded,
  failed,
  remove,
  tools,
  children,
}: {
  id: string;
  /** Where a new picture goes. y grows up. */
  view: () => { x: number; y: number; w: number; h: number };
  hidden?: boolean;
  loaded: () => void;
  failed: (error: unknown) => void;
  remove?: () => void;
  tools?: ReactNode;
  children?: ReactNode;
}) {
  const reference = useReferences((s) => s[id]);
  const files = useRef<HTMLInputElement>(null);
  async function load(file: File | undefined) {
    if (!file) return;
    try {
      setReference(id, await readReference(file, view()));
      loaded();
    } catch (e) {
      failed(e);
    }
  }
  return (
    <div className="planReference" hidden={hidden}>
      <h4>Reference picture</h4>
      <input
        ref={files}
        hidden
        type="file"
        aria-label="Reference picture file"
        accept={referenceTypes}
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {reference ? (
        <>
          <div className="inline">
            <label>
              <input
                type="checkbox"
                checked={reference.visible}
                onChange={(e) => setReference(id, { ...reference, visible: e.target.checked })}
              />{' '}
              Show
            </label>
            <input
              type="range"
              aria-label="Picture opacity"
              min={0.1}
              max={1}
              step={0.05}
              value={reference.opacity}
              onChange={(e) => setReference(id, { ...reference, opacity: +e.target.value })}
            />
            <button
              className="soft"
              onClick={() => setReference(id, { ...reference, rotation: (reference.rotation + 90) % 360 })}
            >
              Rotate
            </button>
            {tools}
            <button
              className="soft"
              onClick={() => {
                remove?.();
                setReference(id, undefined);
              }}
            >
              Remove picture
            </button>
          </div>
          {children}
        </>
      ) : (
        <button className="soft" onClick={() => files.current?.click()}>
          Trace a photo or drawing
        </button>
      )}
      <p>Pictures stay in this window. They are not saved with the show or sent anywhere.</p>
    </div>
  );
}

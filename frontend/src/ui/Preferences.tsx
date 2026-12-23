import type { ReactNode } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { getBackend } from '../platform/backend';
import { setVolume, useAudio } from '../state/audio';
import { useEditor } from '../state/store';
import { setAutoUpdates, useUpdates } from '../state/updates';
import { aiWindow } from './AIHelp';
import { tint } from './kit';
import { resetPreferences, snaps, usePreferences } from './kept';
import { dialog, set, space, useSpace } from './session';

export const snapName = (beats: number) =>
  beats ? ({ 0.25: '¼', 0.5: '½' }[beats] ?? beats) + (beats > 1 ? ' beats' : ' beat') : 'Off';

function Check({ on, change, children }: { on: boolean; change: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
      {children}
    </label>
  );
}
export function PreferencesWindow() {
  const { host, kind, access, assistant } = getBackend();
  const { startWith, follow } = usePreferences();
  const { grid, labels, propGlow } = useSpace();
  const snap = useEditor((s) => s.ui.snap);
  const volume = useAudio((s) => s.volume);
  const auto = useUpdates((s) => s.auto);
  return (
    <div className="preferences">
      {kind === 'desktop' && (
        <section>
          <h4>Start</h4>
          <label>
            When Studio opens
            <select
              value={startWith}
              onChange={(e) => usePreferences.setState({ startWith: e.target.value as typeof startWith })}
            >
              <option value="example">Show the example</option>
              <option value="last">Open the last show I used</option>
            </select>
          </label>
        </section>
      )}
      <section>
        <h4>Timeline</h4>
        <label>
          Snap to
          <select value={snap} onChange={(e) => set((s) => ({ ui: { ...s.ui, snap: +e.target.value } }))}>
            {snaps.map((x) => (
              <option key={x} value={x}>
                {snapName(x)}
              </option>
            ))}
          </select>
        </label>
        <Check on={follow} change={(follow) => usePreferences.setState({ follow })}>
          Follow the playhead while playing
        </Check>
      </section>
      <section>
        <h4>Field</h4>
        <Check on={grid} change={(grid) => space({ grid })}>
          Field markings
        </Check>
        <Check on={labels} change={(labels) => space({ labels })}>
          Performer labels
        </Check>
        <Check on={propGlow} change={(propGlow) => space({ propGlow })}>
          Prop glow
        </Check>
      </section>
      <section>
        <h4>Sound</h4>
        <label>
          Music volume
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={volume}
            style={tint(volume * 100 + '%')}
            onChange={(e) => setVolume(+e.target.value)}
          />
        </label>
      </section>
      {host && (
        <section>
          <h4>Updates</h4>
          <Check on={auto} change={setAutoUpdates}>
            Look for a new version once a day
          </Check>
        </section>
      )}
      <div className="between">
        {access || assistant ? (
          <button onClick={() => dialog(aiWindow())}>
            <Sparkles />
            AI help
          </button>
        ) : (
          <span />
        )}
        <button
          onClick={() => {
            resetPreferences();
            if (host) setAutoUpdates(true);
          }}
        >
          <RotateCcw />
          Restore defaults
        </button>
      </div>
    </div>
  );
}

import { create } from 'zustand';
import type { Host } from '../platform/backend';
import { version } from '../../package.json';

const portableKey = 'PicoLume.updates';
let key = portableKey;
let saveInstalled: Host['setInstalledUpdates'] | undefined;
const DAY = 24 * 60 * 60 * 1000;

interface Updates {
  /** Look once a day while Studio is open or when it starts. */
  auto: boolean;
  /** When the download site last answered. */
  checked: number;
  /** The newest version it listed. */
  latest: string;
  phase: 'idle' | 'checking' | 'failed';
  error: string;
}

/** Releases in order. A finished version comes after its betas. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => {
    const [numbers = '', pre] = v.split('-');
    const [word = '', n = '0'] = (pre ?? '').split('.');
    return { numbers: numbers.split('.').map(Number), pre: pre !== undefined, word, n: Number(n) };
  };
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    const d = (x.numbers[i] ?? 0) - (y.numbers[i] ?? 0);
    if (d) return d;
  }
  if (x.pre !== y.pre) return x.pre ? -1 : 1;
  return x.word === y.word ? x.n - y.n : x.word < y.word ? -1 : 1;
}

function kept(): Pick<Updates, 'auto' | 'checked' | 'latest'> {
  try {
    const { auto, checked, latest } = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      auto: auto !== false,
      checked: typeof checked === 'number' && checked <= Date.now() ? checked : 0,
      latest: typeof latest === 'string' ? latest : '',
    };
  } catch {
    return { auto: true, checked: 0, latest: '' };
  }
}
export const useUpdates = create<Updates>(() => ({
  auto: true,
  checked: 0,
  latest: '',
  phase: 'idle',
  error: '',
}));
function keep() {
  const { auto, checked, latest } = useUpdates.getState();
  try {
    localStorage.setItem(key, JSON.stringify({ auto, checked, latest }));
  } catch {
    /* It checks again next time. */
  }
}

/** The version somebody could download, when it is newer than this one. */
export const newerVersion = ({ latest }: Pick<Updates, 'latest'>) =>
  latest && compareVersions(latest, version) > 0 ? latest : '';

export async function checkForUpdates(host: Pick<Host, 'versions'>) {
  if (useUpdates.getState().phase === 'checking') return;
  useUpdates.setState({ phase: 'checking', error: '' });
  try {
    const latest = (await host.versions()).sort(compareVersions).at(-1) ?? '';
    useUpdates.setState({ phase: 'idle', checked: Date.now(), latest });
    keep();
  } catch (e) {
    useUpdates.setState({ phase: 'failed', error: e instanceof Error ? e.message : String(e) });
  }
}

export function setAutoUpdates(auto: boolean) {
  useUpdates.setState({ auto });
  keep();
  void saveInstalled?.(auto).catch(() => {
    useUpdates.setState({ phase: 'failed', error: 'Could not save this update preference for the next launch.' });
  });
}

/** Read the installer choice before scheduling any requests or showing Preferences. */
export async function startDesktopUpdates(
  host: Pick<Host, 'versions' | 'installedUpdates' | 'setInstalledUpdates'>,
) {
  const installed = await host.installedUpdates().catch(() => false);
  return startUpdateCheck(host, installed, host.setInstalledUpdates);
}

/** Never delays the start. Without internet it stays quiet and tries again later. */
export function startUpdateCheck(
  host: Pick<Host, 'versions'>,
  installed: boolean | null = null,
  save?: Host['setInstalledUpdates'],
) {
  key = installed === null ? portableKey : 'PicoLume.installedUpdates';
  saveInstalled = installed === null ? undefined : save;
  const saved = kept();
  useUpdates.setState({ ...saved, auto: installed ?? saved.auto });
  const look = () => {
    const { auto, checked } = useUpdates.getState();
    if (auto && Date.now() - checked >= DAY) void checkForUpdates(host);
  };
  const first = setTimeout(look, 5000);
  const later = setInterval(look, 60 * 60 * 1000);
  return () => {
    clearTimeout(first);
    clearInterval(later);
    key = portableKey;
    saveInstalled = undefined;
  };
}

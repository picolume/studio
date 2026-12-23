// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import {
  checkForUpdates,
  compareVersions,
  newerVersion,
  setAutoUpdates,
  startDesktopUpdates,
  startUpdateCheck,
  useUpdates,
} from './updates';

beforeEach(() => {
  localStorage.clear();
  useUpdates.setState({ auto: true, checked: 0, latest: '', phase: 'idle', error: '' });
});
afterEach(() => vi.useRealTimers());

it('honors setup before the first check and keeps installed changes separate from portable', async () => {
  vi.useFakeTimers();
  const versions = vi.fn(async () => ['99.0.0']);
  const installedUpdates = vi.fn(async (): Promise<boolean | null> => false);
  const setInstalledUpdates = vi.fn(async (_enabled: boolean) => {});
  const host = { versions, installedUpdates, setInstalledUpdates };
  setAutoUpdates(true);
  const stop = await startDesktopUpdates(host);
  await vi.advanceTimersByTimeAsync(6000);
  expect(versions).not.toHaveBeenCalled();
  setAutoUpdates(true);
  await vi.advanceTimersByTimeAsync(3600000);
  expect(versions).toHaveBeenCalledTimes(1);
  setAutoUpdates(false);
  expect(setInstalledUpdates.mock.calls).toEqual([[true], [false]]);
  stop();
  installedUpdates.mockResolvedValue(null);
  const stopPortable = await startDesktopUpdates(host);
  expect(useUpdates.getState().auto).toBe(true);
  setAutoUpdates(false);
  expect(setInstalledUpdates).toHaveBeenCalledTimes(2);
  stopPortable();
});

it('keeps automatic checks off if setup preferences cannot be read', async () => {
  vi.useFakeTimers();
  const versions = vi.fn(async () => []);
  const stop = await startDesktopUpdates({
    versions,
    installedUpdates: async () => {
      throw Error('unavailable');
    },
    setInstalledUpdates: async () => {},
  });
  await vi.advanceTimersByTimeAsync(6000);
  expect(versions).not.toHaveBeenCalled();
  stop();
});

it('puts versions in order, betas before the finished one', () => {
  const order = [
    '0.2.9',
    '0.3.0-alpha.4',
    '0.3.0-beta.2',
    '0.3.0-beta.17',
    '0.3.0',
    '0.3.1-beta.1',
    '0.10.0',
    '1.0.0',
  ];
  expect([...order].reverse().sort(compareVersions)).toEqual(order);
  expect(compareVersions('0.3.0-beta.17', '0.3.0-beta.17')).toBe(0);
});

it('offers only a newer version', async () => {
  const found = async (versions: string[]) => {
    await checkForUpdates({ versions: async () => versions });
    return newerVersion(useUpdates.getState());
  };
  expect(await found(['0.0.1', '99.0.0-beta.2', '99.0.0-beta.10'])).toBe('99.0.0-beta.10');
  expect(await found([version, '0.0.1'])).toBe('');
  expect(await found([])).toBe('');
});

it('looks once a day, keeps what it found and stays quiet without internet', async () => {
  vi.useFakeTimers();
  const versions = vi.fn(async () => ['99.0.0']);
  let stop = startUpdateCheck({ versions });
  expect(versions).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(6000);
  expect(versions).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(23 * 60 * 60 * 1000);
  expect(versions).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
  expect(versions).toHaveBeenCalledTimes(2);
  stop();

  // Another start on the same day still knows about it.
  useUpdates.setState({ checked: 0, latest: '' });
  stop = startUpdateCheck({ versions });
  expect(newerVersion(useUpdates.getState())).toBe('99.0.0');
  await vi.advanceTimersByTimeAsync(6000);
  expect(versions).toHaveBeenCalledTimes(2);
  stop();

  localStorage.setItem('PicoLume.updates', '{broken');
  versions.mockRejectedValue(new Error('offline'));
  stop = startUpdateCheck({ versions });
  await vi.advanceTimersByTimeAsync(6000);
  expect(useUpdates.getState()).toMatchObject({ phase: 'failed', error: 'offline', checked: 0 });
  stop();
});

it('does not contact anyone when that is turned off', async () => {
  vi.useFakeTimers();
  setAutoUpdates(false);
  const versions = vi.fn(async () => ['99.0.0']);
  const stop = startUpdateCheck({ versions });
  await vi.advanceTimersByTimeAsync(3 * 24 * 60 * 60 * 1000);
  expect(versions).not.toHaveBeenCalled();
  stop();
});

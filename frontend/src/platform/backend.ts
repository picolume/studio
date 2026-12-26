import { webFiles } from './webFiles';
import { newId } from '../core/ids';
import { desktopVideo, type VideoCalls } from './videoFile';
import { parseShow } from '../core/schema';
import { importLegacyProject } from '../core/legacy';
import type { WireShow } from '../core/compile';
import type { ReceiverInfo, ReceiverScan, LightRequest } from '../core/fleet';
import { withSimulatedReceivers } from './simulatedReceivers';
import { verifyRehearsal, type Rehearsal } from '../core/rehearsal';

/**
 * Everything the editor needs from the host. The desktop app (Wails) and a
 * plain browser provide different implementations; UI code only sees this.
 */
export interface OpenedProject {
  packed?: boolean;
  path: string | null;
  kind: 'legacy' | 'next';
  json: string;
  audioNames: string[];
}

export interface Draft {
  id: string;
  name: string;
  updated: number;
}
export interface RecentFile {
  path: string;
  updated: number;
}
export interface AIOptions {
  reasoning?: string;
  maxTokens?: number;
}
export interface Assistant {
  design?(
    provider: string,
    model: string,
    instructions: string,
    input: string,
    onMessage: (partial: string) => void,
    options?: AIOptions,
  ): ReturnType<Assistant['AIRequest']>;
  AIHasKey(provider: string): Promise<boolean>;
  AISetKey(provider: string, key: string): Promise<void>;
  AIRequest(
    provider: string,
    model: string,
    instructions: string,
    input: string,
    test: boolean,
    /** A JPEG data URL, for models that can see. */
    picture?: string,
    options?: AIOptions,
  ): Promise<{ text: string; input: number; output: number }>;
  AICancel(): Promise<void>;
}
/** Lets an AI app on this computer ask to read the open show. Desktop only. */
export interface Access {
  start(): Promise<void>;
  stop(): Promise<void>;
  allow(connection: number, yes: boolean): Promise<void>;
  /** Give a result, or a failure the app can act on. Both are JSON. */
  reply(call: number, result: string, failure: string): Promise<void>;
  /** The program an AI app launches, and its arguments. */
  command(): Promise<string[]>;
  onAsking(cb: (e: { connection: number; name: string; version: string }) => void): () => void;
  onCall(cb: (e: { connection: number; call: number; tool: string; args: string }) => void): () => void;
  onGone(cb: (e: { connection: number }) => void): () => void;
}
/** Effects kept on this computer for every show, and files that carry them to another one. */
export interface EffectStore {
  /** Empty when nothing has been kept yet. */
  read(): Promise<string>;
  /** False when they changed since `before` was read. Nothing is written then. */
  write(before: string, after: string): Promise<boolean>;
  /** The contents of a chosen file, or null when cancelled. */
  open(): Promise<string | null>;
  /** The saved path, or null when cancelled. */
  save(name: string, json: string): Promise<string | null>;
}
/** What only the desktop window can do. */
export interface Host {
  /** Somebody closed the window with unsaved changes. */
  onClosing(cb: () => void): () => void;
  /** The question is on screen. Without this, Windows asks after a few seconds. */
  closeAsked(): Promise<void>;
  /** Closes the window without asking again. */
  close(): Promise<void>;
  /** Adds to the log file on this computer. */
  logError(message: string): Promise<void>;
  /** The recent part of that log. */
  errorReport(): Promise<string>;
  /** The versions that can be downloaded, in any order. */
  versions(): Promise<string[]>;
  installedUpdates(): Promise<boolean | null>;
  setInstalledUpdates(enabled: boolean): Promise<void>;
  openDownloads(): Promise<void>;
}
/** A video being written. It appears under its name only after `finish`. */
export interface VideoFile {
  readonly name: string;
  write(position: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<void>;
  cancel(): Promise<void>;
}

export interface Backend {
  readonly host?: Host;
  readonly effects: EffectStore;
  readonly access?: Access;
  readonly assistant?: Assistant;
  listRecent(): Promise<RecentFile[]>;
  clearRecent(): Promise<void>;
  listDrafts(): Promise<Draft[]>;
  saveDraft(id: string, json: string): Promise<void>;
  openDraft(id: string): Promise<string>;
  readonly kind: 'desktop' | 'web';
  resetAudio(): Promise<void>;
  openProject(source?: string | { startup: true }): Promise<OpenedProject | null>;
  /** Returns the saved path, or null when cancelled. */
  saveProject(path: string | null, showJSON: string, isLegacySource: boolean): Promise<string | null>;
  /** Returns the saved path, or null when cancelled. */
  exportShowBin(show: WireShow): Promise<string | null>;
  exportRehearsal(bundle: Rehearsal): Promise<string | null>;
  /** Asks where to save a video. Null when cancelled. */
  createVideo(name: string): Promise<VideoFile | null>;

  /** False in the browser, where USB receivers cannot be reached. */
  readonly supportsDevices: boolean;
  /** Hash of the show.bin this show compiles to; receivers holding it are current. */
  showHash(show: WireShow): Promise<string>;
  installReceiver(r: ReceiverInfo, hash: string): Promise<void>;
  testReceiver(r: ReceiverInfo, req: LightRequest): Promise<void>;
  scanReceivers(): Promise<ReceiverScan>;
  tagReceiver(drive: string, propId: number): Promise<void>;
  uploadShow(show: WireShow, reviewed: ReceiverInfo[]): Promise<UploadResult>;
  /** Subscribes to upload progress; returns an unsubscribe function. */
  onUploadProgress(cb: (p: UploadProgress) => void): () => void;

  /** Asks for a music file and adds it to the open show. Null when cancelled. */
  importAudio(): Promise<{ file: string; name: string } | null>;
  /** URL the editor can fetch an audio entry from, or null when it isn't available. */
  audioUrl(file: string): string | null;
}

export interface UploadProgress {
  drive: string;
  state: 'writing' | 'done' | 'failed' | 'reloading' | 'finished';
  message: string;
}

export interface UploadResult {
  hash: string;
  eventCount: number;
  drives: { drive: string; propId: number | null; ok: boolean; error: string }[];
  reset: { sent: string[] | null; locked: string[] | null; failed: string[] | null };
  stillMounted: string[] | null;
}

/** Shape of the Wails bindings for main.App (see app.go). */
interface WailsApp extends Omit<Assistant, 'design'>, VideoCalls {
  AIDesign(
    provider: string,
    model: string,
    instructions: string,
    input: string,
    id: string,
    options: AIOptions,
  ): ReturnType<Assistant['AIRequest']>;
  ListRecent(): Promise<RecentFile[]>;
  ClearRecent(): Promise<void>;
  OpenRecent(path: string): ReturnType<WailsApp['OpenProject']>;
  OpenStartupProject(): ReturnType<WailsApp['OpenProject']>;
  ListDrafts(): Promise<Draft[]>;
  SaveDraft(id: string, json: string): Promise<void>;
  OpenDraft(id: string): Promise<{ json: string; token: number }>;
  SetDirty(value: boolean): Promise<void>;
  AcceptProject(token: number): Promise<void>;
  ResetAudio(): Promise<void>;
  OpenProject(): Promise<{
    lighting?: string;
    token: number;
    path: string;
    kind: 'legacy' | 'next';
    json: string;
    audioNames: string[] | null;
  } | null>;
  SaveProject(path: string, showJSON: string, isLegacySource: boolean): Promise<string>;
  ExportShowBin(show: WireShow): Promise<string>;
  ExportRehearsal(bundle: Rehearsal): Promise<string>;
  CompileShow(show: WireShow): Promise<{ hash: string; eventCount: number; size: number }>;
  InstallReceiver(r: ReceiverInfo, hash: string): Promise<void>;
  TestReceiver(r: ReceiverInfo, req: LightRequest): Promise<void>;
  ScanReceivers(): Promise<{
    bundle: ReceiverScan['bundle'];
    receivers: ReceiverScan['receivers'] | null;
    serialPorts: ReceiverScan['serialPorts'] | null;
    known: ReceiverScan['known'] | null;
  }>;
  TagReceiver(drive: string, propId: number): Promise<void>;
  UploadShow(show: WireShow, reviewed: ReceiverInfo[]): Promise<UploadResult>;
  ImportAudio(): Promise<{ file: string; name: string } | null>;
  ReadEffects(): Promise<string>;
  WriteEffects(before: string, after: string): Promise<boolean>;
  OpenEffects(): Promise<string>;
  ExportEffects(name: string, json: string): Promise<string>;
  AccessStart(): Promise<void>;
  AccessStop(): Promise<void>;
  AccessAllow(connection: number, yes: boolean): Promise<void>;
  AccessReply(call: number, result: string, failure: string): Promise<void>;
  AccessCommand(): Promise<string[]>;
  CloseAsked(): Promise<void>;
  CloseNow(): Promise<void>;
  LogError(message: string): Promise<void>;
  ErrorReport(): Promise<string>;
  PublishedVersions(): Promise<string[]>;
  InstalledUpdates(): Promise<boolean | null>;
  SetInstalledUpdates(enabled: boolean): Promise<void>;
  OpenDownloads(): Promise<void>;
}

interface WailsRuntime {
  EventsOn(name: string, cb: (data: unknown) => void): () => void;
}

function wailsApp(): WailsApp | null {
  const w = window as unknown as { go?: { main?: { App?: WailsApp } } };
  return w.go?.main?.App ?? null;
}

export function notifyDirty(value: boolean) {
  void wailsApp()?.SetDirty(value);
}

function wailsRuntime(): WailsRuntime | null {
  return (window as unknown as { runtime?: WailsRuntime }).runtime ?? null;
}

/** Wails rejects with a plain string; normalize to Error. */
async function call<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
}

const listen =
  <T>(name: string) =>
  (cb: (data: T) => void) =>
    wailsRuntime()?.EventsOn(name, (d) => cb(d as T)) ?? (() => undefined);

const desktop = (app: WailsApp): Backend => ({
  kind: 'desktop',
  host: {
    onClosing: listen('app:closing'),
    closeAsked: () => call(app.CloseAsked()),
    close: () => call(app.CloseNow()),
    logError: (message) => call(app.LogError(message)),
    errorReport: () => call(app.ErrorReport()),
    versions: () => call(app.PublishedVersions()),
    installedUpdates: () => call(app.InstalledUpdates()),
    setInstalledUpdates: (enabled) => call(app.SetInstalledUpdates(enabled)),
    openDownloads: () => call(app.OpenDownloads()),
  },
  access:
    typeof app.AccessStart === 'function'
      ? {
          start: () => call(app.AccessStart()),
          stop: () => call(app.AccessStop()),
          allow: (connection, yes) => call(app.AccessAllow(connection, yes)),
          reply: (id, result, failure) => call(app.AccessReply(id, result, failure)),
          command: () => call(app.AccessCommand()),
          onAsking: listen('access:asking'),
          onCall: listen('access:call'),
          onGone: listen('access:gone'),
        }
      : undefined,
  assistant:
    typeof app.AIRequest === 'function'
      ? {
          AIHasKey: (provider) => call(app.AIHasKey(provider)),
          AISetKey: (provider, key) => call(app.AISetKey(provider, key)),
          design:
            typeof app.AIDesign === 'function'
              ? async (provider, model, instructions, input, onMessage, options = {}) => {
                  const id = newId('effect');
                  const off = listen<string>('design:' + id)(onMessage);
                  try {
                    return await call(app.AIDesign(provider, model, instructions, input, id, options));
                  } finally {
                    off();
                  }
                }
              : undefined,
          AIRequest: (provider, model, instructions, input, test, picture = '', options = {}) =>
            call(app.AIRequest(provider, model, instructions, input, test, picture, options)),
          AICancel: () => call(app.AICancel()),
        }
      : undefined,
  effects: {
    read: () => call(app.ReadEffects()),
    write: (before, after) => call(app.WriteEffects(before, after)),
    open: async () => (await call(app.OpenEffects())) || null,
    save: async (name, json) => (await call(app.ExportEffects(name, json))) || null,
  },
  listRecent: () => call(app.ListRecent()),
  clearRecent: () => call(app.ClearRecent()),
  listDrafts: () => call(app.ListDrafts()),
  saveDraft: (id, json) => call(app.SaveDraft(id, json)),
  async openDraft(id) {
    const { json, token } = await call(app.OpenDraft(id));
    parseShow(json);
    await call(app.AcceptProject(token));
    return json;
  },
  resetAudio: () => call(app.ResetAudio()),
  async openProject(source) {
    const r = await call(
      typeof source === 'string'
        ? app.OpenRecent(source)
        : source?.startup
          ? app.OpenStartupProject()
          : app.OpenProject(),
    );
    if (r) {
      if (r.lighting != null)
        verifyRehearsal(
          parseShow(r.json),
          r.audioNames ?? [],
          Uint8Array.from(atob(r.lighting), (ch) => ch.charCodeAt(0)),
        );
      else if (r.kind === 'next') parseShow(r.json);
      else importLegacyProject(r.json, r.audioNames ?? []);
      await call(app.AcceptProject(r.token));
    }
    return r
      ? {
          path: r.path || null,
          kind: r.kind,
          json: r.json,
          audioNames: r.audioNames ?? [],
          packed: r.lighting != null,
        }
      : null;
  },
  async saveProject(path, json, isLegacy) {
    return (await call(app.SaveProject(path ?? '', json, isLegacy))) || null;
  },
  async exportShowBin(show) {
    return (await call(app.ExportShowBin(show))) || null;
  },
  async exportRehearsal(bundle) {
    return (await call(app.ExportRehearsal(bundle))) || null;
  },
  createVideo: (name) => call(desktopVideo(app, name)),
  supportsDevices: true,
  async showHash(show) {
    return (await call(app.CompileShow(show))).hash;
  },
  async scanReceivers() {
    const r = await call(app.ScanReceivers());
    return {
      bundle: r.bundle,
      receivers: r.receivers ?? [],
      serialPorts: r.serialPorts ?? [],
      known: r.known ?? [],
    };
  },
  async installReceiver(r, hash) {
    await call(app.InstallReceiver(r, hash));
  },
  async testReceiver(r, req) {
    await call(app.TestReceiver(r, req));
  },
  async tagReceiver(drive, propId) {
    await call(app.TagReceiver(drive, propId));
  },
  async uploadShow(show, reviewed) {
    return call(app.UploadShow(show, reviewed));
  },
  onUploadProgress(cb) {
    return wailsRuntime()?.EventsOn('upload:progress', (d) => cb(d as UploadProgress)) ?? (() => undefined);
  },
  async importAudio() {
    return (await call(app.ImportAudio())) ?? null;
  },
  audioUrl(file) {
    // Served by internal/audiostore's middleware; the entry is one escaped path segment.
    return file ? `/__audio/${encodeURIComponent(file)}` : null;
  },
});

const web: Backend = {
  kind: 'web',
  async listRecent() {
    return [];
  },
  async clearRecent() {},
  ...webFiles,
  supportsDevices: false,
  async showHash() {
    throw new Error('Receivers need the desktop app.');
  },
  async scanReceivers() {
    return { receivers: [], serialPorts: [], known: [] };
  },
  async installReceiver() {
    throw Error('Firmware updates need Studio for Windows.');
  },
  async testReceiver() {
    throw Error('Light tests need Studio for Windows.');
  },
  async tagReceiver() {
    throw new Error('Receivers need the desktop app.');
  },
  async uploadShow() {
    throw new Error('Uploading to receivers needs the desktop app.');
  },
  onUploadProgress() {
    return () => undefined;
  },
};

let instance: Backend | null = null;
export function getBackend(): Backend {
  if (!instance) {
    const app = wailsApp();
    instance = app ? desktop(app) : web;
    const simulate = import.meta.env.DEV && new URLSearchParams(location.search).get('simulate-receivers');
    if (typeof simulate === 'string') instance = withSimulatedReceivers(instance, simulate);
  }
  return instance;
}

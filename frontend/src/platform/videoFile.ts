import type { VideoFile } from './backend';

export interface VideoCalls {
  VideoStart(name: string): Promise<string>;
  VideoWrite(position: number, data: string): Promise<void>;
  VideoFinish(): Promise<void>;
  VideoCancel(): Promise<void>;
}

const base64 = (data: Uint8Array<ArrayBuffer>) =>
  new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onerror = () => failed(reader.error);
    reader.onload = () => done((reader.result as string).split(',')[1] ?? '');
    reader.readAsDataURL(new Blob([data]));
  });

/** Studio for Windows writes beside the chosen file and puts it in place when the video is complete. */
export async function desktopVideo(app: VideoCalls, name: string): Promise<VideoFile | null> {
  const path = await app.VideoStart(name);
  if (!path) return null;
  return {
    name: path.split(/[\\/]/).pop()!,
    write: async (position, data) => app.VideoWrite(position, await base64(data)),
    finish: () => app.VideoFinish(),
    cancel: () => app.VideoCancel(),
  };
}

interface Handle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(chunk: { type: 'write'; position: number; data: Uint8Array<ArrayBuffer> }): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
  remove?(): Promise<void>;
}
type Picker = (options: object) => Promise<Handle>;

/** Browsers that can write to a chosen file do. The others keep the video in memory and download it. */
export async function browserVideo(
  name: string,
  download: (name: string, parts: BlobPart[], type: string) => void,
): Promise<VideoFile | null> {
  const pick = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (pick) {
    let handle: Handle;
    try {
      handle = await pick.call(window, {
        suggestedName: name,
        types: [{ description: 'Video', accept: { 'video/mp4': ['.mp4'] } }],
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null;
      throw e;
    }
    const out = await handle.createWritable();
    return {
      name: handle.name,
      write: (position, data) => out.write({ type: 'write', position, data }),
      finish: () => out.close(),
      async cancel() {
        await out.abort();
        // The browser made an empty file when it was chosen.
        if (!(await handle.getFile()).size) await handle.remove?.();
      },
    };
  }
  let parts: { position: number; data: Uint8Array<ArrayBuffer> }[] = [];
  return {
    name,
    async write(position, data) {
      parts.push({ position, data: data.slice() });
    },
    async finish() {
      const whole = new Uint8Array(Math.max(0, ...parts.map((p) => p.position + p.data.length)));
      // Later writes fill in space that earlier ones reserved.
      for (const p of parts) whole.set(p.data, p.position);
      parts = [];
      download(name, [whole], 'video/mp4');
    },
    async cancel() {
      parts = [];
    },
  };
}

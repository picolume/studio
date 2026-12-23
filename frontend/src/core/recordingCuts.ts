import type { AudioRef } from './model';

/**
 * Cuts and silences in a recording. The music file itself is never changed: the show keeps
 * a list of the pieces to play, so undo and older versions always have the whole recording.
 */
export type Piece = NonNullable<AudioRef['segments']>[number];

const tidy = (ms: number) => Math.round(ms * 1000) / 1000;
/** Pieces shorter than this are rounding, not music. */
const MIN_PIECE_MS = 0.5;

export const piecesOf = (audio: AudioRef, musicMs: number): Piece[] =>
  audio.segments?.length ? audio.segments : [{ file: audio.file, startMs: 0, durationMs: musicMs, volume: 1 }];

function piece(p: Piece, startMs: number, skipMs: number, durationMs: number): Piece {
  const { fromMs: _, ...rest } = p;
  const from = tidy((p.fromMs ?? 0) + skipMs);
  return {
    ...rest,
    startMs: tidy(startMs),
    durationMs: tidy(durationMs),
    ...(from > 0 && { fromMs: from }),
  };
}
/** Joins neighbors that already follow each other in the file, so a cut that is taken back leaves no seam. */
function join(pieces: Piece[]) {
  const out: Piece[] = [];
  for (const next of pieces) {
    if (next.durationMs < MIN_PIECE_MS) continue;
    const last = out.at(-1);
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
    if (
      last &&
      last.file === next.file &&
      last.volume === next.volume &&
      near(last.startMs + last.durationMs, next.startMs) &&
      near((last.fromMs ?? 0) + last.durationMs, next.fromMs ?? 0)
    )
      out[out.length - 1] = { ...last, durationMs: tidy(last.durationMs + next.durationMs) };
    else out.push(next);
  }
  return out;
}

/** Puts silence into the recording at `at`. */
export const addSilence = (pieces: Piece[], at: number, ms: number) =>
  join(
    pieces.flatMap((p) => {
      const into = at - p.startMs;
      if (into <= 0) return [piece(p, p.startMs + ms, 0, p.durationMs)];
      if (into >= p.durationMs) return [p];
      return [piece(p, p.startMs, 0, into), piece(p, at + ms, into, p.durationMs - into)];
    }),
  );

/** Takes `from` to `to` out of the recording and closes the gap. */
export const cutOut = (pieces: Piece[], from: number, to: number) =>
  join(
    pieces.flatMap((p) => {
      const end = p.startMs + p.durationMs;
      if (end <= from) return [p];
      if (p.startMs >= to) return [piece(p, p.startMs - (to - from), 0, p.durationMs)];
      const out: Piece[] = [];
      if (p.startMs < from) out.push(piece(p, p.startMs, 0, from - p.startMs));
      if (end > to)
        out.push(
          piece(
            p,
            Math.max(from, p.startMs - (to - from)),
            Math.max(0, to - p.startMs),
            end - Math.max(to, p.startMs),
          ),
        );
      return out;
    }),
  );

export const piecesEnd = (pieces: Piece[]) => Math.max(0, ...pieces.map((p) => p.startMs + p.durationMs));

import type { Host } from '../platform/backend';
import { version } from '../../package.json';
import { toast } from './store';

/**
 * Keeps what went wrong for a person to copy later. The desktop app writes it to a log file.
 * A browser keeps it until the page closes. Nothing is sent anywhere.
 */
type Log = Pick<Host, 'logError' | 'errorReport'>;
const MAX = 50;
const seen = new Map<string, string>();
let log: Log | undefined;

export function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // Chromium repeats the message at the top of the stack. Other browsers leave it out.
  const { name, message, stack = '' } = error;
  return stack.includes(message) && stack.startsWith(name) ? stack : `${name}: ${message}\n${stack}`.trim();
}

/**
 * Keeps a problem once, however often it happens. Returns false when it was already known.
 * It never throws, because the crash screen depends on it.
 */
export function keepProblem(where: string, error: unknown, more = ''): boolean {
  try {
    return keep(where, error, more);
  } catch {
    return false;
  }
}
function keep(where: string, error: unknown, more: string): boolean {
  const text = where + '\n' + describe(error) + (more && '\n' + more.trim());
  if (seen.has(text) || seen.size >= MAX) return false;
  seen.set(text, new Date().toISOString().slice(11, 19));
  console.error(where, error);
  void log?.logError(text).catch(() => undefined);
  return true;
}

/** Empty when nothing went wrong. */
export async function problemReport(): Promise<string> {
  const written = await log?.errorReport().catch(() => '');
  if (written) return written;
  if (!seen.size) return '';
  return [`PicoLume Studio ${version}`, ...[...seen].map(([text, at]) => at + '  ' + text)].join('\n\n');
}

/** Browsers report these during normal use. */
const harmless = (message: string) => /ResizeObserver loop/.test(message);
/** Playback that is stopped or refused rejects its promise. The player already shows that. */
const expected = (e: unknown) => e instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(e.name);

export function watchProblems(host?: Log) {
  log = host;
  const tell = () => toast('Something went wrong. Details are in Project → About Studio.', 'error');
  function thrown(e: ErrorEvent) {
    if (!harmless(e.message) && keepProblem('Unexpected error', e.error ?? e.message)) tell();
  }
  function rejected(e: PromiseRejectionEvent) {
    if (!expected(e.reason) && keepProblem('Unfinished work', e.reason)) tell();
  }
  window.addEventListener('error', thrown);
  window.addEventListener('unhandledrejection', rejected);
  return () => {
    window.removeEventListener('error', thrown);
    window.removeEventListener('unhandledrejection', rejected);
    log = undefined;
    seen.clear();
  };
}

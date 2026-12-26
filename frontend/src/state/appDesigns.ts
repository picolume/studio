import { AccessError } from '../core/access';
import { designReply, type DesignedEffect, type EffectPlacement } from '../core/aiEffect';
import { plainText } from '../core/appDraft';
import { newId } from '../core/ids';
import type { Show } from '../core/model';
import { groupProfile, targetProfile } from '../core/sequenceStart';
import { tempoMapOf } from '../core/tempo';
import { fields, type Caller } from './appDrafts';
import { gestureInProgress, targetTrackId, useEditor } from './store';

export function initialPlacement(show: Show): EffectPlacement {
  const start = +tempoMapOf(show.tempo).msToBeat(useEditor.getState().playheadMs).toFixed(3);
  const trackId = targetTrackId();
  const track = show.tracks.find((t) => t.id === trackId) ?? show.tracks[0];
  const group = track?.groupId ?? show.groups[0]?.id;
  return {
    target: group ? 'group:' + group : '',
    start,
    length: Math.max(0.125, Math.min(8, show.lengthBeats - start)),
  };
}

export const designProfile = (show: Show, target: string) =>
  target.startsWith('group:') ? groupProfile(show, target.slice(6)) : targetProfile(show, target.slice(6));

export interface AppVersion {
  id: string;
  effect: DesignedEffect;
  message: string;
}
export interface AppDesign {
  connection: number;
  app: string;
  document: string;
  revision: number;
  first: AppVersion;
  placement: EffectPlacement;
  // Only installed while the designer can safely switch to a new preview.
  receive?: (next: AppVersion, parent: string) => number;
}

// A connection can revise only versions it supplied. Never expose the user's
// local edits, API conversation, or other apps' versions to an MCP client.
let current: AppDesign | undefined;
export const openDesign = () => current;
export function closeDesign() {
  current = undefined;
}
interface RecordEntry {
  asked: string;
  session: AppDesign;
  version: AppVersion;
  number: number;
  leds: number;
  counts: number;
}
const records = new Map<string, RecordEntry>();
let recent: number[] = [];
export function forgetDesigns(connection?: number) {
  if (connection !== undefined) {
    for (const [key, r] of records) if (r.session.connection === connection) records.delete(key);
    return;
  }
  records.clear();
  recent = [];
  // Leave the window and unsaved work with the person who is reviewing it.
}

function report(entry: RecordEntry) {
  const { session, version, number, leds, counts } = entry;
  return {
    document: session.document,
    revision: session.revision,
    version: version.id,
    number,
    leds,
    counts,
    status: session === current ? 'in_designer' : 'closed',
    meaning: 'Only the user can save or place an effect. Closing the window does not indicate approval.',
  };
}

const busy = () =>
  new AccessError('window_busy', 'Studio is busy.', 'Wait until the user is back at the designer or the show.');

export function suggestEffect(raw: unknown, caller: Caller) {
  if (!caller.sharing.drafts)
    throw new AccessError('not_allowed', 'The user must allow Suggest changes to receive effects.');
  const args = fields(raw, ['document', 'revision', 'request', 'parent', 'name', 'design', 'layers', 'message']);
  const { document, revision, request, parent, ...data } = args;
  if (typeof request !== 'string' || !/^[\w.:-]{1,80}$/.test(request))
    throw new AccessError('bad_request', 'Give request, a unique ID of up to 80 letters, digits or - _ . :');
  const editor = useEditor.getState();
  if (document !== caller.document || revision !== editor.revision)
    throw new AccessError('stale_revision', 'The show changed.', 'Call studio_overview again.');
  const asked = JSON.stringify(args);
  const key = caller.connection + ':' + request;
  const prior = records.get(key);
  if (prior) {
    if (prior.asked !== asked) throw new AccessError('request_reused', 'Use a new request ID for new changes.');
    return report(prior);
  }
  if (editor.playing || gestureInProgress() || editor.show !== editor.committedShow) throw busy();
  const source = [...records.values()].find(
    (r) => r.session.connection === caller.connection && r.version.id === parent,
  );
  if (parent !== undefined && (!source || source.session !== current))
    throw new AccessError('unknown_version', 'Use a version from this connection and open designer.');
  if (current && !source)
    throw new AccessError(
      'design_open',
      'Use the previous version ID as parent or ask the user to close the designer.',
    );
  if (current && (!current.receive || current.revision !== revision || current.document !== document))
    throw busy();
  const placement = current?.placement ?? initialPlacement(editor.committedShow);
  const leds = designProfile(editor.committedShow, placement.target)?.ledCount ?? 164;
  let next: AppVersion;
  try {
    const { effect, message } = designReply(data, leds, source?.version.effect);
    if (!effect) throw Error('Give a name and complete design.');
    next = { id: newId('version'), effect, message: plainText(message) };
  } catch (e) {
    throw new AccessError('bad_request', (e as Error).message);
  }
  recent = recent.filter((t) => t > Date.now() - 60_000);
  if (recent.length >= 10 || records.size >= 200)
    throw new AccessError('too_many_drafts', 'Wait for the user before suggesting more effects.');
  let number = 1;
  if (current && source) {
    number = current.receive!(next, source.version.id);
    // Wait for React to commit the new version before accepting another.
    current.receive = undefined;
  } else {
    current = { connection: caller.connection, app: caller.app, document, revision, first: next, placement };
    if (!caller.show()) {
      closeDesign();
      throw busy();
    }
  }
  recent.push(Date.now());
  const entry = { asked, session: current, version: next, number, leds, counts: placement.length };
  records.set(key, entry);
  return report(entry);
}

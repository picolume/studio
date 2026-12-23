import { z } from 'zod';
import { compileShow, exportReadiness } from './compile';
import { MAX_PROP_ID, type Show } from './model';
import { MAX_PROPOSAL_ACTIONS, PlanError, type Proposal } from './proposals';
import { buildProp, describeProp, propFields } from './propAbilities';
import { starter } from './studio';
import { tempoMapOf } from './tempo';

/** A draft that starts a show instead of changing the open one. Both the built-in assistant and outside apps use it. */
const newShow = z
  .object({
    op: z.literal('newShow'),
    name: z.string().trim().min(1).max(80),
    performers: z.number().int().min(1).max(MAX_PROP_ID),
    sections: z.number().int().min(1).max(16).default(1),
    bpm: z.number().min(20).max(400).default(120),
    beats: z.number().int().min(1).max(100000).optional(),
    seconds: z.number().positive().max(36000).optional(),
    prop: propFields.optional(),
  })
  .strict()
  .refine((a) => (a.beats === undefined) !== (a.seconds === undefined), 'give its length as beats or as seconds')
  .refine((a) => a.sections <= a.performers, 'every section needs a performer')
  .refine((a) => (a.beats ?? (a.seconds! * a.bpm) / 60) <= 100000, 'the show is too long');

export const startsShow = ([first]: unknown[]) =>
  !!first && typeof first === 'object' && (first as { op?: unknown }).op === 'newShow';

/** Makes the same show as New show in Studio, then plans the later actions on it with `plan`. */
export function planNewShow(
  [first, ...rest]: unknown[],
  plan: (show: Show, actions: unknown[]) => Proposal,
): Proposal {
  if (rest.length >= MAX_PROPOSAL_ACTIONS)
    throw new PlanError('Choose at most ' + MAX_PROPOSAL_ACTIONS + ' actions per proposal.');
  const asked = newShow.safeParse(first);
  if (!asked.success) {
    const { path, message } = asked.error.issues[0]!;
    throw new PlanError('Invalid suggestion at ' + ['actions', 0, ...path].join('.') + ' — ' + message, {
      code: 'bad_request',
    });
  }
  const { name, performers, sections, bpm, beats, seconds, prop } = asked.data;
  const show = starter(name, performers, sections, bpm, beats ?? Math.max(1, Math.round((seconds! * bpm) / 60)));
  if (prop) {
    // Everyone carries it, in place of the plain strip a new show starts with.
    const { id } = show.profiles[0]!;
    show.profiles[0] = { ...buildProp(prop), id, name: prop.name };
  }
  const proposal: Proposal = rest.length
    ? plan(show, rest)
    : {
        show,
        actions: [],
        changes: [],
        start: 0,
        keeps: [],
        warnings: [],
        readiness: exportReadiness(compileShow(show)),
      };
  const total = Math.round(tempoMapOf(show.tempo).beatToMs(show.lengthBeats) / 1000);
  const time = Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  return {
    ...proposal,
    newShow: true,
    start: 0,
    actions: [asked.data, ...proposal.actions],
    changes: [
      'New show “' + name + '” · ' + show.lengthBeats + ' beats at ' + bpm + ' BPM · ' + time,
      performers +
        (performers === 1 ? ' performer with prop ID 1' : ' performers with prop IDs 1–' + performers) +
        ' · ' +
        sections +
        (sections === 1 ? ' section' : ' sections'),
      ...(prop
        ? describeProp(show.profiles[0]!, prop)
        : ['Everyone carries a plain strip of 164 lights, because the AI did not say what the props are']),
      ...proposal.changes,
    ],
  };
}

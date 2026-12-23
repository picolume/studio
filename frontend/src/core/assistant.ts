import { z } from 'zod';
import type { ListedEffect } from './access';
import type { NewSetTiming } from './drillEdit';
import type { Show } from './model';
import { planNewShow, startsShow } from './newShow';
import { planProposal, type Proposal } from './proposals';

export type { Proposal } from './proposals';

const response = z
  .object({
    message: z.string().trim().min(1).max(12000),
    actions: z.array(z.unknown()).default([]),
  })
  .strict();

export function interpretReply(
  base: Show,
  text: string,
  newSet?: NewSetTiming,
  effects: ListedEffect[] = [],
): { message: string; proposal?: Proposal } {
  const clean = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  if (!clean.startsWith('{')) return { message: text };
  let raw: unknown;
  try {
    raw = JSON.parse(clean);
  } catch {
    throw Error('The reply was incomplete. Try fewer changes at a time.');
  }
  const parsed = response.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw Error('Invalid suggestion at ' + issue.path.join('.') + ' — ' + issue.message);
  }
  const { message, actions } = parsed.data;
  if (!actions.length) return { message };
  if (startsShow(actions) && !newSet) {
    // Effects saved in the open show stay behind with it.
    const mine = effects.filter((e) => e.mine).map((e) => e.item);
    const plan = (show: Show, later: unknown[]) => planProposal(show, later, undefined, mine);
    return { message, proposal: planNewShow(actions, plan) };
  }
  const saved = effects.map((e) => e.item);
  return { message, proposal: planProposal(base, actions, newSet, saved) };
}

import { z } from 'zod';
import type { NewSetTiming } from './drillEdit';
import type { Show } from './model';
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
  return actions.length ? { message, proposal: planProposal(base, actions, newSet) } : { message };
}

import type { CueSlot, Show } from './model';
import { planProposal, type ProposalAction } from './proposals';

export interface FinaleOptions {
  groupId: string;
  trackName: string;
  sequenceName: string;
  chaseColor: string;
  chaseCounts: number;
  finishColor: string;
  finishCounts: number;
}

export function initialFinale(show: Show): FinaleOptions {
  const group = show.groups.find((g) => g.performerIds.length === 3) ?? show.groups[0];
  return {
    groupId: group?.id ?? '',
    trackName: (group?.name ?? '') + ' finale',
    sequenceName: 'Blue and gold',
    chaseColor: '#0077FF',
    chaseCounts: 12,
    finishColor: '#FFD700',
    finishCounts: 4,
  };
}

/** Translate manual choices into the same ordered operations as a structured request. */
export function planFinale(base: Show, cue: CueSlot, options: FinaleOptions) {
  const mark = base.marks.find((m) => m.id === base.cues[cue]);
  if (!mark) throw Error('Choose a cue with an assigned mark.');
  if (!base.groups.some((g) => g.id === options.groupId)) throw Error('Choose an existing group.');
  const name = options.trackName.trim();
  const actions: ProposalAction[] = [
    { op: 'track', group: options.groupId, name },
    {
      op: 'lighting',
      track: name,
      start: mark.beat,
      steps: [
        { effect: 'chase', color: options.chaseColor, length: options.chaseCounts },
        { effect: 'solid', color: options.finishColor, length: options.finishCounts },
      ],
      saveAs: options.sequenceName,
    },
  ];
  return planProposal(base, actions);
}

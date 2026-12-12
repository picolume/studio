import { describe, expect, it } from 'vitest';
import { sampleShow } from './sample';
import {
  addGroup,
  addPerformer,
  addProfile,
  addSection,
  assignPropsInOrder,
  compareLabels,
  deleteGroup,
  deletePerformers,
  deleteProfile,
  deleteSection,
  groupsFromSections,
  renamePerformer,
  RosterError,
  rosterIssues,
  setGroupMembers,
  setPropId,
  updateProfile,
} from './roster';
import { compileShow } from './compile';

describe('performers', () => {
  it('adds with a unique label', () => {
    const s = sampleShow();
    expect(addPerformer(s, 'x1', { label: 'B1' }).label).toBe('B17');
    expect(addPerformer(s, 'x2', { label: 'T1' }).label).toBe('T1');
    expect(addPerformer(s, 'x3').label).toBe('P1');
  });

  it('refuses duplicate or empty labels', () => {
    const s = sampleShow();
    expect(() => renamePerformer(s, 'B1', 'b2')).toThrow(RosterError);
    expect(() => renamePerformer(s, 'B1', '  ')).toThrow(RosterError);
    renamePerformer(s, 'B1', 'Tpt1');
    expect(s.performers[0]!.label).toBe('Tpt1');
  });

  it('moves a prop ID away from whoever held it', () => {
    const s = sampleShow();
    expect(setPropId(s, 'B2', 1)).toEqual({ takenFrom: 'B1' });
    expect(s.performers.find((p) => p.id === 'B1')!.propId).toBeNull();
    expect(() => setPropId(s, 'B2', 225)).toThrow(RosterError);
  });

  it('assigns props in order, skipping IDs others hold', () => {
    const s = sampleShow();
    addPerformer(s, 'n1', { label: 'X1' });
    addPerformer(s, 'n2', { label: 'X2' });
    addPerformer(s, 'n3', { label: 'X3' });
    // props 1-40 are taken by the sample roster
    expect(assignPropsInOrder(s, ['n1', 'n2', 'n3'], 39)).toEqual({ first: 41, last: 43 });
    // a selection can trade the props it already holds: B2 and B1 swap
    expect(assignPropsInOrder(s, ['B2', 'B1'], 1)).toEqual({ first: 1, last: 2 });
    expect(s.performers.find((p) => p.id === 'B1')!.propId).toBe(2);
    // IDs held by others are skipped: prop 3 is B3's
    expect(assignPropsInOrder(s, ['B1', 'B2'], 2)).toEqual({ first: 2, last: 44 });
    expect(rosterIssues(s).duplicateProps.size).toBe(0);
  });

  it('deletes everywhere the performer appears', () => {
    const s = sampleShow();
    deletePerformers(s, ['B1']);
    expect(s.performers.some((p) => p.id === 'B1')).toBe(false);
    expect(s.groups.every((g) => !g.performerIds.includes('B1'))).toBe(true);
    expect(s.drill.every((d) => !('B1' in d.positions))).toBe(true);
    expect(() => compileShow(s)).not.toThrow();
  });
});

describe('sections, groups, profiles', () => {
  it('builds groups from sections and refreshes existing ones', () => {
    const s = sampleShow();
    const sec = addSection(s, 'perc', 'Front Ensemble');
    s.performers[0]!.sectionId = sec.id;
    const r = groupsFromSections(s, () => 'g_new');
    expect(r).toEqual({ created: 1, updated: 4 });
    expect(s.groups.find((g) => g.name === 'Front Ensemble')!.performerIds).toEqual(['B1']);
    expect(s.groups.find((g) => g.name === 'Brass')!.performerIds).toHaveLength(15);
  });

  it('clears references when a section or profile is deleted', () => {
    const s = sampleShow();
    deleteSection(s, 'brass');
    expect(s.performers.filter((p) => p.sectionId === 'brass')).toHaveLength(0);
    deleteProfile(s, 'prof_guard');
    expect(s.performers.find((p) => p.id === 'G1')!.profileId).toBeNull();
    expect(rosterIssues(s).noProfile).toContain('G1');
  });

  it('will not delete a group a track lights', () => {
    const s = sampleShow();
    expect(() => deleteGroup(s, 'brass')).toThrow(/Brass/);
    const g = addGroup(s, 'g1', 'Brass');
    expect(g.name).toBe('Brass 2');
    setGroupMembers(s, 'g1', ['B1', 'B1', 'nobody']);
    expect(s.groups.at(-1)!.performerIds).toEqual(['B1']);
    deleteGroup(s, 'g1');
    expect(s.groups.some((x) => x.id === 'g1')).toBe(false);
  });

  it('validates profiles against firmware limits', () => {
    const s = sampleShow();
    const p = addProfile(s, 'p1', { name: 'Bell ring' });
    expect(p.name).toBe('Bell ring 2');
    expect(() => updateProfile(s, 'p1', { ledCount: 5000 })).toThrow(RosterError);
    expect(() => updateProfile(s, 'p1', { ledType: 9 })).toThrow(RosterError);
    updateProfile(s, 'p1', { ledCount: 120, colorOrder: 5, brightnessCap: 180.4 });
    expect(s.profiles.at(-1)).toMatchObject({ ledCount: 120, colorOrder: 5, brightnessCap: 180 });
  });

  it('sorts labels naturally', () => {
    expect(['B10', 'B2', 'A1', 'b1'].sort(compareLabels)).toEqual(['A1', 'b1', 'B2', 'B10']);
  });
});

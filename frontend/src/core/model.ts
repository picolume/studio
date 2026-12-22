/**
 * Show model, schema version 3.
 *
 * Time is stored in beats (counts), not milliseconds. One beat is one count of
 * the tempo map; beat 0 is the downbeat of measure 1. Converting to time goes
 * through the tempo map, so changing a tempo keeps every clip on its count.
 *
 * Everything in this folder is plain TypeScript with no DOM or React imports,
 * so it can be unit tested and reused by the desktop app, the web build and
 * future tools (CLI compiler, firmware simulator).
 */

/**
 * The version held in memory. Shows without plans are still written as format 2
 * so older Studio builds can open them. See serializeShow.
 */
export const SCHEMA_VERSION = 3 as const;

/** Counts from the start of the show. Fractions are allowed (half counts). */
export type Beat = number;
/** Color as #RRGGBB. */
export type Hex = string;
export type Id = string;

export interface TempoSegment {
  startBeat: Beat;
  bpm: number;
  beatsPerMeasure: number;
}

export interface RehearsalMark {
  id: Id;
  label: string;
  beat: Beat;
}

export const CUE_SLOTS = ['A', 'B', 'C', 'D'] as const;
export type CueSlot = (typeof CUE_SLOTS)[number];

export interface RoutePoint {
  x: number;
  y: number;
}
export interface PropDesign {
  points: RoutePoint[];
  /**
   * Where each light sits, when an installation map placed them. Null has no
   * drawn position. Without this, lights are spaced evenly along the points.
   */
  lights?: (RoutePoint | null)[];
  parts: { name: string; leds: number }[];
}

export interface HardwareProfile {
  design?: PropDesign;
  id: Id;
  name: string;
  ledCount: number;
  /** Chipset enum understood by firmware (0 = WS2812B). */
  ledType: number;
  /** Color order enum understood by firmware (0 = GRB). */
  colorOrder: number;
  /** 0-255. */
  brightnessCap: number;
}

export const LENGTH_UNITS = ['in', 'ft', 'cm', 'mm'] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

/** Millimeters as the audience sees the prop. x grows to the right and y grows up. */
export interface PlanCorner extends RoutePoint {
  /** Stays in place while other dimensions change. */
  fixed: boolean;
}
export interface PlanSection {
  /** Stays with the section while it is edited, so strips and lights can refer to it. */
  id: Id;
  name: string;
  /** Degrees turned along the section. Zero is straight. Positive turns left in travel order. */
  curve: number;
  /** The length along the section was entered or confirmed. Otherwise it is only drawn. */
  locked: boolean;
}
/** Section i runs from corner i to the next. A closed line has one more, back to the start. */
export interface PlanLine {
  kind: 'line';
  id: Id;
  closed: boolean;
  corners: PlanCorner[];
  sections: PlanSection[];
}
export interface PlanOval extends RoutePoint {
  kind: 'oval';
  id: Id;
  name: string;
  width: number;
  height: number;
  /** Degrees, counterclockwise from the audience. */
  rotation: number;
  /** Where the path starts, in degrees counterclockwise from the right side. */
  start: number;
  clockwise: boolean;
}
export type PlanPiece = PlanLine | PlanOval;
export interface PlanDrawing {
  /** Display only. Changing it never resizes the drawing. */
  unit: LengthUnit;
  pieces: PlanPiece[];
}

/** One section of a run. Reversed means the strip travels against the drawing direction. */
export interface PlanLeg {
  section: Id;
  reverse: boolean;
}
/** A length of strip or plain wire. Runs are listed in signal order. */
export interface PlanRun {
  id: Id;
  name: string;
  /** Dark lights use addresses but stay black in a show. A wire uses none. */
  use: 'show' | 'dark' | 'wire';
  /** Mounted on the back. It may still light during the show. */
  back: boolean;
  /** A first address somebody counted. Null follows the run before it. */
  first: number | null;
  /** Lights somebody counted. Null leaves the count to a prediction. */
  leds: number | null;
  /** Center to center in millimeters. Null spreads a known count evenly. */
  spacing: number | null;
  /** From the start of the path to the first center. */
  start: number;
  /** At least this much stays clear after the last center. */
  end: number;
  /** Empty when nobody has drawn where it goes. */
  path: PlanLeg[];
}
/** A light somebody found on the build. Measured from either end of a section. */
export interface PlanPin {
  address: number;
  section: Id;
  from: 'start' | 'end';
  at: number;
}
export interface PlanInstallation {
  runs: PlanRun[];
  pins: PlanPin[];
}

/** Consecutive lights in travel order. A start above the end travels toward lower numbers. */
export interface PlanStroke {
  from: number;
  to: number;
}
/** Lights somebody named to use again. Selections may overlap and never change wiring. */
export interface PlanSelection {
  id: Id;
  name: string;
  /** Separate stretches in the order a path visits them. */
  path: PlanStroke[];
  /** Somebody checked its first, middle and last lights on the real prop. */
  checked: boolean;
}

/** A prop drawn before installation. Null means nobody has confirmed the value. */
export interface PropPlan {
  id: Id;
  name: string;
  /** May be empty while planning. */
  drawing: PlanDrawing;
  installation: PlanInstallation;
  selections: PlanSelection[];
  ledCount: number | null;
  ledType: number | null;
  colorOrder: number | null;
  brightnessCap: number;
  /** Ordered from the data input. Empty until the count is known. */
  parts: PropDesign['parts'];
}

export interface Section {
  id: Id;
  name: string;
  color: Hex;
}

export interface Performer {
  id: Id;
  /** Drill label, e.g. "B12". */
  label: string;
  sectionId: Id | null;
  /** Receiver prop ID (1-224) carried by this performer, if any. */
  propId: number | null;
  profileId: Id | null;
}

export interface Group {
  id: Id;
  name: string;
  color: Hex;
  performerIds: Id[];
}

/** Field coordinates in yards: x from the left goal line (0-100), y from the front sideline (0-53.33). */
export interface FieldPoint {
  x: number;
  y: number;
}

export interface DrillSet {
  id: Id;
  label: string;
  /** Beat at which performers arrive at this set. */
  beat: Beat;
  /** Counts spent moving into this set, ending at `beat`. Ignored for the first set. */
  moveCounts: number;
  positions: Record<Id, FieldPoint>;
}

export interface Track {
  id: Id;
  name: string;
  groupId: Id;
  mute: boolean;
  solo: boolean;
  lock: boolean;
}

export type ParamValue = string | number | boolean;

export const curves = ['Linear', 'Smooth', 'Ease in', 'Ease out', 'Hold'] as const;
export interface LightKey {
  at: number;
  brightness: number;
  color: Hex;
  speed: number;
  width: number;
  curve: (typeof curves)[number];
}

export interface StripSegment {
  keys?: LightKey[];
  name: string;
  leds: number;
  effect: string;
  params: Record<string, ParamValue>;
}

export interface SequenceStep {
  keys?: LightKey[];
  effect: string;
  length: Beat;
  params: Record<string, ParamValue>;
  /** Ordered from the data input. All segments in a step share its time span. */
  segments?: StripSegment[];
}

/** A project template. Each placement owns independent copies of its steps. */
export interface LightSequence {
  id: Id;
  name: string;
  steps: SequenceStep[];
}

export interface Clip extends SequenceStep {
  id: Id;
  trackId: Id;
  start: Beat;
}

export interface AudioRef {
  /** Imported clips relative to the start of a single soundtrack. Originals remain in the archive. */
  segments?: { file: string; startMs: number; durationMs: number; volume: number }[];
  /** Archive entry name, e.g. "audio/mix-v3.wav". */
  file: string;
  name: string;
  /** Where beat 0 falls in the audio file. */
  offsetMs: number;
}

export interface Show {
  schemaVersion: typeof SCHEMA_VERSION;
  name: string;
  subtitle: string;
  lengthBeats: Beat;
  tempo: TempoSegment[];
  marks: RehearsalMark[];
  /** Remote cue buttons, each pointing at a rehearsal mark ID. */
  cues: Record<CueSlot, Id | null>;
  profiles: HardwareProfile[];
  /** Never assigned to performers or compiled. */
  plans: PropPlan[];
  /** Original Studio applied a profile even to addresses absent from the roster. */
  legacyDefaultProfileId?: Id;
  sections: Section[];
  performers: Performer[];
  groups: Group[];
  drill: DrillSet[];
  /** Index 0 is the top track, which wins wherever tracks overlap. */
  tracks: Track[];
  clips: Clip[];
  sequences?: LightSequence[];
  audio: AudioRef | null;
}

export const FIELD = { length: 100, width: 53.33 } as const;
export const MAX_PROP_ID = 224;

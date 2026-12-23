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
  /** The few points somebody drew or clicked, when the outline above is a smooth line through them. */
  knots?: (RoutePoint & { smooth?: boolean })[];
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
  /** Lights that stay black in every show, such as strip behind the frame. Counted from one. */
  dark?: LightRange[];
}
/** Consecutive lights, counted from one at the data input. High to low travels toward the input. */
export interface LightRange {
  from: number;
  to: number;
}

export const LENGTH_UNITS = ['in', 'ft', 'cm', 'mm'] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

/** Millimeters as the audience sees the prop. x grows to the right and y grows up. */
export interface PlanCorner extends RoutePoint {
  /** Stays in place while other dimensions change. */
  fixed: boolean;
  /** The line runs through here without a corner. A section with its own curve or length keeps it. */
  smooth?: boolean;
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

/** Real time, or counts that follow the tempo map. */
export interface EffectClock {
  value: number;
  unit: 'seconds' | 'counts';
}
export interface ColorStop {
  /** Percent of the way through the pattern. */
  at: number;
  color: Hex;
  /** May be empty. */
  name: string;
}
/**
 * A look drawn from its own controls instead of a receiver effect. Color, motion
 * and brightness are separate, so editing one leaves the others alone. Levels run
 * 0-255 and apply before the hardware profile's limit.
 */
export interface CustomEffect {
  name: string;
  /** Runs every clock from the start of the show instead of the clip, so a new clip does not restart it. */
  follows?: 'show';
  color: {
    stops: ColorStop[];
    /** What the stops are laid across. Head measures back from the moving light. */
    along: 'path' | 'height' | 'time' | 'head';
    /** 0 switches halfway between two stops. 100 blends the whole way. */
    softness: number;
    /** Moves softness to another value while the effect plays. Both times are measured on its clock. */
    soften?: { to: number; at: number; for: number; unit: EffectClock['unit'] };
    /** Lights in one pattern along a path. Null covers the path once. */
    size: number | null;
    /** The last color leads back to the first. */
    loop: boolean;
    /** One pass through the pattern. Null keeps colors still. */
    clock: EffectClock | null;
    backward: boolean;
  };
  /** A bright head with lights trailing behind it. Null lights the whole part. */
  motion: {
    /** One trip along every light. */
    clock: EffectClock;
    reverse: boolean;
    /** Lights at the head level. */
    head: number;
    /** Lights fading behind the head. */
    trail: number;
    fade: 'even' | 'fast' | 'slow';
    peak: number;
    /** The last trailing light. */
    tail: number;
    /** Every light the head and trail are not on. */
    rest: number;
    /** The path joins end to start, so the trail wraps from the first pass. */
    closed: boolean;
    /**
     * Travels as if the part had this many lights, so a run with fewer lights stays
     * level with a longer one beside it. The head and trail are measured on that run.
     */
    over?: number;
  } | null;
  /** Scales the whole part. Without a clock it stays at the high level. */
  brightness: { high: number; low: number; clock: EffectClock | null };
}

/** How a saved look was fitted to the lights it plays on. */
export interface LookFit {
  leds: number;
  /** Keep the time of one lap, or the time between lights. */
  lap: 'time' | 'step';
  /** Keep the head, trail and pattern in lights, or scale them with the part. */
  sizes: 'keep' | 'scale';
  /** Whether the light wraps from the end to the start. Absent follows the saved look. */
  closed?: boolean;
  /** Starts from the other end. */
  flip?: true;
}
/** The library effect a look was copied from. The copy is independent of it. */
export interface SavedLink {
  id: Id;
  /** Counts from one. */
  version: number;
  fit: LookFit;
}

/** A look a part changes to partway through its clip. Its motion starts then. */
export interface PartChange {
  /** After the clip starts. Seconds keep their time and counts follow the tempo. */
  at: EffectClock;
  effect: string;
  params: Record<string, ParamValue>;
  keys?: LightKey[];
  custom?: CustomEffect;
  saved?: SavedLink;
}
export interface StripSegment {
  later?: PartChange[];
  saved?: SavedLink;
  keys?: LightKey[];
  /** Present only when the effect is "custom". */
  custom?: CustomEffect;
  name: string;
  leds: number;
  effect: string;
  params: Record<string, ParamValue>;
}

/** How a layer joins what is below it on the same lights. */
export type LayerMode = 'replace' | 'mix' | 'scale' | 'add';
/** Another look over some of a clip's lights. */
export interface LightLayer {
  saved?: SavedLink;
  id: Id;
  name: string;
  /** In travel order. Empty covers the whole strip. */
  lights: LightRange[];
  mode: LayerMode;
  /** Percent. Replace ignores it. */
  amount: number;
  /** After the clip starts. The layer's own look starts here too. */
  at: number;
  /** Null lasts as long as the clip. */
  for: number | null;
  unit: EffectClock['unit'];
  /** Left out of the show without deleting it. */
  off?: true;
  effect: string;
  params: Record<string, ParamValue>;
  keys?: LightKey[];
  custom?: CustomEffect;
}
/** How a clip takes over from what was showing. Without one it cuts. */
export interface LightBlend {
  kind: 'cross' | 'black';
  length: EffectClock;
  /** Freezes the outgoing look on its last frame. Otherwise it keeps moving. */
  hold: boolean;
}

export interface SequenceStep {
  /** Listed from the bottom up, over the whole prop and every part. */
  layers?: LightLayer[];
  blend?: LightBlend;
  saved?: SavedLink;
  keys?: LightKey[];
  /** Present only when the effect is "custom". */
  custom?: CustomEffect;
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

export interface PaletteColor {
  color: Hex;
  /** May be empty. */
  name: string;
}
/** Kept in the project apart from the timeline. Saving again adds a version and keeps the others. */
export type SavedItem = { id: Id; name: string; note: string } & (
  | { kind: 'palette'; versions: { colors: PaletteColor[] }[] }
  /** Leds is the count each version was set up on. */
  | {
      kind: 'effect';
      versions: { leds: number; look: Pick<StripSegment, 'effect' | 'params' | 'keys' | 'custom'> }[];
    }
  | { kind: 'layered'; versions: { leds: number; step: SequenceStep }[] }
);

export interface Clip extends SequenceStep {
  id: Id;
  trackId: Id;
  start: Beat;
}

export interface AudioRef {
  /**
   * The pieces that make up the soundtrack, relative to its start: an imported mix, or a recording
   * with cuts or silences. Originals remain in the archive.
   */
  segments?: {
    file: string;
    startMs: number;
    durationMs: number;
    volume: number;
    /** Where in the file the piece begins. 0 when missing. */
    fromMs?: number;
  }[];
  /** Archive entry name, e.g. "audio/mix-v3.wav". */
  file: string;
  name: string;
  /** Where beat 0 falls in the audio file. */
  offsetMs: number;
}

/** One performance of the music, recognized by its contents rather than its file name. */
export interface Recording {
  id: string;
  name: string;
  durationMs: number;
}
/** A point somebody listens for. */
export interface Moment {
  id: Id;
  label: string;
  kind: 'hit' | 'start' | 'release' | 'end';
  /** What stays put when the tempo changes. */
  keeps: 'time' | 'count';
  /** Milliseconds into the recording when it keeps time, or a beat when it keeps its count. */
  at: number;
  /** The recording it was last checked against. */
  recording?: string;
  /** Studio suggested it and somebody accepted it. */
  suggested?: true;
}
/** A counted passage. It always follows its beats. */
export interface Phrase {
  id: Id;
  label: string;
  role?: string;
  start: Beat;
  end: Beat;
  /** What somebody watching should see. */
  brief?: string;
  /** How this show departs from the design it follows. */
  differs?: string;
  /** Somebody looked at that difference and accepted it. */
  agreed?: true;
}
export interface MusicMap {
  /** The performance this map was made from. */
  recording?: Recording;
  /** Where beat one falls, kept while no music is attached. */
  offsetMs?: number;
  moments: Moment[];
  phrases: Phrase[];
  /** Suggestions somebody turned down, in recording time. */
  rejected: { at: number; recording?: string }[];
}

/** What somebody saw on real props. Studio never writes one by itself. */
export interface Observation {
  id: Id;
  /** The day, as YYYY-MM-DD. */
  on: string;
  /** Code of the lighting file that was loaded, from the top of its run sheet. */
  lighting: string;
  result: 'good' | 'problem';
  /** The passage, as it was called then. */
  where?: string;
  note: string;
  /** Which props, where and under what conditions. */
  setup?: string;
  /** What to try or check next. */
  next?: string;
  by?: string;
  /** Somebody saw the problem gone. */
  solved?: true;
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
  library?: SavedItem[];
  audio: AudioRef | null;
  music?: MusicMap;
  observations?: Observation[];
}

export const FIELD = { length: 100, width: 53.33 } as const;
export const MAX_PROP_ID = 224;

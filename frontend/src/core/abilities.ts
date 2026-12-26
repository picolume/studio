import { animations } from './animation';
import { EFFECTS } from './effects';
import { lightAbilities } from './lightAbilities';
import type { Kind } from './planning';
import { propAbilities } from './propAbilities';
import { routes } from './props';
import { showAbilities } from './showAbilities';
import { shapes } from './studio';

/**
 * The one list of what AI can suggest. The chat in Studio and AI apps outside it are both
 * told from here, so neither can fall behind the other. `npm run abilities` writes the
 * outside half into the helper, and a test fails when that was forgotten.
 */
export interface Told {
  op: string;
  about: string;
}
/** Shared by the single-effect designer, chat and outside apps. */
export const designControls =
  'A design has three sections. Leave out any control to get the value in brackets. All levels are 0 to 255, not percent. A clock is {"value":4,"unit":"counts"} or "seconds", from 0.05 to 3600.\ncolor: stops, 1 to 16 of {"at":0 to 100,"color":"#RRGGBB"} in rising order. along, what the stops are spread over: path [path], height, time, or head, which measures back from the moving light. softness 0 for hard edges to 100 for a full blend [100]. size, lights in one pattern, or null for the whole path [null]. loop, true to lead the last color back to the first [false]. clock, one pass through the colors, or null to keep them still [null]. along time needs a clock. backward [false]. soften is optional: {"to":0,"at":4,"for":2,"unit":"counts"} changes softness while it plays.\nmotion: null lights every light at once [null]. Otherwise clock, one trip along the strip [4 counts]. head, lights at full level [1]. trail, lights fading behind it [9]. fade even, fast or slow [even]. peak, the level of the head [255]. tail, the level at the end of the trail [57]. rest, the level of every other light [12]. reverse [false]. closed, true when the strip joins into a loop [false]. over is optional: it moves as if the strip had that many lights, to stay level with a longer one.\nbrightness: high [255], low [the same as high] and clock [null]. With a clock it pulses between low and high.\n"follows":"show" in a design keeps it in step from the start of the show instead of each clip.';

/** The actions that came first. Their checks and changes are in proposals.ts. */
const everyday: Told[] = [
  {
    op: 'lighting',
    about:
      '{"op":"lighting","track":"‹track›","start":48,"steps":[{"length":12,"effect":"chase","color":"#0077FF"},{"length":4,"effect":"solid","color":"#FFD700"}],"repeats":1,"saveAs":"Blue and gold"} replaces what that track had in that range. Lengths are beats, at least 0.125. repeats and saveAs are optional. saveAs keeps the steps as a sequence to place again.\nA step takes only the controls listed for its effect: color and color2 as #RRGGBB, speed 0.05 to 5, width 0.05 to 1, reverse true or false, direction lr, rl, fb or co. Strip effects also take animation: ' +
      animations.join(', ') +
      '. Or give "keys" for your own, 2 to 16 of {"at":0,"brightness":80,"color":"#112233","speed":1,"width":0.25,"curve":"Smooth"} with at rising from 0 to 100 percent of the clip. Every key needs every field. Curves: Linear, Smooth, Ease in, Ease out, Hold.\nA split strip uses {"length":4,"parts":[{"name":"Left","leds":82,"effect":"solid","color":"#FFFFFF"},{"name":"Right","leds":82,"effect":"rainbow"}]} with every light of the prop covered, from the data input. Use strip effects in parts, and the same sizes in every step. Lights that a prop keeps dark must be solid #000000.\n"as":"flash" names the new clip, for one step without repeats. Later actions in the same draft can use that name in place of a clip.',
  },
  {
    op: 'relight',
    about:
      '{"op":"relight","clip":"‹clip›","light":{"effect":"solid","color":"#FFEEBB"}} replaces a clip’s look and keeps its timing, layers and blend. For a split clip add "part":1 to change only its first part. That changes the look the part starts with, not its later ones.',
  },
  {
    op: 'clip',
    about:
      '{"op":"clip","clip":"‹clip›","start":2,"length":4} moves or resizes a clip and keeps everything it plays. Give start, length or both, in beats. Add "track":"‹track›" to move it to another track. It can overlap another clip, as when somebody drags it. The later one wins.',
  },
  {
    op: 'place',
    about:
      '{"op":"place","sequence":"‹sequence›","track":"‹track›","start":32,"repeats":1} places a saved sequence.',
  },
  {
    op: 'placeEffect',
    about:
      '{"op":"placeEffect","effect":"‹effect›","track":"‹track›","start":8,"length":16} places a saved effect. It replaces what that track had in that range. length, repeats and as are optional.',
  },
  {
    op: 'newEffect',
    about:
      '{"op":"newEffect","name":"Comet","design":{"color":{"stops":[{"at":0,"color":"#FFFFFF"},{"at":100,"color":"#0044FF"}],"along":"head"},"motion":{"clock":{"value":4,"unit":"counts"},"head":3,"trail":24,"fade":"slow","peak":255,"tail":0,"rest":0},"brightness":{"high":255,"low":255,"clock":null}}} saves a custom effect in this show. It places nothing. "keep":true also adds it to My effects on this computer, for every show. Only use it if the user wants that.\n' +
      designControls +
      '\nA lighting step, a part, a layer, a later look or relight can take a design directly, as {"length":8,"effect":"custom","design":{...}} or "light":{"effect":"custom","design":{...}}. To change a custom effect on the timeline, read its design, edit it and relight the clip with the whole design. Say what is lost when you replace one with something else. Custom effects need receiver firmware 0.4.0 or later.',
  },
  {
    op: 'group',
    about: '{"op":"group","name":"Leads","performers":["‹person›"]} makes a group, which a track can light.',
  },
  {
    op: 'track',
    about:
      '{"op":"track","name":"Accent","group":"‹group›"} adds a track above every other. Where it has lighting it covers the tracks below for its group.',
  },
  {
    op: 'formation',
    about:
      '{"op":"formation","beat":40,"shape":"Chevron","name":"Turn","counts":8} adds or replaces a formation. Shapes: ' +
      [...shapes, 'Snapshot'].join(', ') +
      '. Snapshot keeps where people are. name and counts are optional.',
  },
  {
    op: 'move',
    about:
      '{"op":"move","beat":16,"counts":4} sets how long the move into an existing formation takes. Use counts or seconds.',
  },
  {
    op: 'position',
    about:
      '{"op":"position","beat":16,"performer":"‹person›","x":32,"y":20} places one performer, in yards, x 0 to 100 and y 0 to 53.33.',
  },
  {
    op: 'marker',
    about:
      '{"op":"marker","beat":8,"name":"Chorus","cue":"B"} adds a marker. cue is optional and moves that remote button, A to D.',
  },
  {
    op: 'editMarker',
    about:
      '{"op":"editMarker","marker":"‹mark›","name":"Turn","beat":17} renames or moves a marker, or both. It keeps its remote cue.',
  },
  {
    op: 'tempo',
    about: '{"op":"tempo","beat":0,"bpm":124,"meter":4} sets the tempo from a beat on. meter is optional.',
  },
  { op: 'extend', about: '{"op":"extend","length":128} makes a show longer, in beats.' },
  {
    op: 'shorten',
    about:
      '{"op":"shorten","length":48} makes a show shorter. Nothing is deleted. Clips stop at the new end, and clips, markers and formations after it stay in the project but never play. You cannot add or cut time in the middle of a show, because that can cut the music too. A person does it with Insert or remove time in the project menu.',
  },
  {
    op: 'layout',
    about:
      '{"op":"layout","profile":"‹prop›","route":"Wings","parts":[{"name":"Left","leds":82},{"name":"Right","leds":82}]} names the parts of a prop and keeps its lights. They add up to its lights. route is optional: ' +
      Object.keys(routes).join(', ') +
      '. Use editProp for its own shape or anything else about it.',
  },
  {
    op: 'newShow',
    about:
      '{"op":"newShow","name":"Fall show","performers":24,"sections":3,"bpm":120,"beats":256,"prop":{"name":"Hoop","leds":120}} starts a new show in place of the open one. Only when the user asks for a new show or project. It must come first, and later actions build the new show. Give beats or seconds for its length. performers is 1 to 224. sections 1 to 16, bpm and prop are optional. prop takes what the prop action takes, except who gets it, and everyone carries it. Without it everyone has a plain strip of 164 lights, so ask the user what their props are. Prop IDs run from 1 in order.',
  },
];
const byArea: [string, Told[]][] = [
  ['Lighting', [...everyday.slice(0, 6), ...lightAbilities]],
  ['Props', [everyday.find((t) => t.op === 'layout')!, ...propAbilities]],
  [
    'People, tracks, drill, music and the show',
    [...everyday.slice(6).filter((t) => t.op !== 'layout'), ...showAbilities],
  ],
];
export const abilities: Told[] = byArea.flatMap(([, all]) => all);

/** How each AI points at something that is already there. */
type Words = Record<Kind, string>;
/** Outside apps only get refs, because saved IDs can contain names. */
export const refWords: Words = {
  track: 'track1',
  clip: 'clip1',
  group: 'group1',
  person: 'person1',
  prop: 'prop1',
  set: 'set1',
  mark: 'mark1',
  effect: 'effect1',
  section: 'section1',
  sequence: 'sequence1',
  palette: 'palette1',
  plan: 'plan1',
  phrase: 'phrase1',
  moment: 'moment1',
};
/** The chat has the show in front of it. */
export const nameWords: Words = {
  track: 'All props',
  clip: 'clip id',
  group: 'Leads',
  person: 'P01',
  prop: 'Standard strip',
  set: 'Trios',
  mark: 'Intro',
  effect: 'Comet',
  section: 'All props',
  sequence: 'Blue and gold',
  palette: 'Fall',
  plan: 'Tall arch',
  phrase: 'Verse 1',
  moment: 'Big hit',
};
export const tell = ({ about }: Told, words: Words) =>
  about.replace(/‹(\w+)›/g, (_, kind: string) => {
    const word = words[kind as Kind];
    if (!word) throw Error('No word for ' + kind);
    return word;
  });
/** Everything, for an AI that gets one message and cannot ask for more. */
export const tellAll = (words: Words) =>
  byArea.map(([area, all]) => area + ':\n' + all.map((t) => tell(t, words)).join('\n')).join('\n');

/** Enough to choose an action by. An app reads the ones it wants with topic actions. */
const summary = byArea.map(([area, all]) => area + ': ' + all.map((t) => t.op).join(', ')).join('. ');
const inFull = ['lighting', 'relight', 'clip', 'group', 'track', 'marker'];
export const proposeHelp =
  'Actions run in order and succeed or fail together. Name existing things by the refs that studio_inspect gave for this revision, never by name. Name something new by the name the draft gave it. Beats start at 0. Leave out options you do not use. Never guess facts about a real prop. Ask the user.\n' +
  summary +
  '.\nBefore you use an action that is not described below, read it with studio_inspect, topic actions and refs such as ["prop","layer"]. Every one has an example there. newEffect also explains custom effects.\n' +
  abilities
    .filter((t) => inFull.includes(t.op))
    .map((t) => tell(t, refWords))
    .join('\n');
export const allOps = abilities.map((t) => t.op);

/** The built-in effects, as short as they can be said. */
export const effectList = () =>
  JSON.stringify(
    Object.values(EFFECTS)
      .filter((e) => e.kind !== 'design')
      .map((e) => [e.id, e.kind, e.params, e.description]),
  );

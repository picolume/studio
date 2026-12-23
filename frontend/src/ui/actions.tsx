import type { ReactNode } from 'react';
import {
  AudioLines,
  BookOpen,
  BoxSelect,
  ClipboardList,
  ClipboardPaste,
  Clapperboard,
  Copy,
  CopyPlus,
  Download,
  FileAudio,
  FileInput,
  FilePlus,
  Flag,
  FolderOpen,
  Grid3x3,
  Handshake,
  HardDrive,
  History,
  Info,
  Keyboard,
  Layers,
  Lightbulb,
  ListChecks,
  Maximize,
  Music,
  Play,
  Plus,
  Presentation,
  RadioTower,
  Redo2,
  Repeat,
  Save,
  ScanLine,
  Scissors,
  Search,
  Settings2,
  Shapes,
  SkipBack,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  Undo2,
  UnfoldHorizontal,
  Usb,
  Users,
  Video,
  Volume2,
} from 'lucide-react';
import { getBackend } from '../platform/backend';
import { toggleMute } from '../state/audio';
import * as cmd from '../state/commands';
import { openPropsPanel } from '../state/devices';
import { aiWindow } from './AIHelp';
import { openDrillImport } from './DrillImport';
import { openDesigner } from './PropDesigner';
import { openRoster } from './RosterEditor';
import { openTime } from './ShowTime';
import {
  canPaste,
  copy,
  cut,
  dialog,
  get,
  guard,
  mode,
  newMark,
  openNewDrillSet,
  paste,
  seek,
  selectAll,
  sortedMarks,
  space,
  split,
  useSpace,
} from './session';

/** Everything Studio can do from its menus. The project menu and the command list both read this. */
export interface Action {
  name: string;
  group: string;
  icon: ReactNode;
  run: () => unknown;
  keys?: string;
  /** Not possible now. */
  off?: () => boolean;
  /** Other words somebody may type to find it. */
  words?: string;
}

export function openShow() {
  guard(() => {
    mode('Sequence');
    void cmd.openProject().then((imported) => {
      if (imported) dialog('importReport');
    });
  });
}
const example = (sample: 'field' | 'test' | 'band') => () =>
  guard(() => {
    mode('Sequence');
    void cmd.newSampleShow(sample);
  });
const clips = () => get().selection.clipIds.length > 0;
const sequence = () => useSpace.getState().mode === 'Sequence';
const noClips = () => !clips() || !sequence();

/** The two columns of the project menu. */
export const projectMenu: { group: string; actions: Omit<Action, 'group'>[] }[][] = [
  [
    {
      group: 'File',
      actions: [
        { name: 'New show', icon: <FilePlus />, run: () => guard(() => dialog('new')), words: 'create' },
        { name: 'Open show', icon: <FolderOpen />, keys: 'Ctrl O', run: openShow, words: 'load file lum' },
        {
          name: 'Recent & recovery',
          icon: <History />,
          run: () => dialog('recovery'),
          words: 'restore backup autosave lost and',
        },
        { name: 'Save', icon: <Save />, keys: 'Ctrl S', run: () => cmd.saveProject() },
        { name: 'Save as…', icon: <HardDrive />, keys: 'Ctrl Shift S', run: () => cmd.saveProject(true) },
        {
          name: 'Export video',
          icon: <Clapperboard />,
          run: () => dialog('video'),
          words: 'mp4 movie share record film youtube',
        },
      ],
    },
    {
      group: 'Show',
      actions: [
        {
          name: 'Show settings',
          icon: <Settings2 />,
          run: () => dialog('project'),
          words: 'tempo bpm length markers cues name',
        },
        { name: 'Soundtrack', icon: <Music />, run: () => dialog('music'), words: 'audio song align phrases' },
        {
          name: 'Roster & hardware',
          icon: <Users />,
          run: () => openRoster(),
          words: 'performers groups sections props led brightness and',
        },
        {
          name: 'Insert or remove time',
          icon: <UnfoldHorizontal />,
          run: () => openTime(),
          words: 'measures counts add delete cut shorten longer pause ripple gap',
        },
        { name: 'Prop designer', icon: <Shapes />, run: () => openDesigner(), words: 'strip shape plan' },
        { name: 'Import drill', icon: <FileInput />, run: openDrillImport, words: 'coordinates sheets' },
        {
          name: 'Import report',
          icon: <FileInput />,
          off: () => !get().importNotes.length,
          run: () => dialog('importReport'),
        },
      ],
    },
  ],
  [
    {
      group: 'Rehearsal',
      actions: [
        { name: 'Rehearsal briefing', icon: <ClipboardList />, run: () => dialog('briefing'), words: 'finale' },
        { name: 'Show review', icon: <ListChecks />, run: () => dialog('review'), words: 'check problems' },
        { name: 'Practice the remote', icon: <RadioTower />, run: () => dialog('remote'), words: 'cues buttons' },
        { name: 'Handoff', icon: <Handshake />, run: () => dialog('handoff'), words: 'compare notes field' },
      ],
    },
    {
      group: 'Examples',
      actions: [
        { name: '18-prop starter', icon: <Shapes />, run: example('field'), words: 'field lights example' },
        { name: '18-prop light check', icon: <Lightbulb />, run: example('test'), words: 'test example' },
        { name: 'Full band demo', icon: <FileAudio />, run: example('band'), words: 'afterglow example' },
      ],
    },
    {
      group: 'Studio',
      actions: [
        {
          name: 'Find a command',
          icon: <Search />,
          keys: 'Ctrl K',
          run: () => dialog('commands'),
        },
        {
          name: 'Preferences',
          icon: <SlidersHorizontal />,
          keys: 'Ctrl ,',
          run: () => dialog('preferences'),
          words: 'options settings start snap volume updates',
        },
        { name: 'Studio guide', icon: <BookOpen />, run: () => dialog('manual'), words: 'help manual' },
        { name: 'Shortcuts', icon: <Keyboard />, keys: '?', run: () => dialog('shortcuts'), words: 'keys help' },
        { name: 'About Studio', icon: <Info />, run: () => dialog('about'), words: 'version update log' },
      ],
    },
  ],
];

const flip = (key: 'grid' | 'labels' | 'propGlow' | 'expanded') => () => space((s) => ({ [key]: !s[key] }));

const others: Action[] = [
  {
    name: 'Export',
    group: 'File',
    icon: <Download />,
    keys: 'Ctrl E',
    run: () => dialog('export'),
    words: 'bin zip',
  },
  {
    name: 'Receivers',
    group: 'Show',
    icon: <Usb />,
    run: () => openPropsPanel(true),
    words: 'upload usb load props',
  },
  { name: 'Play or pause', group: 'Play', icon: <Play />, keys: 'Space', run: cmd.togglePlay, words: 'stop' },
  { name: 'Go to start', group: 'Play', icon: <SkipBack />, keys: 'Home', run: () => seek(0) },
  { name: 'Loop section', group: 'Play', icon: <Repeat />, keys: 'Ctrl L', run: cmd.toggleLoop, words: 'repeat' },
  {
    name: 'Loop selected clips',
    group: 'Play',
    icon: <Repeat />,
    off: noClips,
    run: cmd.loopSelection,
    words: 'repeat',
  },
  { name: 'Mute or unmute music', group: 'Play', icon: <Volume2 />, run: toggleMute, words: 'sound volume' },
  { name: 'Undo', group: 'Edit', icon: <Undo2 />, keys: 'Ctrl Z', off: () => !get().past.length, run: cmd.undo },
  { name: 'Redo', group: 'Edit', icon: <Redo2 />, keys: 'Ctrl Y', off: () => !get().future.length, run: cmd.redo },
  {
    name: 'Select all',
    group: 'Edit',
    icon: <BoxSelect />,
    keys: 'Ctrl A',
    off: () => useSpace.getState().mode === 'Rehearse',
    run: selectAll,
    words: 'clips everyone performers',
  },
  { name: 'Cut clips', group: 'Edit', icon: <Scissors />, keys: 'Ctrl X', off: noClips, run: cut },
  { name: 'Copy clips', group: 'Edit', icon: <Copy />, keys: 'Ctrl C', off: noClips, run: copy },
  {
    name: 'Paste at playhead',
    group: 'Edit',
    icon: <ClipboardPaste />,
    keys: 'Ctrl V',
    off: () => !canPaste() || !sequence(),
    run: paste,
  },
  {
    name: 'Duplicate clips',
    group: 'Edit',
    icon: <CopyPlus />,
    keys: 'Ctrl D',
    off: noClips,
    run: cmd.duplicateSelection,
  },
  {
    name: 'Split at playhead',
    group: 'Edit',
    icon: <Scissors />,
    keys: 'S',
    off: noClips,
    run: split,
    words: 'cut in two',
  },
  {
    name: 'Delete clips',
    group: 'Edit',
    icon: <Trash2 />,
    keys: 'Delete',
    off: noClips,
    run: cmd.deleteSelection,
    words: 'remove',
  },
  { name: 'Add marker', group: 'Edit', icon: <Flag />, keys: 'M', run: newMark, words: 'cue mark' },
  {
    name: 'Add track',
    group: 'Edit',
    icon: <Plus />,
    run: () => {
      if (!sequence()) mode('Sequence');
      cmd.addTrack();
      space({ tab: 'Inspector' });
    },
  },
  {
    name: 'Add an effect',
    group: 'Edit',
    icon: <Sparkles />,
    run: () => {
      if (!sequence()) mode('Sequence');
      space({ tab: 'Effects' });
    },
    words: 'library clip',
  },
  {
    name: 'Add drill set',
    group: 'Edit',
    icon: <Shapes />,
    run: () => {
      mode('Formation');
      openNewDrillSet();
    },
    words: 'formation',
  },
  { name: 'Sequence', group: 'View', icon: <AudioLines />, run: () => mode('Sequence'), words: 'timeline lights' },
  { name: 'Formation', group: 'View', icon: <Shapes />, run: () => mode('Formation'), words: 'drill positions' },
  { name: 'Rehearse', group: 'View', icon: <Presentation />, run: () => mode('Rehearse'), words: 'cues' },
  {
    name: 'Full view',
    group: 'View',
    icon: <Maximize />,
    keys: 'F',
    run: flip('expanded'),
    words: 'expand field',
  },
  { name: 'Stadium camera', group: 'View', icon: <Video />, run: () => space({ camera: 'Stadium' }) },
  { name: 'Overhead camera', group: 'View', icon: <Layers />, run: () => space({ camera: 'Overhead' }) },
  {
    name: 'LED strips',
    group: 'View',
    icon: <ScanLine />,
    run: () => space({ camera: 'Strips' }),
    words: 'camera',
  },
  { name: 'Show or hide field markings', group: 'View', icon: <Grid3x3 />, run: flip('grid'), words: 'grid yard' },
  { name: 'Show or hide performer labels', group: 'View', icon: <Tags />, run: flip('labels'), words: 'names' },
  { name: 'Show or hide prop glow', group: 'View', icon: <Sun />, run: flip('propGlow') },
];

/** Every command, and a way to each marker of the open show. */
export function allActions(): Action[] {
  const { access, assistant, kind } = getBackend();
  return [
    ...projectMenu
      .flat()
      .flatMap((g) => g.actions.map((a) => ({ ...a, group: g.group })))
      .filter((a) => a.name !== 'Find a command'),
    ...others,
    ...(access || assistant || kind === 'web'
      ? [
          {
            name: 'AI help',
            group: 'Studio',
            icon: <Sparkles />,
            run: () => {
              cmd.setPlaying(false);
              dialog(aiWindow());
            },
            words: 'assistant chat',
          },
        ]
      : []),
    ...sortedMarks().map((m) => ({
      name: 'Go to ' + m.label,
      group: 'Markers',
      icon: <Flag />,
      run: () => seek(m.beat),
      words: 'marker jump',
    })),
  ];
}

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
/** Every typed word must begin a word of the command. Names count before other words. */
export function findActions(actions: Action[], text: string): Action[] {
  const typed = plain(text).split(/\s+/).filter(Boolean);
  const words = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u);
  const scored = actions.flatMap((action, order) => {
    const name = words(action.name),
      rest = words(action.group + ' ' + (action.words ?? ''));
    let score = 0;
    for (const word of typed) {
      const at = name.findIndex((w) => w.startsWith(word));
      if (at >= 0) score += at ? 1 : 0;
      else if (rest.some((w) => w.startsWith(word))) score += 4;
      else return [];
    }
    return [{ action, order, score: score + (action.off?.() ? 100 : 0) }];
  });
  return scored.sort((a, b) => a.score - b.score || a.order - b.order).map((s) => s.action);
}

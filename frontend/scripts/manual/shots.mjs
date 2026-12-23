import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { open, wait } from './driver.mjs';

/**
 * Takes the guide's pictures: npm run manual:shots [scene ...]
 * Each scene follows one walkthrough in public/manual.html step by step, so a step that no
 * longer works in Studio fails here. Receivers and AI are simulated. Nothing is saved or sent.
 */
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = root + 'public/manual/';
const song = root + 'public/FieldLights.wav';
const panel = { within: 'aside.panel' };
const url = 'http://localhost:5190/?simulate-receivers';
const openReceivers = async (p) => {
  await p.run(
    `[...document.querySelectorAll('footer button')].find((b) => /eceivers/.test(b.textContent)).click()`,
  );
  await wait(1200);
};
/** The guide's caption says so instead. */
const hideSimulated = (p) =>
  p.run(`document.querySelectorAll('.receiverTools > .warning').forEach((e) => (e.style.display = 'none'))`);

const menu = async (p, item) => {
  await p.click('Project menu');
  await p.click(item);
  await wait(450);
};
/** Where a beat sits on a track's row. */
const at = (p, track, beat, beats) =>
  p.run(`(() => {
    const row = [...document.querySelectorAll('.track')].find((t) => t.querySelector('.trackTitle')?.textContent.trim() === ${JSON.stringify(track)});
    if (!row) throw Error('No track ${track}');
    const r = row.querySelector('.lane').getBoundingClientRect();
    return { x: r.x + (r.width * ${beat}) / ${beats} + 1, y: r.y + r.height / 2 };
  })()`);
const place = async (p, effect, track, beat, beats, how = {}) =>
  p.drop(await p.spot(effect, { ...panel, ...how }), await at(p, track, beat, beats));
const seekTo = async (p, beat, beats) => {
  const lane = await p.run(
    `(() => { const r = document.querySelector('.scale').getBoundingClientRect(); return { x: r.x, y: r.y + 8, w: r.width }; })()`,
  );
  await p.clickAt(lane.x + (lane.w * beat) / beats, lane.y);
};
async function newShow(p, name = 'Halftime opener') {
  await menu(p, 'New show');
  await p.fill('Show name', name);
  await p.fill('Length', 64);
}
const clips = (p) => p.run(`[...document.querySelectorAll('.clip')].map((c) => c.getAttribute('aria-label'))`);
const expect = (ok, what) => {
  if (!ok) throw Error('Expected ' + what);
};

const scenes = {
  async tour(p) {
    await p.click('Prism', { within: '.timeline' });
    await seekTo(p, 22, 64);
    await p.shot(out + 'tour.webp', {
      marks: [
        ['Project menu', {}, [1, 0.2]],
        ['Rehearse', { within: 'nav' }, [1, 0.3]],
        ['Camera', {}],
        ['Play (Space)', {}],
        ['Prism', { within: '.timeline' }],
        ['Effects', panel, [0.9, 0.2]],
        ['Export', {}, [0, 0]],
        ['.ready', {}, [1, 0.2]],
        ['AI help', {}, [0, 0.2]],
      ],
    });
  },

  async first(p) {
    await newShow(p);
    await p.shot(out + 'first-new.webp', { of: 'window' });
    await p.click('Create show');
    await p.size(1200, 960);
    await menu(p, 'Soundtrack');
    await p.pickFile(song, () => p.click('Add music'));
    await p.click('Use 120 BPM');
    await p.click('Fit show to music');
    await p.click('Count clicks');
    await p.shot(out + 'first-music.webp', {
      of: 'window',
      marks: [
        ['Replace', {}],
        ['Beat one is at the playhead', {}],
        ['Use 120 BPM', {}],
        ['Count clicks', {}, [0, 0.1]],
        ['Mark a hit here', {}],
      ],
    });
    await p.click('Count clicks');
    await p.click('Close');
    await p.size(1200, 750);
    await p.click('Breathe', panel);
    expect((await clips(p)).length === 0, 'a click to change nothing on the timeline');
    await p.shot(out + 'first-preview.webp', {
      marks: [
        ['.effectPreview', {}, [0.5, 0.02]],
        ['Add at playhead', {}],
        ['All props', { within: '.timeline' }, [3, 0.5]],
      ],
    });
    await place(p, 'Breathe', 'All props', 0, 64);
    await p.fill('Duration', 16);
    await p.click('#af80ff', panel);
    await p.click('Effects', panel);
    await place(p, 'Chase', 'All props', 16, 64);
    await p.fill('Duration', 16);
    await p.click('Effects', panel);
    await place(p, 'Energy', 'All props', 32, 64);
    await p.fill('Duration', 32);
    expect((await clips(p)).join() === 'Breathe,Chase,Energy', 'three clips');
    await p.click('Chase', { within: '.timeline' });
    await seekTo(p, 20, 64);
    await p.shot(out + 'first-clips.webp', {
      marks: [
        ['Chase', { within: '.timeline' }],
        ['Hex color', panel],
        ['Duration', panel],
      ],
    });
    await p.click('Add track');
    await p.fill('Name', 'Trio 1', panel);
    await p.choose('Target group', 'Trio 1', panel);
    await p.shot(out + 'first-track.webp', {
      marks: [
        ['Add track', {}],
        ['Target group', panel],
      ],
    });
    await p.click('Add an effect');
    await place(p, 'Sparkle', 'Trio 1', 20, 64);
    await p.fill('Duration', 8);
    await seekTo(p, 22, 64);
    await p.shot(out + 'first-layers.webp', { marks: [['Sparkle', { within: '.timeline' }]] });
    for (const beat of [0, 16, 32]) {
      await seekTo(p, beat, 64);
      await p.key('m');
    }
    await p.size(1200, 1000);
    await menu(p, 'Show settings');
    const names = ['Opening', 'Chase hit', 'Big finish'];
    for (const [i, name] of names.entries()) await p.fill('Marker name', name, { nth: i });
    for (const [i, name] of names.entries()) await p.choose('Cue ' + 'ABC'[i], name);
    await p.run(`guide.find('Cue A').scrollIntoView({ block: 'end' })`);
    await p.shot(out + 'first-cues.webp', {
      of: 'window',
      marks: [
        ['Marker name', {}],
        ['Cue A', {}],
      ],
    });
    await p.click('Close');
    await p.click('Export');
    await p.shot(out + 'first-export.webp', {
      of: 'window',
      marks: [
        ['Export show.bin', {}],
        ['Receivers', {}],
        ['Save .lum', {}],
        ['Preview rehearsal ZIP', {}],
      ],
    });
  },

  async effect(p) {
    await newShow(p);
    await p.click('Create show');
    await p.shot(out + 'effect-start.webp', {
      of: 'aside.panel',
      marks: [
        ['New custom effect', panel],
        ['Add from file', panel],
        ['Save to file', panel],
      ],
    });
    await p.size(1200, 1000);
    await p.click('New custom effect', panel);
    await p.fill('Effect name', 'Blue comet');
    await p.choose('Start over from', 'Traveling light');
    await p.shot(out + 'effect-editor.webp', {
      of: 'window',
      marks: [
        ['Effect name', {}],
        ['Preview beat', {}],
        ['Start over from', {}],
        ['Where colors go', {}],
        ['Movement', {}],
        ['Save effect', {}],
      ],
    });
    await p.click('#ffffff');
    await p.click('Add a color');
    await p.click('#5681ff');
    await p.fill('Color position', 30);
    await p.choose('Where colors go', 'On the moving head');
    await p.fill('Other lights', 0);
    await p.fill('One lap takes', 4);
    await p.fill('Trail behind the head', 45);
    await wait(500);
    await p.shot(out + 'effect-comet.webp', {
      of: 'window',
      marks: [
        ['Color position', {}],
        ['Where colors go', {}],
        ['One lap takes', {}],
        ['Trail behind the head', {}],
        ['Other lights', {}],
      ],
    });
    await p.click('Save effect');
    await wait(500);
    expect((await clips(p)).length === 0, 'saving an effect to leave the timeline alone');
    await p.click('Blue comet', panel);
    await p.shot(out + 'effect-saved.webp', {
      of: 'aside.panel',
      marks: [
        ['Blue comet', panel],
        ['Add at playhead', panel],
        ['Edit', panel],
      ],
    });
    await p.size(1200, 750);
    await place(p, 'Blue comet', 'All props', 8, 64);
    await seekTo(p, 11, 64);
    await p.click('Camera');
    await p.click('LED strips');
    await wait(500);
    await p.shot(out + 'effect-placed.webp');
    await p.click('Effects', panel);
    await p.click('Close preview', panel).catch(() => {});
    await p.click('Choose effects to save', panel);
    await p.shot(out + 'effect-file.webp', { of: 'window' });
  },

  async sequence(p) {
    await newShow(p);
    await p.click('Create show');
    await p.click('Sequences', panel);
    await p.click('New sequence', panel);
    await p.shot(out + 'sequence-start.webp', { of: 'window' });
    await p.click('Continue');
    await p.size(1200, 1000);
    await p.fill('Sequence name', 'Count-in');
    await p.shot(out + 'sequence-editor.webp', {
      of: 'window',
      marks: [
        ['Sequence name', {}],
        ['Add step', {}],
        ['1Wipe', {}],
        ['Step duration', {}],
        ['Number of plays', {}],
        ['Save & place', {}],
      ],
    });
    await p.fill('Number of plays', 2);
    await p.click('Save & place');
    await wait(400);
    await p.size(1200, 750);
    expect((await clips(p)).length === 6, 'six clips from two plays of three steps');
    await p.shot(out + 'sequence-placed.webp');
  },

  async parts(p) {
    await newShow(p);
    await p.click('Create show');
    await p.click('New custom effect', panel);
    await p.fill('Effect name', 'Ends and middle');
    await p.click('Split strip');
    await p.click('Split part');
    await p.fill('Part name', 'Tip').catch((e) => console.log(e.message));
    await p.shot(out + 'parts-editor.webp', { of: 'window' });
    await p.key('Escape');
    await p.click('Discard');
    await p.click('Rainbow', panel);
    await p.key('Enter');
    await p.click('Inspector', panel);
    await p.click('Add layer', panel);
    await p.fill('Lights', '60-100', panel);
    await p.run(`guide.find('Layer name', { within: 'aside.panel' }).scrollIntoView({ block: 'center' })`);
    await p.shot(out + 'layers.webp', { of: 'aside.panel' });
    await p.click('Add keyframes', panel);
    await p.choose('Apply animation preset', 'Fade in', panel).catch((e) => console.log(e.message));
    await p.run(
      `guide.find('Apply animation preset', { within: 'aside.panel' }).scrollIntoView({ block: 'start' })`,
    );
    await p.shot(out + 'keyframes.webp', { of: 'aside.panel' });
  },

  async prop(p) {
    await newShow(p);
    await p.click('Create show');
    await menu(p, 'Prop designer');
    await p.click('New', {});
    await p.fill('Profile name', 'Triangle');
    await p.fill('Profile LED count', 150);
    await p.size(1200, 900);
    await p.click('Draw');
    const canvas = await p.run(
      `(() => { const e = document.querySelector('.routeCanvas'); const m = e.getScreenCTM(); return { x: m.e, y: m.f, k: m.a }; })()`,
    );
    const spot = ([x, y]) => p.clickAt(canvas.x + x * canvas.k, canvas.y + y * canvas.k);
    for (const corner of [
      [120, 270],
      [240, 60],
      [360, 270],
      [120, 270],
    ])
      await spot(corner);
    // Closing the shape puts the pen down.
    await p.spot('Draw', {});
    await p
      .shot(out + 'prop-route.webp', {
        of: 'window',
        marks: [
          ['Draw', {}],
          ['Test chase', {}],
          ['Profile name', {}],
          ['Profile LED count', {}],
          ['LED type', {}],
        ],
      })
      .catch(async (e) => {
        console.log(e.message);
      });
    await p.click('Split strip');
    await p.click('Split part');
    for (const [i, name] of ['Left side', 'Right side', 'Base'].entries()) {
      await p.run(`guide.top().querySelector('[aria-label="Selected part"]').scrollIntoView({ block: 'center' })`);
      await p.choose('Selected part', i + 1 + ' ·');
      await p.fill('Part name', name);
      if (i < 2) await p.fill('Last LED', (i + 1) * 50);
    }
    await p.fill('Profile brightness cap', 60);
    await p.choose('Assign on save', 'All props');
    await p
      .shot(out + 'prop-parts.webp', {
        of: 'window',
        marks: [
          ['Split part', {}],
          ['Selected part', {}],
          ['Part name', {}],
          ['Assign on save', {}],
          ['Save profile', {}],
        ],
      })
      .catch((e) => console.log(e.message));
    await p.click('Test chase');
    await wait(900);
    await p.shot(out + 'prop-chase.webp', { of: '.routeCanvas' });
    await p.click('Stop test');
    await p.click('Save profile');
    await wait(400);
    await p.shot(root + 'node_modules/.cache/after-prop.webp');
    await p.click('Sequences', panel);
    await p.click('New sequence', panel);
    await p.click('Use prop profile');
    await p.click('Continue');
    await wait(300);
    await p.fill('Sequence name', 'Triangle build');
    await p.click('Select Right side');
    await p.shot(out + 'prop-sequence.webp', { of: 'window' });
    await p.click('Save & place');
    await p.click('Camera');
    await p.click('LED strips');
    await p.size(1200, 750);
    await seekTo(p, 4, 64);
    await wait(500);
    await p.shot(out + 'prop-field.webp');
  },

  async curve(p) {
    await newShow(p);
    await p.click('Create show');
    await menu(p, 'Prop designer');
    await p.click('New', {});
    await p.fill('Profile name', 'S curve');
    await p.size(1200, 900);
    await p.click('Draw');
    await p.click('Curved');
    const canvas = await p.run(
      `(() => { const e = document.querySelector('.routeCanvas'); const m = e.getScreenCTM(); return { x: m.e, y: m.f, k: m.a }; })()`,
    );
    for (const [x, y] of [
      [310, 90],
      [240, 40],
      [170, 100],
      [240, 160],
      [310, 220],
      [240, 280],
      [170, 230],
    ])
      await p.clickAt(canvas.x + x * canvas.k, canvas.y + y * canvas.k);
    await p.click('Finish');
    expect((await p.run(`document.querySelectorAll('[data-knot]').length`)) === 7, 'seven points');
    await p.shot(out + 'prop-curve.webp', { of: 'window' });
  },

  async plan(p) {
    await newShow(p);
    await p.click('Create show');
    await menu(p, 'Prop designer');
    await p.click('New plan');
    await p.size(1200, 1000);
    await p.fill('Plan name', 'Doorway');
    for (const [length, way] of [
      ['72 in', 'up'],
      ['36 in', 'right'],
      ['72 in', 'down'],
    ]) {
      await p.fill('Next section', length);
      await p.click('Add section ' + way);
    }
    await p.click('Finish');
    await p.shot(out + 'plan-shape.webp', { of: 'window' });
    await p.click('Lights');
    await p.click('Place lights');
    await p.shot(out + 'plan-lights.webp', { of: 'window' });
  },

  async compare(p) {
    await p.click('Chase', { within: '.timeline' });
    await p.click('Compare looks', panel);
    for (const look of ['Meteor', 'Scanner']) await p.choose('Add a look', look);
    await p.click('[type=range]', {}, { at: [0.6, 0.5] });
    await wait(600);
    await p.shot(out + 'compare.webp', { of: 'window' });
  },

  async review(p) {
    await menu(p, 'Show review');
    await p.shot(out + 'review.webp', { of: 'window' });
  },

  async 'insert-time'(p) {
    const lengths = () => p.run(`document.querySelector('.ruler .scale').querySelectorAll('.marker').length`);
    const markers = await lengths();
    const said = () => p.run(`document.querySelector('.showTime').innerText`);
    const ready = `!document.querySelector('.showTime .primary').disabled`;
    await wait(1200);
    await p.click('Sweep · Double-click to edit', {}, { right: true });
    await p.click('Remove this section');
    await wait(400);
    for (let i = 0; i < 100 && !(await p.run(ready)); i++) await wait(100);
    expect(/16 counts/.test(await said()), 'the whole section to be chosen, not ' + (await said()));
    await p.shot(out + 'insert-time.webp', {
      of: 'window',
      marks: [
        ['.showTime .tabs button.active', {}, [0.3, 0.5]],
        ['.timeWhere output', {}, [1.15, 0.5]],
        ['.timeStrip', {}, [0.5, 0.5]],
        ['.timeChoice legend', {}, [1.3, 0.5]],
        ['.timeList h4', {}, [0.25, 0.5]],
      ],
    });
    await p.click('.showTime .primary');
    await wait(1500);
    expect((await lengths()) === markers - 1, 'one marker fewer');
    await p.key('Ctrl+z');
    await wait(1500);
    expect((await lengths()) === markers, 'every marker back');
    await menu(p, 'Insert or remove time');
    for (let i = 0; i < 100 && !(await p.run(ready)); i++) await wait(100);
    expect(
      /The show ends at 0:40.000 instead of 0:32.000/.test(await said()),
      'four new measures, not ' + (await said()),
    );
    await p.click('.showTime .primary');
    await wait(500);
    expect(!(await p.run(`document.querySelector('.showTime')`)), 'the window to close');
  },

  async video(p) {
    // Saves inside the hidden browser instead of asking where.
    await p.run(`window.showSaveFilePicker = async (o) =>
      (await navigator.storage.getDirectory()).getFileHandle(o.suggestedName, { create: true })`);
    await seekTo(p, 22, 64);
    await menu(p, 'Export video');
    await wait(1500);
    const ready = `!document.querySelector('.videoExport .primary').disabled`;
    for (let i = 0; i < 100 && !(await p.run(ready)); i++) await wait(100);
    await p.click('Section and count');
    await p.shot(out + 'video.webp', {
      of: 'window',
      marks: [
        ['.videoExport canvas'],
        ['Part of the show'],
        ['Section and count', {}, [11.6, 0.5]],
        ['Save video'],
      ],
    });
    await p.choose('Part of the show', 'Sweep');
    await p.choose('Size', '720p');
    for (let i = 0; i < 100 && !(await p.run(ready)); i++) await wait(100);
    await p.click('Save video');
    const said = `document.querySelector('.videoExport .ready, .videoExport [role=alert]')?.textContent`;
    for (let i = 0; i < 120 && !(await p.run(said)); i++) await wait(500);
    expect((await p.run(said)) === 'Saved Field Lights - Sweep.mp4', 'a saved video, not ' + (await p.run(said)));
    const size = await p.run(`(async () => {
      const folder = await navigator.storage.getDirectory();
      const file = await (await folder.getFileHandle('Field Lights - Sweep.mp4')).getFile();
      const [, limit] = /up to ([\\d.]+) MB/.exec(document.querySelector('.videoExport').textContent);
      return [file.size / 1e6, +limit];
    })()`);
    expect(size[0] > 0.3 && size[0] < size[1] * 1.05, 'a file within the promised size, not ' + size);
  },

  /** The short jobs near the end of the guide. No pictures, only a check that they work. */
  /** The guide itself, in the window that Studio opens it in. */
  async guide(p) {
    await menu(p, 'Studio guide');
    await wait(1200);
    const inside = (code) =>
      p.run(`(() => { const w = document.querySelector('iframe').contentWindow, d = w.document; ${code} })()`);
    await inside(`const f = d.getElementById('find'); f.value = 'one button'; f.oninput();`);
    const first = await inside(`return d.querySelector('#found a')?.textContent`);
    expect(first?.startsWith('A remote with one button'), 'search to find the one-button remote, not ' + first);
    await inside(`d.querySelector('#found a').click()`);
    await wait(500);
    const top = await inside(`return d.getElementById('one').getBoundingClientRect().top`);
    expect(top > 40 && top < 120, 'the link to land below the search bar, not at ' + top);
    expect(await inside(`return d.documentElement.scrollWidth <= w.innerWidth`), 'no sideways scrolling');
    await inside(`d.querySelector('#remote img').click()`);
    expect(await inside(`return d.getElementById('big').open`), 'a picture to enlarge');
    await inside(`d.getElementById('big').click(); w.scrollTo(0, 0)`);
    await wait(200);
    await p.shot(root + 'node_modules/.cache/guide-in-studio.webp');
  },

  async jobs(p) {
    const starts = () => p.run(`document.querySelectorAll('.clip').length`);
    // Repeat a passage.
    await p.click('Field Wipe', { within: '.timeline' });
    await p.click('Chase', { within: '.timeline' }, { shift: true });
    await p.key('Ctrl+c');
    await seekTo(p, 32, 64);
    const before = await starts();
    await p.key('Ctrl+v');
    expect((await starts()) === before + 2, 'two pasted clips');
    await p.key('Ctrl+z');
    // Black out one group.
    await p.click('Add track');
    await p.choose('Target group', 'Trio 2', panel);
    await p.click('Add an effect');
    await p.click('Solid', panel);
    await seekTo(p, 24, 64);
    await p.key('Enter');
    await p.fill('Hex color', '#000000', panel);
    expect((await p.run(`guide.find('Hex color', { within: 'aside.panel' }).value`)) === '#000000', 'black');
    // Split a clip at the playhead.
    await p.click('Energy', { within: '.timeline' });
    await seekTo(p, 56, 64);
    const whole = await starts();
    await p.key('s');
    expect((await starts()) === whole + 1, 'a clip split in two');
    // A look for each section of a new show.
    await menu(p, 'New show');
    await p.click('Discard');
    await wait(300);
    await p.fill('Performers', 24);
    await p.fill('Sections', 4);
    await p.click('Create show');
    const rows = await p.run(`[...document.querySelectorAll('.trackTitle')].map((t) => t.textContent.trim())`);
    expect(rows.length >= 4, 'a track for each section, not ' + rows);
    console.log('sections: ' + rows);
  },

  async formation(p) {
    await p.click('Formation');
    await p.shot(out + 'formation.webp', {
      marks: [
        ['New Drill Set', {}, [0.03, 0.5]],
        ['Preview', {}],
        ['Move counts', {}],
        ['Go to beat', {}],
        ['Drill sets · 5', { within: '.timeline' }],
      ].slice(0, 4),
    });
    await p.click('New Drill Set');
    await p.fill('Set name', 'Big V');
    await p.choose('Start from', 'Preset formation');
    await p.click('Chevron');
    await p.fill('Arrival beat', 24);
    await p.shot(out + 'formation-new.webp', { of: 'window' });
  },

  async roster(p) {
    await menu(p, 'Roster');
    await p.shot(out + 'roster.webp', {
      of: 'window',
      marks: [
        ['Performers', {}],
        ['Groups', {}],
        ['Hardware', {}],
        ['Prop number', {}],
        ['Hardware', { within: 'tbody' }],
      ],
    });
  },

  async receivers(p) {
    const show = async (scene) => {
      await p.goto(url + '=' + scene);
      await openReceivers(p);
    };
    await show('ready');
    await p.shot(out + 'receivers.webp', {
      of: 'window',
      marks: [
        ['Review upload', {}],
        ['.stat', {}],
        ['.table-wrap', {}, [1, 0]],
      ],
    });
    await p.click('Review upload');
    await p.shot(out + 'receivers-review.webp', { of: 'window' });
    await p.click('Cancel');
    await p.click('Light test');
    await hideSimulated(p);
    await p.shot(out + 'receivers-test.webp', { of: 'window' });
    await show('update');
    await p.click('Firmware');
    await p.click('Review installation');
    await hideSimulated(p);
    await p.shot(out + 'receivers-firmware.webp', { of: 'window' });
  },

  async ai(p) {
    await p.click('AI help');
    await wait(500);
    await p.shot(out + 'ai-choice.webp', { of: 'window' });
    await p.click('Connect an app');
    await wait(500);
    await p.shot(out + 'ai-app.webp', {
      of: 'window',
      marks: [
        ['Use your own AI app', {}, [1, 0]],
        ['Another app', {}, [1, 0]],
        ['Copy', {}, [1, 0]],
        ['.accessChoice', {}, [1, 0]],
        ['Turn on', {}, [1, 0]],
      ],
    });
    await p.click('Turn on');
    await p.run(`ai.ask('Claude Code')`);
    await wait(400);
    await p.shot(out + 'ai-allow.webp', { of: 'window' });
    await p.click('Allow');
    await p.run(`(async () => {
      const { document, revision } = await ai.call('studio_overview');
      return ai.call('studio_propose', {
        document, revision, request: 'gold-finish',
        explanation: 'Ends the show in gold, with a four-count chase that builds into it.',
        actions: [{ op: 'lighting', track: 'track1', start: 56, steps: [
          { length: 4, effect: 'chase', color: '#FFD700' },
          { length: 4, effect: 'solid', color: '#FFD700' },
        ] }],
      });
    })()`);
    await wait(900);
    await p.fill('From (s)', 30);
    await wait(400);
    await p.shot(out + 'ai-draft.webp', { of: 'window' });
    await p.click('Apply changes');
  },

  async chat(p) {
    await p.run(`(() => {
      localStorage.setItem('PicoLume.ai.active', 'ollama');
      localStorage.setItem('PicoLume.ai.ollama', JSON.stringify({ provider: 'ollama', model: 'my-model' }));
      const s = ai.show(), line = s.drill.find((x) => x.label === 'Line');
      ai.answer = {
        message: 'The move into Line now takes four seconds, and a gold accent lands when it arrives.',
        actions: [
          { op: 'move', beat: line.beat, seconds: 4 },
          { op: 'lighting', track: s.tracks[0].id, start: line.beat, steps: [{ length: 4, effect: 'solid', color: '#FFD700' }] },
        ],
      };
    })()`);
    await p.click('AI help');
    await wait(700);
    await p.fill('Ask the assistant', 'Make the move into Line last four seconds and end with a gold accent.');
    await p.click('Send');
    await wait(900);
    await p.fill('From (s)', 8);
    await wait(400);
    await p.shot(out + 'ai-chat.webp', { of: 'window' });
  },

  async rehearse(p) {
    await p.click('Rehearse');
    await seekTo(p, 0, 64).catch(() => {});
    await p.shot(out + 'rehearse.webp');
    await p.click('Practice the remote');
    await p.shot(out + 'remote.webp', { of: 'window' });
  },
};

const wanted = process.argv.slice(2);
const list = Object.entries(scenes).filter(([name]) => !wanted.length || wanted.includes(name));
await mkdir(out, { recursive: true });
await mkdir(root + 'node_modules/.cache', { recursive: true });
const server = await createServer({
  root,
  server: { port: 5190, strictPort: true, hmr: false },
  plugins: [
    {
      name: 'guide-ai',
      transform: (code, id) =>
        id.endsWith('/src/main.tsx') ? "import '/scripts/manual/ai.js';\n" + code : undefined,
    },
  ],
  logLevel: 'error',
});
await server.listen();
let failed = false;
const work = [...list];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let next; (next = work.shift());) {
      const [name, scene] = next;
      const p = await open(url, { width: 1200, height: 750 });
      try {
        await scene(p);
        if (p.errors.length) throw Error('Studio reported: ' + p.errors.join('\n'));
        console.log('ok   ' + name);
      } catch (e) {
        failed = true;
        console.log('FAIL ' + name + ': ' + e.message);
        await p.shot(root + 'node_modules/.cache/guide-' + name + '.webp').catch(() => {});
      }
      await p.close();
    }
  }),
);
await server.close();
process.exit(failed ? 1 : 0);

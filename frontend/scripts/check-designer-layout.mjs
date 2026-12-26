import assert from 'node:assert/strict';
import { preview } from 'vite';
import { open, wait } from './manual/driver.mjs';

// Test the production CSS chunks in their real load order. Stub the desktop
// bindings in a temporary browser profile, without making any AI requests.
function desktop() {
  const empty = async () => [];
  const noop = async () => {};
  window.go = {
    main: {
      App: {
        AIRequest: async () => {
          throw Error('Unexpected AI request');
        },
        AICancel: noop,
        AIHasKey: async () => true,
        SetDirty: noop,
        ListRecent: empty,
        ListDrafts: empty,
        ReadEffects: async () => '',
        OpenStartupProject: async () => null,
        PublishedVersions: empty,
        InstalledUpdates: async () => false,
        LogError: noop,
      },
    },
  };
  localStorage.setItem('PicoLume.ai.active', 'meta');
  localStorage.setItem('PicoLume.ai.meta', JSON.stringify({ provider: 'meta', model: 'muse-ember-1.1' }));
}

function measure() {
  const dialog = document.querySelector('dialog.effectLab');
  const stage = dialog.querySelector('.labStage');
  const strip = stage.querySelector('.pickable');
  const title = stage.querySelector('h3');
  const unit = document.createRange();
  unit.selectNodeContents(stage.querySelector('[aria-label="Duration"]').parentElement.lastChild);
  return {
    dialog: dialog.offsetWidth,
    strip: strip.offsetWidth,
    titleHeight: title.offsetHeight,
    unitLines: unit.getClientRects().length,
    overflow: [dialog, stage, dialog.querySelector('.labBody'), dialog.querySelector('.labChat')].some(
      (el) => el.scrollWidth > el.clientWidth + 1,
    ),
  };
}

const server = await preview({ preview: { host: '127.0.0.1', port: 5196, open: false } });
let page;
try {
  page = await open('about:blank', { scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + desktop + ')()' });
  await page.goto(server.resolvedUrls.local[0]);
  await page.click('Effects', { within: 'aside.panel' });
  assert.equal(
    await page.run('document.querySelector("aside.panel").textContent.includes("AI effect designer")'),
    false,
  );
  const gap =
    await page.run(`document.querySelector('aside.panel [aria-label="My effects"] h4').getBoundingClientRect().top -
    document.querySelector('aside.panel .newEffect').getBoundingClientRect().bottom`);
  assert.ok(gap >= 12 && gap <= 20, 'Spacing before My effects: ' + gap);
  if (process.env.STUDIO_SHOTS)
    await page.shot(process.env.STUDIO_SHOTS + '/designer-library.webp', { of: 'aside.panel' });
  await page.click('New custom effect');
  if (process.env.STUDIO_SHOTS)
    await page.shot(process.env.STUDIO_SHOTS + '/designer-menu.webp', { of: 'aside.panel' });
  await page.click('Open manual editor');
  await page.click('Close effect');
  await page.click('New custom effect');
  await page.click('AI effect designer');
  await page.click('Crosscurrents');
  assert.equal(await page.run('document.querySelectorAll(".labLayer").length'), 1);
  for (const [width, height] of [
    [1536, 864],
    [1024, 640],
    [820, 640],
    [500, 700],
  ]) {
    await page.size(width, height, 1.25);
    await wait(120);
    const result = await page.run('(' + measure + ')()');
    console.log(width, result);
    if (process.env.STUDIO_SHOTS)
      await page.shot(process.env.STUDIO_SHOTS + '/designer-' + width + '.webp', { of: 'window' });
    assert.ok(result.dialog >= Math.min(940, width * 0.9));
    assert.ok(result.strip >= Math.min(400, width * 0.7));
    assert.ok(result.titleHeight < 30);
    assert.equal(result.unitLines, 1);
    assert.equal(result.overflow, false);
  }
  await page.size(1280, 800, 1.25);
  await page.click('Meta · Model API · muse-ember-1.1');
  assert.equal(await page.run('guide.find("Reasoning effort").value'), 'medium');
  assert.equal(await page.run('guide.find("Output token limit").value'), '16384');
  assert.ok(
    await page.run(
      'guide.find("Use settings").getBoundingClientRect().bottom <= guide.top().getBoundingClientRect().bottom',
    ),
  );
  if (process.env.STUDIO_SHOTS)
    await page.shot(process.env.STUDIO_SHOTS + '/designer-options.webp', { of: 'window' });
  await page.click('Back to designer');
  await page.click('Fine-tune');
  await page.click('Preview only Blue and violet');
  await page.click('Show everything');
  await page.key('Escape');
  await page.click('Keep designing');
  await page.click('Cancel');
  await page.click('Close designer');
  // The panel stays mounted while the assistant is switched off.
  await page.click('AI help');
  await page.click('AI settings');
  await page.click('Disable assistant');
  await page.click('Close assistant');
  await page.click('New custom effect');
  assert.equal(await page.run('guide.top().getAttribute("aria-label")'), 'New effect');
  assert.deepEqual(page.errors, []);
} finally {
  await page?.close();
  await server.close();
}
process.exit(0);

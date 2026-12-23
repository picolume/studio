import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Drives Studio in a hidden browser with real mouse and keyboard input, so the guide's
 * steps are tried while its pictures are taken. A step that cannot be done stops the run.
 */
const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const quote = JSON.stringify;

/** Runs in the page. Finds things the way a reader does: by the words on them. */
function helpers() {
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0;
  };
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const names = (e) => {
    // A field takes its name from the words in its label, without its own choices or value.
    let label = '';
    for (const l of e.labels ?? []) {
      const copy = l.cloneNode(true);
      copy.querySelectorAll('select,input,textarea,button,kbd,small').forEach((n) => n.remove());
      label = clean(copy.textContent);
    }
    const copy = e.cloneNode(true);
    copy.querySelectorAll?.('kbd').forEach((n) => n.remove());
    return [e.getAttribute('aria-label'), e.getAttribute('title'), label, copy.textContent].map(clean);
  };
  window.guide = {
    /** The front window is the only one that takes clicks. */
    top: () => {
      const all = [...document.querySelectorAll('dialog[open], [role=dialog]')].filter(shown);
      return all.at(-1) ?? document;
    },
    find(what, { within, nth = 0, anywhere } = {}) {
      const scope = within ? document.querySelector(within) : anywhere ? document : this.top();
      if (!scope) throw Error('Nothing matches ' + within);
      if (/^([.#[]|[a-z]+\.)/.test(what) && !/^#[0-9a-f]{6}$/i.test(what)) {
        const e = [...scope.querySelectorAll(what)].filter(shown)[nth];
        if (!e) throw Error('Cannot see ' + what);
        return e;
      }
      const all = [
        ...scope.querySelectorAll('button,a,select,input,textarea,summary,[role=switch],[role=button]'),
      ];
      const seen = all.filter(shown);
      const exact = seen.filter((e) => names(e).includes(what));
      const start = seen.filter((e) => names(e).some((n) => n.startsWith(what)));
      const e = (exact.length ? exact : start)[nth];
      if (!e)
        throw Error('Cannot see “' + what + '”. Here: ' + seen.map((s) => names(s).find(Boolean)).join(' | '));
      return e;
    },
    async spot(what, how, at = [0.5, 0.5]) {
      const e = this.find(what, how);
      if (e.disabled) throw Error('“' + what + '” is switched off');
      // Bring it into view if it is clipped, covered or still moving.
      for (let tries = 0; ; tries++) {
        const r = e.getBoundingClientRect();
        const x = r.x + r.width * at[0],
          y = r.y + r.height * at[1];
        const hit = document.elementFromPoint(x, y);
        if (hit && (e.contains(hit) || hit.closest('label')?.contains(e))) return { x, y };
        if (tries === 3)
          throw Error(
            '“' + what + '” is covered by ' + (hit?.className?.baseVal ?? hit?.className ?? hit?.tagName),
          );
        e.scrollIntoView({ block: 'center', inline: 'nearest' });
        await new Promise((r) => setTimeout(r, 120));
      }
    },
  };
}

export async function open(url, { width = 1280, height = 800, scale = 1.5 } = {}) {
  const exe = browsers.find(existsSync);
  if (!exe) throw Error('Install Edge or Chrome to take the pictures');
  const profile = await mkdtemp(join(tmpdir(), 'studio-guide-'));
  const child = spawn(exe, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--hide-scrollbars',
    'about:blank',
  ]);
  const address = await new Promise((ok, no) => {
    let text = '';
    child.stderr.on('data', (d) => {
      text += d;
      const m = /DevTools listening on (ws:\S+)/.exec(text);
      if (m) ok(m[1]);
    });
    child.on('exit', () => no(Error('The browser closed: ' + text)));
  });
  const list = await (await fetch('http://' + new URL(address).host + '/json')).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  const waiting = new Map();
  const heard = [];
  const errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const { ok, no } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) no(Error(m.error.message));
      else ok(m.result);
      return;
    }
    // Leaving a page with unsaved edits asks first.
    if (m.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true });
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
    for (const h of [...heard]) if (h.method === m.method) (heard.splice(heard.indexOf(h), 1), h.ok(m.params));
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      waiting.set(++id, { ok, no });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const once = (method, ms = 5000) =>
    new Promise((ok, no) => {
      heard.push({ method, ok });
      setTimeout(() => no(Error('No ' + method)), ms);
    });
  const run = async (code) => {
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const text = r.exceptionDetails.exception?.description ?? r.exceptionDetails.text;
      throw Error(text.split('\n')[0]);
    }
    return r.result.value;
  };
  for (const domain of ['Page', 'Runtime', 'DOM']) await send(domain + '.enable');
  const size = (w, h, s = scale) =>
    send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: false });
  await size(width, height);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + helpers + ')()' });

  const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more });
  const press = { button: 'left', buttons: 1, clickCount: 1 };
  const bits = { Alt: 1, Ctrl: 2, Shift: 8 };
  const page = {
    send,
    run,
    size,
    errors,
    async goto(to) {
      const loaded = once('Page.loadEventFired', 30000);
      await send('Page.navigate', { url: to });
      await loaded;
      await wait(900);
    },
    spot: (what, how, at) => run(`guide.spot(${quote(what)}, ${quote(how ?? {})}, ${quote(at ?? [0.5, 0.5])})`),
    async click(what, how, { at, shift, double, right } = {}) {
      const { x, y } = await page.spot(what, how, at);
      const modifiers = shift ? bits.Shift : 0;
      await mouse('mouseMoved', x, y);
      const button = right ? { button: 'right', buttons: 2 } : {};
      for (let n = 1; n <= (double ? 2 : 1); n++) {
        await mouse('mousePressed', x, y, { ...press, ...button, clickCount: n, modifiers });
        await mouse('mouseReleased', x, y, { ...press, ...button, buttons: 0, clickCount: n, modifiers });
      }
      await wait(220);
    },
    async clickAt(x, y) {
      await mouse('mouseMoved', x, y);
      await mouse('mousePressed', x, y, press);
      await mouse('mouseReleased', x, y, { ...press, buttons: 0 });
      await wait(150);
    },
    /** Clears a field and types into it. */
    async fill(what, text, how) {
      await page.click(what, how, { double: true });
      await run(`guide.find(${quote(what)}, ${quote(how ?? {})}).select?.()`);
      await send('Input.insertText', { text: String(text) });
      await page.key('Tab');
    },
    /** Picks from a list by the words shown in it. */
    async choose(what, option, how) {
      await run(`(() => {
        const e = guide.find(${quote(what)}, ${quote(how ?? {})});
        const o = [...e.options].find((o) => o.textContent.trim() === ${quote(option)}) ??
          [...e.options].find((o) => o.textContent.trim().startsWith(${quote(option)}));
        if (!o || o.disabled) throw Error('No choice “' + ${quote(option)} + '” in: ' + [...e.options].map((o) => o.textContent).join(' | '));
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, o.value);
        e.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await wait(220);
    },
    async key(name) {
      const parts = name.split('+');
      const key = parts.pop();
      const modifiers = parts.reduce((n, p) => n | bits[p], 0);
      const codes = {
        Enter: 13,
        Escape: 27,
        Tab: 9,
        ' ': 32,
        Home: 36,
        End: 35,
        ArrowLeft: 37,
        ArrowRight: 39,
        Delete: 46,
      };
      const windowsVirtualKeyCode = codes[key] ?? key.toUpperCase().charCodeAt(0);
      const text = modifiers & 3 ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
      const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : key;
      const event = { key, code, text, modifiers, windowsVirtualKeyCode };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...event });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event, text: undefined });
      await wait(220);
    },
    /** A press, a move and a release, as somebody drags an edge or a point. */
    async pull(from, to) {
      await mouse('mouseMoved', from.x, from.y);
      await mouse('mousePressed', from.x, from.y, press);
      for (let i = 1; i <= 8; i++) {
        await mouse('mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8, press);
        await wait(16);
      }
      await mouse('mouseReleased', to.x, to.y, { ...press, buttons: 0 });
      await wait(250);
    },
    /** Drag and drop between two places, such as an effect onto the timeline. */
    async drop(from, to) {
      await send('Input.setInterceptDrags', { enabled: true });
      const started = once('Input.dragIntercepted');
      await mouse('mouseMoved', from.x, from.y);
      await mouse('mousePressed', from.x, from.y, press);
      await mouse('mouseMoved', from.x + 12, from.y + 6, press);
      await mouse('mouseMoved', from.x + 24, from.y + 12, press);
      const { data } = await started;
      for (const type of ['dragEnter', 'dragOver', 'drop'])
        await send('Input.dispatchDragEvent', { type, x: to.x, y: to.y, data });
      await mouse('mouseReleased', to.x, to.y, { ...press, buttons: 0 });
      await send('Input.setInterceptDrags', { enabled: false });
      await wait(300);
    },
    /** Answers the file window that `action` opens. */
    async pickFile(path, action) {
      await send('Page.setInterceptFileChooserDialog', { enabled: true });
      const opened = once('Page.fileChooserOpened');
      await action();
      const { backendNodeId } = await opened;
      await send('DOM.setFileInputFiles', { files: [path], backendNodeId });
      await send('Page.setInterceptFileChooserDialog', { enabled: false });
      await wait(900);
    },
    /**
     * Takes a picture. `of` crops to one thing, or to the front 'window'. `marks` puts numbers on things the text
     * refers to, as [what, how, where]. They sit on its corner unless `where` gives a share of its size.
     */
    async shot(file, { of, pad = 0, marks = [], area, quality = 78 } = {}) {
      const target =
        of === 'window'
          ? 'guide.top()'
          : of
            ? `guide.find(${quote(of)}, { anywhere: true })`
            : 'document.documentElement';
      await mouse('mouseMoved', 2, 2);
      await run('document.querySelectorAll(".toast").forEach((t) => (t.style.visibility = "hidden"))');
      await run(`(async () => {
        const host = guide.top() === document ? document.body : guide.top();
        const layer = document.createElement('div');
        layer.id = 'guideMarks';
        layer.popover = 'manual';
        layer.style.cssText = 'position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none;pointer-events:none;overflow:visible';
        host.append(layer);
        layer.showPopover();
        const frame = (${target}).getBoundingClientRect();
        ${quote(marks)}.forEach(([what, how, at], i) => {
          const r = guide.find(what, how ?? {}).getBoundingClientRect();
          // On the top right corner, which is where the fewest words are.
          const [u, v] = at ?? [1, 0];
          const edge = (n, low, high) => Math.max(low + 13, Math.min(high - 13, n));
          const b = document.createElement('b');
          b.textContent = i + 1;
          b.style.cssText = 'position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:#ffd25e;color:#15151b;font:700 13px/22px system-ui;text-align:center;box-shadow:0 0 0 2px #15151b,0 2px 8px #000';
          b.style.left = edge(r.x + r.width * u, frame.left, frame.right) + 'px';
          b.style.top = edge(r.y + r.height * v, frame.top, frame.bottom) + 'px';
          layer.append(b);
        });
        await document.fonts.ready;
      })()`);
      await wait(120);
      const box =
        area ??
        (await run(`(() => {
          const e = ${target};
          const r = e.getBoundingClientRect();
          const x = Math.max(0, r.x - ${pad}), y = Math.max(0, r.y - ${pad});
          return { x, y, width: Math.min(innerWidth, r.right + ${pad}) - x, height: Math.min(innerHeight, r.bottom + ${pad}) - y };
        })()`));
      const { data } = await send('Page.captureScreenshot', {
        format: 'webp',
        quality,
        clip: { ...box, scale: 1 },
      });
      await run('document.querySelector("#guideMarks")?.remove()');
      const bytes = Buffer.from(data, 'base64');
      await writeFile(file, bytes);
      return { width: Math.round(box.width), height: Math.round(box.height), bytes: bytes.length };
    },
    async close() {
      ws.close();
      const gone = new Promise((ok) => child.once('exit', ok));
      child.removeAllListeners('exit');
      child.once('exit', () => {});
      child.kill();
      await Promise.race([gone, wait(1500)]);
      await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => {});
    },
  };
  await page.goto(url);
  return page;
}

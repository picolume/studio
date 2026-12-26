// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openingShow } from '../core/studio';
import { getBackend, type Access, type Assistant } from '../platform/backend';
import { closeAccess, startAccessWatch } from '../state/access';
import { loadDocument } from '../state/store';
import { AIButton } from './AIHelp';
import { setupText } from './ConnectApp';
import { Dialogs } from './Dialogs';
import { dialog } from './session';

let root: Root;
let stop: () => void;
const program = 'C:\\Band Shows\\PicoLumeStudio.exe';
const access: Access = {
  start: async () => {},
  stop: async () => {},
  allow: async () => {},
  reply: async () => {},
  command: async () => [program, '--ai-helper'],
  onAsking: () => () => {},
  onCall: () => () => {},
  onGone: () => () => {},
};
const assistant: Assistant = {
  AIHasKey: async () => false,
  AISetKey: async () => {},
  AICancel: async () => {},
  AIRequest: async () => ({
    text: JSON.stringify({ message: 'It lasts 32 seconds.', actions: [] }),
    input: 0,
    output: 0,
  }),
};
const offer = (what: { access?: Access; assistant?: Assistant }) =>
  Object.assign(getBackend(), { access: undefined, assistant: undefined, ...what });
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
async function click(label: string) {
  const b = button(label);
  if (!b || b.disabled) throw Error('Expected enabled button ' + label);
  await act(async () => {
    b.click();
    await import('./Assistant');
  });
}
const title = () => document.querySelector('dialog')?.getAttribute('aria-label');
const render = () =>
  act(() => root.render(createElement(Fragment, null, createElement(AIButton), createElement(Dialogs))));
function setUpChat() {
  localStorage.setItem('PicoLume.ai.active', 'ollama');
  localStorage.setItem('PicoLume.ai.ollama', JSON.stringify({ provider: 'ollama', model: 'sample' }));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  // Newer browsers return a promise, which an effect must not hand to React.
  HTMLElement.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  root = createRoot(document.body.appendChild(document.createElement('div')));
  loadDocument(openingShow(), null, 'sample');
  offer({ access, assistant });
  stop = startAccessWatch(access, () => false);
});
afterEach(() => {
  act(() => root.unmount());
  stop();
  document.body.replaceChildren();
  dialog(null);
  offer({});
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('explains both ways the first time and switches between them', async () => {
  render();
  await click('AI help');
  expect(title()).toBe('How do you want to use AI?');
  const words = document.body.textContent!;
  for (const word of ['API key', 'Ollama', 'Claude Code', 'Codex', 'MCP']) expect(words).toContain(word);

  await click('Set up chat');
  expect(title()).toBe('AI assistant');
  expect(button('Chat in Studio')!.getAttribute('aria-pressed')).toBe('true');
  await click('Use your own AI app');
  expect(title()).toBe('Use your own AI app');
  await click('Close');

  // Looking at either way is not a choice.
  await click('AI help');
  expect(title()).toBe('How do you want to use AI?');
});

it('offers the effect designer in enabled chat and hides it after disabling the assistant', async () => {
  localStorage.setItem('PicoLume.ai.active', 'meta');
  localStorage.setItem('PicoLume.ai.meta', JSON.stringify({ provider: 'meta', model: 'sample' }));
  render();
  await click('AI help');
  expect(button('AI effect designer')).toBeTruthy();
  await click('AI settings');
  await click('Disable assistant');
  expect(button('AI effect designer')).toBeUndefined();
  await click('Close assistant');
  await click('AI help');
  expect(button('Set up chat')).toBeTruthy();
  expect(button('AI effect designer')).toBeUndefined();
});

it('opens the way that was used last', async () => {
  setUpChat();
  render();
  await click('AI help');
  expect(title()).toBe('AI assistant');
  await click('Use your own AI app');
  await click('Turn off');
  await click('Turn on');
  await click('Close');
  await click('AI help');
  expect(title()).toBe('Use your own AI app');

  // It stays the one in use after access ends, until a chat takes over.
  act(() => closeAccess());
  await click('Close');
  await click('AI help');
  expect(title()).toBe('Use your own AI app');
  await click('Chat in Studio');
  await click('Lighting');
  await click('Send');
  expect(document.body.textContent).toContain('It lasts 32 seconds.');
  await click('Close assistant');
  await click('AI help');
  expect(title()).toBe('AI assistant');
});

it('keeps a conversation from being lost to a switch', async () => {
  setUpChat();
  render();
  await click('AI help');
  await click('Lighting');
  await click('Send');
  expect(button('Use your own AI app')).toBeUndefined();
  await click('Clear');
  expect(button('Use your own AI app')).toBeTruthy();
});

it('explains both ways in the browser but starts neither', async () => {
  offer({});
  render();
  await click('AI help');
  expect(title()).toBe('How do you want to use AI?');
  expect(document.body.textContent).toContain('AI works only in Studio for Windows.');
  expect(button('Set up chat')!.disabled).toBe(true);
  expect(button('Connect an app')!.disabled).toBe(true);
  offer({ access, assistant });
  render();
  await click('Close');
  await click('AI help');
  expect(document.body.textContent).not.toContain('AI works only in Studio for Windows.');
});

it('shows only what this build can do', async () => {
  offer({ access });
  render();
  await click('AI help');
  expect(title()).toBe('Use your own AI app');
  expect(button('Chat in Studio')).toBeUndefined();
});

it('shows the current server and sharing defaults and keeps changes', async () => {
  render();
  act(() => dialog('access'));
  await act(async () => {});
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.accessChoice input')];
  const on = () => boxes().map((b) => b.checked);
  expect(on()).toEqual([false, false, true, true]);
  expect(document.body.textContent).toContain('MCP server · On');
  expect(button('Allow')).toBeUndefined();
  act(() => boxes()[0]!.click());
  expect(document.body.textContent).toContain('including people’s names');
  act(() => boxes()[0]!.click());
  expect(document.body.textContent).not.toContain('including people’s names');
  // Previews play a suggestion, so they wait for suggestions to come back.
  act(() => boxes()[2]!.click());
  expect(on()).toEqual([false, false, false, false]);
  expect(boxes()[3]!.disabled).toBe(true);
  act(() => boxes()[2]!.click());
  expect(on()).toEqual([false, false, true, true]);
  await click('Turn off');
  await click('Turn on');
  await click('Turn off');
  expect(on()).toEqual([false, false, true, true]);
});

it('gives each app its own setup', async () => {
  render();
  act(() => dialog('access'));
  await act(async () => {});
  const text = () => document.querySelector('.accessSetup pre')!.textContent;
  expect(text()).toBe('claude mcp add --scope user picolume-studio -- "' + program + '" --ai-helper');
  await click('Codex');
  expect(text()).toBe('codex mcp add picolume-studio -- "' + program + '" --ai-helper');
  await click('Another app');
  expect(JSON.parse(text()!)).toEqual({
    mcpServers: { 'picolume-studio': { command: program, args: ['--ai-helper'] } },
  });
  expect(setupText('Codex', [program, '--ai-helper', 'test'])).toMatch(/ --ai-helper test$/);
});

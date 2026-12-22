// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { Assistant } from '../platform/backend';
import { activeConfig, AISettings, providers } from './AISettings';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('leaves the model to the user and stays off until one is entered', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const api: Assistant = {
    AIHasKey: async () => true,
    AISetKey: vi.fn(),
    AICancel: vi.fn(),
    AIRequest: vi.fn(),
  };
  const done = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(createElement(AISettings, { api, config: null, done })));
  const [provider] = document.querySelectorAll('select');
  const model = document.querySelector<HTMLInputElement>('input[placeholder]')!;
  const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
  expect([...provider!.options].map((o) => o.value)).toEqual(['openai', 'anthropic', 'google', 'meta', 'ollama']);
  for (const { id } of providers) {
    await act(async () => {
      provider!.value = id;
      provider!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(model.value).toBe('');
    expect(button('Test connection').disabled && button('Enable AI').disabled).toBe(true);
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(model, ' my-model ');
    model.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Enable AI').click());
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ provider: 'ollama', model: 'my-model' }));
  expect(activeConfig()?.model).toBe('my-model');
  act(() => root.unmount());
});

it('is off when the saved provider is gone or has no model', () => {
  localStorage.setItem('PicoLume.ai.groq', JSON.stringify({ provider: 'groq', model: 'old' }));
  localStorage.setItem('PicoLume.ai.active', 'groq');
  expect(activeConfig()).toBeNull();
  localStorage.setItem('PicoLume.ai.active', 'openai');
  expect(activeConfig()).toBeNull();
});

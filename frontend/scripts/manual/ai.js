import { getBackend } from '/src/platform/backend.ts';
import { useEditor } from '/src/state/store.ts';

/**
 * Gives Studio in the browser the AI parts of the Windows app, for the guide's pictures.
 * No AI is asked anything. The answers below are fixed, and Studio treats them as it would real ones.
 */
let heard = {};
let calls = 0;
const waiting = new Map();
const listen = (kind) => (cb) => {
  heard[kind] = cb;
  return () => delete heard[kind];
};
Object.assign(getBackend(), {
  access: {
    start: async () => {},
    stop: async () => {},
    allow: async () => {},
    reply: async (call, result, failure) => waiting.get(call)(failure ? { failure } : JSON.parse(result)),
    command: async () => ['C:\\PicoLume\\PicoLumeStudio.exe', '--ai-helper'],
    onAsking: listen('asking'),
    onCall: listen('call'),
    onGone: listen('gone'),
  },
  assistant: {
    AIHasKey: async () => false,
    AISetKey: async () => {},
    AICancel: async () => {},
    AIRequest: async () => ({ text: JSON.stringify(window.ai.answer), input: 0, output: 0 }),
  },
});

window.ai = {
  answer: null,
  show: () => useEditor.getState().show,
  ask: (name) => heard.asking({ connection: 1, name, version: '1' }),
  call: (tool, args = {}) =>
    new Promise((done, fail) => {
      const call = ++calls;
      waiting.set(call, (r) => (r.failure ? fail(Error(r.failure)) : done(r)));
      heard.call({ connection: 1, call, tool, args: JSON.stringify(args) });
    }),
};

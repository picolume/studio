import { allOps, designControls, proposeHelp } from './abilities';
import { accessTopics } from './access';

/** Puts the shared list of abilities into the tools an AI app is told about. The rest is written by hand. */
export function fillTools(tools: any[]) {
  const of = (name: string) => tools.find((t) => t.name === name).inputSchema.properties;
  of('studio_inspect').topic.enum = [...accessTopics];
  const { actions } = of('studio_propose');
  actions.items.properties.op.enum = allOps;
  actions.description = proposeHelp;
  const { design, layers } = of('studio_design_effect');
  design.description = designControls;
  layers.items.properties.design.properties = design.properties;
  return write(tools) + '\n';
}
/** Short things on one line, so a person can read the file and its changes. */
function write(value: unknown, indent = ''): string {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  const list = Array.isArray(value);
  const inner = indent + '  ';
  const parts = (pad: string) =>
    list
      ? value.map((v) => write(v, pad))
      : Object.entries(value).map(([k, v]) => JSON.stringify(k) + ': ' + write(v, pad));
  const flat = parts('').join(', ');
  const room = 150 - indent.length;
  if (!flat.includes('\n') && indent && flat.length < room) return list ? '[' + flat + ']' : '{ ' + flat + ' }';
  if (list && value.every((v) => typeof v === 'string')) {
    const lines: string[] = [];
    for (const word of parts('')) {
      const line = lines.at(-1);
      if (line !== undefined && line.length + word.length < room) lines[lines.length - 1] = line + ', ' + word;
      else lines.push(word);
    }
    return '[\n' + lines.map((l) => inner + l).join(',\n') + '\n' + indent + ']';
  }
  const all = parts(inner)
    .map((p) => inner + p)
    .join(',\n');
  return (list ? '[' : '{') + '\n' + all + '\n' + indent + (list ? ']' : '}');
}

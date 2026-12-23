// Writes what AI apps outside Studio are told into the helper: npm run abilities
import { readFileSync, writeFileSync } from 'node:fs';
import { fillTools } from '../src/core/toolText';

const file = new URL('../../internal/access/tools.json', import.meta.url);
writeFileSync(file, fillTools(JSON.parse(readFileSync(file, 'utf8'))));

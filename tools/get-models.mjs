// Downloads Echo's speech models into ./models ahead of time (the server also does this by itself after start).
//   node tools/get-models.mjs            Standard: Parakeet-TDT 110M int8 (~100 MB) + Silero VAD v6.2
//   node tools/get-models.mjs best       Best: Parakeet-TDT 0.6B v2 int8 (~460 MB) + Silero VAD v6.2
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureModels } from '../server/models.mjs';

const modelsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'models');
await ensureModels({ modelsDir, model: process.argv[2] === 'best' ? 'best' : 'standard', log: console.log });
console.log('ready in', modelsDir);

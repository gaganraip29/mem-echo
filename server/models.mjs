// models.mjs — fetch Echo's speech models AFTER the app has started, so `docker compose up` is fast
// and never waits on (or fails because of) a large download. Until they are ready the app uses the
// browser's recogniser; with no internet it simply stays that way.
import { mkdirSync, existsSync, writeFileSync, renameSync, rmSync, createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ASR_MODELS, VAD_URL, VAD_FILE } from './asr.mjs';

async function download(url, dest, timeoutMs) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

const untar = (arc, dir) => new Promise((resolve, reject) => {
  const p = spawn('tar', ['-xjf', arc, '-C', dir], { stdio: 'ignore' });
  p.on('error', reject);
  p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('tar failed (needs bzip2)'))));
});

/** Make sure the VAD and the chosen Parakeet model are in modelsDir. Resolves true when ready. */
export async function ensureModels({ modelsDir, model = 'standard', log = () => {}, timeoutMs = 15 * 60000 } = {}) {
  const spec = ASR_MODELS[model] || ASR_MODELS.standard;
  mkdirSync(modelsDir, { recursive: true });
  const vad = join(modelsDir, VAD_FILE);
  if (!existsSync(vad)) {
    log('downloading Silero VAD v6.2');
    await download(VAD_URL, vad + '.part', 120000);
    renameSync(vad + '.part', vad);
  }
  const dir = join(modelsDir, spec.dir);
  if (existsSync(dir)) return true;
  log(`downloading ${spec.name}`);
  const tmp = join(modelsDir, `.${spec.dir}-tmp`);
  const arc = join(modelsDir, `.${spec.dir}.tar.bz2`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    await download(spec.url, arc, timeoutMs);
    await untar(arc, tmp);
    rmSync(join(tmp, 'test_wavs'), { recursive: true, force: true });
    renameSync(tmp, dir); // appears only when complete, so a half download is never loaded
  } finally {
    rmSync(arc, { force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
  writeFileSync(join(dir, '.ready'), new Date().toISOString());
  log(`${spec.name} ready`);
  return true;
}

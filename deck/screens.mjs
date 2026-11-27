// Takes the deck screenshots from the real app with headless Chrome, at phone size.
//   node deck/screens.mjs      (starts its own server on a free port; needs Chrome or Edge)
// Writes deck/screens/1-voice.png, 2-notes.png, 3-medication.png, 4-family.png.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'deck/screens');
mkdirSync(OUT, { recursive: true });
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));
if (!chrome) { console.log('Chrome not found'); process.exit(1); }

const app = createApp({ speech: false });
await new Promise((r) => app.server.listen(0, r));
const base = `http://localhost:${app.server.address().port}`;

// Async spawn: the server above runs in this process and must keep answering Chrome.
function shot(url, file, ms) {
  const profile = join(tmpdir(), 'echo-shot-' + Math.random().toString(36).slice(2));
  return new Promise((resolve) => {
    const p = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${profile}`,
      '--window-size=500,1000', '--force-device-scale-factor=2', `--virtual-time-budget=${ms}`, `--screenshot=${join(OUT, file)}`, url], { stdio: 'ignore' });
    const kill = setTimeout(() => p.kill(), 60000);
    p.on('close', () => {
      clearTimeout(kill);
      try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome's crash handler may still hold a file; the OS temp cleaner removes it */ }
      console.log(existsSync(join(OUT, file)) ? `wrote ${file}` : `FAILED ${file}`);
      resolve();
    });
  });
}

await shot(`${base}/#shot=voice`, '1-voice.png', 4800);
await shot(`${base}/#shot=note`, '2-notes.png', 4000);
await shot(`${base}/#shot=ring`, '3-medication.png', 3500);
await shot(`${base}/#shot=family`, '4-family-setup.png', 9000); // makes the day and syncs it
await shot(`${base}/family.html#code=424242`, '4-family.png', 4000);
rmSync(join(OUT, '4-family-setup.png'), { force: true });
app.server.close();

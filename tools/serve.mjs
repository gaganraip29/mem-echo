// Local run without Docker: node tools/serve.mjs [port]  (same server the Docker image uses)
import { createApp } from '../server/server.mjs';

const port = Number(process.argv[2] || process.env.PORT || 8080);
const app = createApp({ dataDir: process.env.DATA_DIR || '' });
await app.load();
app.server.listen(port, () => {
  console.log(`Echo Yaad running at http://localhost:${port} · speech: ${app.asr.ready ? app.asr.model + ' + Silero VAD v6.2' : 'browser for now'}`);
  app.startSpeech();
});

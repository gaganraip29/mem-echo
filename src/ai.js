// ai.js — optional on-device AI summary.
// Recent Chrome desktop builds include a built-in Summarizer (Gemini Nano, runs on the device, no key).
// If it is present and ready we use it for conversation summaries; otherwise Echo's own
// rule-based summary is used. Nothing here ever sends data to a server we control.

export async function aiAvailable() {
  try {
    if (!('Summarizer' in self)) return false;
    return (await self.Summarizer.availability()) === 'available';
  } catch {
    return false;
  }
}

/** Returns up to 5 short key points, or null if on-device AI isn't available. */
export async function aiSummary(text) {
  if (!text || text.length < 200 || !(await aiAvailable())) return null;
  try {
    const s = await self.Summarizer.create({ type: 'key-points', format: 'plain-text', length: 'short' });
    const out = await s.summarize(text, { context: 'A conversation recorded by an older person who wants to remember it later.' });
    if (s.destroy) s.destroy();
    const points = out.split('\n').map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim()).filter(Boolean);
    return points.length ? points.slice(0, 5) : null;
  } catch {
    return null;
  }
}

// POST /api/speak  { text, tag }  ->  audio/mpeg
// Text-to-speech through ElevenLabs with a voice the owner designed there. Returns 503 when not
// configured, and the page then falls back to the browser's own voices.
const { json, readBody, hasAccess, timedFetch } = require('./_util');

// eleven_v4_turbo is the current low-latency model (eleven_turbo_v2_5 is deprecated). Override with ELEVENLABS_MODEL.
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_v4_turbo';

// Looser, rougher delivery for slips and dreams.
const SETTINGS = {
  fact: { stability: 0.45, similarity_boost: 0.8, style: 0.35 },
  trace: { stability: 0.4, similarity_boost: 0.8, style: 0.45 },
  slip: { stability: 0.3, similarity_boost: 0.8, style: 0.55 },
  dream: { stability: 0.25, similarity_boost: 0.8, style: 0.7 },
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!hasAccess(req)) return json(res, 401, { error: 'access code required' });
  const key = process.env.ELEVENLABS_API_KEY;
  const voice = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voice) return json(res, 503, { error: 'tts not configured' });
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad json' });
  }
  const text = String(body.text || '').trim().slice(0, 420);
  if (!text) return json(res, 400, { error: 'text required' });
  const settings = SETTINGS[body.tag] || SETTINGS.fact;
  const call = (voice_settings) =>
    timedFetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify(voice_settings ? { text, model_id: MODEL, voice_settings } : { text, model_id: MODEL }),
      },
      20000
    );
  try {
    let r = await call(settings);
    // some models restrict the voice settings: if it is refused as a bad request, try once with the defaults
    if (r.status === 400 || r.status === 422) r = await call(null);
    if (!r.ok) {
      // pass ElevenLabs' own reason along (never the key): "voice not found", "quota exceeded", "missing permission"...
      let reason = '';
      try {
        const j = JSON.parse(await r.text());
        const d = j.detail || j;
        reason = typeof d === 'string' ? d : [d.status, d.message].filter(Boolean).join(': ');
      } catch {
        /* no readable body */
      }
      reason = reason.replace(key, '***').slice(0, 200);
      console.error(`elevenlabs ${r.status} model=${MODEL} voice=${voice} ${reason}`);
      return json(res, 502, { error: `tts error ${r.status}${reason ? ' - ' + reason : ''}` });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('content-type', 'audio/mpeg');
    res.setHeader('cache-control', 'no-store');
    res.end(buf);
  } catch (e) {
    json(res, 502, { error: 'tts failed: ' + (e && e.message) });
  }
};

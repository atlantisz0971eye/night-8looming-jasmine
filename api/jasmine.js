// POST /api/jasmine  { utterance, state, candidates, history }  ->  { say, actions, dropped }
// Jasmine, the one you talk to (DeepSeek). The same access code as the other paid endpoints (header x-ants-code); with no code configured it stays off.
// She answers in words and asks for actions from a short list (see api/_agent.js); what she asks for is checked here and again by the page. The key is DEEPSEEK_API_KEY on the server.
const { json, readBody, hasAccess, timedFetch } = require('./_util');
const agent = require('./_agent');

async function callDeepSeek(system, user, fetcher) {
  const r = await fetcher((process.env.DEEPSEEK_BASE || 'https://api.deepseek.com') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.4, max_tokens: 500, response_format: { type: 'json_object' } }),
  }, 25000);
  if (!r.ok) throw new Error('DeepSeek answered ' + r.status);
  const data = await r.json();
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}

module.exports = async (req, res, deps = {}) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!hasAccess(req)) return json(res, 401, { error: 'access code required' });
  if (!process.env.DEEPSEEK_API_KEY) return json(res, 503, { error: 'model not configured' });
  let body; try { body = await readBody(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const utterance = agent.clean(body.utterance, 300);
  if (!utterance) return json(res, 400, { error: 'nothing was said' });
  const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 60) : [], fetcher = deps.fetch || timedFetch;
  let raw;
  try { raw = await callDeepSeek(agent.SYSTEM, agent.userMessage({ utterance, state: body.state, candidates, history: body.history, twin: body.twin }), fetcher); }
  catch (e) { return json(res, 502, { error: 'jasmine could not be reached: ' + String((e && e.message) || e) }); }
  const reply = agent.parseReply(raw);
  if (!reply.ok) return json(res, 502, { error: 'jasmine did not answer in the form asked: ' + reply.error });
  const vetted = agent.vet(reply.actions, candidates), resolved = await agent.resolve(vetted.actions, fetcher);
  json(res, 200, { say: reply.say, actions: resolved.actions, dropped: [...vetted.dropped, ...resolved.dropped], model: process.env.DEEPSEEK_MODEL || 'deepseek-chat' });
};
module.exports.internals = { callDeepSeek };

// POST /api/jasmine  { utterance, state, candidates, history }  ->  { say, actions, dropped }
// Jasmine, the one you talk to (DeepSeek). With the owner's access code (header x-ants-code) without limit; without it, within the public allowance (api/_quota.js).
// She answers in words and asks for actions from a short list (see api/_agent.js); what she asks for is checked here and again by the page. The key is DEEPSEEK_API_KEY on the server.
const { json, readBody, timedFetch } = require('./_util');
const quota = require('./_quota');
const agent = require('./_agent');

async function callDeepSeek(system, user, fetcher, meter = null) {
  const r = await fetcher((process.env.DEEPSEEK_BASE || 'https://api.deepseek.com') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.4, max_tokens: 500, response_format: { type: 'json_object' } }),
  }, 25000);
  if (!r.ok) throw new Error('DeepSeek answered ' + r.status);
  const data = await r.json();
  if (meter && data.usage) for (const k of ['prompt_tokens', 'completion_tokens', 'prompt_cache_hit_tokens']) meter[k] = (meter[k] || 0) + Number(data.usage[k] || 0);
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}

module.exports = async (req, res, deps = {}) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!process.env.DEEPSEEK_API_KEY) return json(res, 503, { error: 'model not configured' });
  const adm = await quota.admit(req, 'jasmine', deps.fetch ? { fetcher: deps.fetch } : {});
  if (!adm.ok) return json(res, adm.status, { error: adm.error, quota: adm.scope });
  const meter = {};
  let body; try { body = await readBody(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const utterance = agent.clean(body.utterance, 300);
  if (!utterance) return json(res, 400, { error: 'nothing was said' });
  const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 60) : [], fetcher = deps.fetch || timedFetch, visited = agent.cleanVisited(body.visited);
  // one round: ask, read, check, find the points of the places she named; and which of her own choices are places Yasmine has already been to
  const round = async (rejected) => {
    const reply = agent.parseReply(await callDeepSeek(agent.SYSTEM, agent.userMessage({ utterance, state: body.state, candidates, history: body.history, twin: body.twin, visited, rejected }), fetcher, meter));
    if (!reply.ok) throw Object.assign(new Error(reply.error), { form: true });
    const vetted = agent.vet(reply.actions, candidates, { utterance }), resolved = await agent.resolve(vetted.actions, fetcher);
    return { say: reply.say, actions: resolved.actions, dropped: [...vetted.dropped, ...resolved.dropped], hits: agent.visitedHits(resolved.actions, candidates, visited) };
  };
  let r;
  try { r = await round(); }
  catch (e) { await quota.charge(adm, meter, deps.fetch ? { fetcher: deps.fetch } : {}); return json(res, 502, { error: e.form ? 'jasmine did not answer in the form asked: ' + e.message : 'jasmine could not be reached: ' + String((e && e.message) || e) }); }
  // she chose a place that Yasmine has been to: she is told so and asked once more; if she does it again the move is dropped, with the reason
  let retried = false;
  if (r.hits.length) { retried = true; try { r = await round(r.hits); } catch { /* the first answer stands, and its hits are dropped below */ } }
  const actions = r.actions.filter((a) => !r.hits.some((h) => h.action === a)), dropped = [...r.dropped];
  for (const h of r.hits) dropped.push({ do: h.do, why: `${h.name || 'that place'} is somewhere she has already been: ${h.why}` });
  await quota.charge(adm, meter, deps.fetch ? { fetcher: deps.fetch } : {});
  json(res, 200, { say: r.say, actions, dropped, retried, model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', ...(adm.admin ? {} : { remaining: adm.remaining }) });
};
module.exports.internals = { callDeepSeek };

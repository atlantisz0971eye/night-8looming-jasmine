// Talking to Jasmine, Yasmine's twin, from the page: a button that listens (the browser's speech recognition), a box to type in, an OPEN MIC switch for a room, her answer as words on the screen
// and in a voice, and what she did. The page gives this its hands (host): the places, the numbers, the twin's packet of everything about Yasmine, and the one thing that carries out a step.
// What a step may be is decided in web/agent.js, and nothing here can touch Yasmine's body or mind.
// The microphone is on only while TALK says LISTENING, or while OPEN MIC is on (and then MIC OPEN is written at the top of the screen whatever else is shown). The browser's own speech service
// hears the sound (Chrome and Safari send it to their makers' servers); only the words are sent on, to Jasmine's model (DeepSeek), with what she knows of Yasmine.
import { askJasmine, plan, describe, DREAM_WORDS } from './agent.js';
import { pickVoice, Voice } from './voice.js';

const CJK = /[㐀-鿿぀-ヿ가-힯]/;
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
// Listening. A question is sent when the speaker has paused for PAUSE_MS (not at the recogniser's first 'final', which comes at any breath), and an open
// microphone sends at most one in GAP_MS; what is paid for is limited by the server (api/_quota.js). While she speaks out loud the microphone is shut: the
// browser's recogniser has no echo cancellation, and through a speaker it hears her and sends her own words back to her. Tapping TALK cuts her off.
// With headphones on (HEADPHONES in TALK) an open microphone listens while she speaks, and talking over her stops her (barge-in).
// For a moment after she stops (TAIL_MS) what is heard is dropped if it is mostly her own last words.
const PAUSE_MS = 1200, GAP_MS = 1500, ECHO_SHARE = 0.5, TAIL_MS = 2500, REOPEN_MS = 700;
const wordsOf = (t) => String(t).toLowerCase().normalize('NFKC').match(/[\p{Script=Han}]|[\p{L}\p{N}']+/gu) || [];

export function initJasmine(host) {
  const $ = (id) => document.getElementById(id);
  const talk = $('jas-talk'), text = $('jas-text'), send = $('jas-send'), note = $('jas-note'), say = $('jas-say'), lang = $('jas-lang'), codeRow = $('jas-code-row'), codeIn = $('jas-code'), openSw = $('jas-open'), live = $('jas-live');
  if (!talk || !text) return null;
  const history = []; let busy = false, rec = null, listening = false, fade = null, speaking = false, openMic = false, lastAsk = 0, lastSaid = '', saidUntil = 0, pending = '', cutSpeech = null, headphones = false;
  try { headphones = localStorage.getItem('ants_headphones') === '1'; } catch { /* not kept */ }
  let keptLang = null; try { keptLang = localStorage.getItem('ants_jas_lang'); } catch { /* not kept */ }
  lang.value = keptLang === 'zh-CN' || keptLang === 'en-GB' ? keptLang : /^zh/i.test(navigator.language || '') ? 'zh-CN' : 'en-GB';
  lang.addEventListener('change', () => { try { localStorage.setItem('ants_jas_lang', lang.value); } catch { /* not kept */ } if (listening) { rec.onend = null; stopRec(); listening = false; startRec(); } });
  // the scrollback in TALK: what was said to her, what was done, and what she said; and, under it, a line of what is happening now (status)
  const entries = [{ cls: 'dim', t: note.textContent.trim() }]; let status = '';
  const render = () => { note.textContent = ''; for (const e of status ? [...entries, { cls: '', t: status }] : entries) { const d = document.createElement('div'); if (e.cls) d.className = e.cls; d.textContent = e.t; note.appendChild(d); } note.scrollTop = note.scrollHeight; };
  const setNote = (t) => { status = t; render(); };
  const log = (cls, t) => { entries.push({ cls, t }); if (entries.length > 80) entries.splice(1, entries.length - 80); render(); };
  const caption = (t, ms) => { say.textContent = t; say.classList.toggle('on', Boolean(t)); clearTimeout(fade); if (t) fade = setTimeout(() => say.classList.remove('on'), ms ?? Math.max(6000, t.length * 110)); };

  // Her voice: ElevenLabs through /api/speak (the same access code, and ELEVENLABS_JASMINE_VOICE_ID if the owner set a voice for her, else the narrator's), and when that cannot be had
  // the browser's own voice, with the reason shown, so that a silent or different voice is never a mystery. The promise ends when she has finished speaking.
  const voice = new Voice({ getCode: host.code });
  const localSpeak = (t) => new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t), vs = speechSynthesis.getVoices(), zh = CJK.test(t);
    const v = zh ? vs.find((x) => /^zh/i.test(x.lang)) : pickVoice(vs);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = zh ? 'zh-CN' : 'en-GB';
    u.rate = 0.95; u.pitch = 0.9; u.onend = u.onerror = () => resolve(); speechSynthesis.speak(u);
    setTimeout(resolve, 5000 + t.length * 250);   // a voice that never finishes must not keep the microphone shut
  });
  async function speak(t) {
    if (!t) return;
    voice.stop(); let why = ''; lastSaid = t; speaking = true; if (openMic && headphones) startRec(); else { clearHeard(); stopRec(); }   // through a speaker the microphone would hear her: it is shut while she speaks
    try {
      try {
        const r = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ants-code': host.code() }, body: JSON.stringify({ text: t, voice: 'jasmine' }) });
        if (r.ok) {
          const url = URL.createObjectURL(await r.blob()); voice.el = voice.el || new Audio(); voice.el.src = url;
          await new Promise((resolve, reject) => { cutSpeech = () => { voice.el.pause(); URL.revokeObjectURL(url); resolve(); }; voice.el.onended = () => { URL.revokeObjectURL(url); resolve(); }; voice.el.onerror = () => reject(new Error('the audio could not be played')); voice.el.play().catch(reject); setTimeout(resolve, 8000 + t.length * 300); });
          return;
        }
        const j = await r.json().catch(() => ({})); why = j.error || 'status ' + r.status;
      } catch (e) { why = String((e && e.message) || e); }
      log('dim', `· ElevenLabs voice not used (${why.slice(0, 140)}): the browser's voice instead`);
      await localSpeak(t);
    } finally { speaking = false; cutSpeech = null; saidUntil = Date.now() + TAIL_MS; if (openMic) setTimeout(() => { if (!speaking) startRec(); }, headphones ? 0 : REOPEN_MS); }   // her last words may still be in the room for a moment
  }

  async function submit(utterance) {
    utterance = String(utterance || '').trim(); if (!utterance || busy) return;
    const code = host.code();
    // without the code she still answers, within the free allowance; the server says when that is not so
    busy = true; talk.disabled = send.disabled = true; log('you', '› ' + utterance); setNote('…'); caption('“' + utterance + '”', 3000);
    try {
      const cands = await host.cands(), twin = host.twin ? await host.twin() : null, visited = host.visited ? await host.visited() : [], r = await askJasmine({ utterance, state: host.state(), cands, history, twin, visited, code });
      if (!r.ok) {
        setNote(''); if (r.status === 401) { codeRow.hidden = false; log('bad', code ? 'The access code is not right.' : 'Jasmine needs the access code.'); if (!code) codeIn.focus(); }
        else if (r.status === 429 && r.quota === 'gap') log('bad', 'Too fast: give her a moment.');
        else if (r.status === 429) log('bad', r.quota === 'site' ? 'Jasmine is resting: the free conversations for today are used up. She is back tomorrow.' : 'That is all the free conversation for today. She is back tomorrow.');
        else log('bad', r.error || 'Jasmine did not answer.');
        return;
      }
      const { steps, notes } = plan(r.actions, cands, { utterance }), did = [], failed = [];
      for (const s of steps) {
        try {
          // a place she chose out of her own knowledge is looked at before Yasmine is put there: not somewhere she has been, and not a place where Wikipedia has almost nothing (host.check)
          let seen = '';
          if (s.own && host.check) {
            const k = await host.check(s.dest);
            if (k.visited) { failed.push(`${s.dest.name} is somewhere she has already been (${k.why})`); continue; }
            if (k.thin) { failed.push(`only ${k.count} Wikipedia article${k.count === 1 ? '' : 's'} within 500 m of ${s.dest.name}: she was not put there`); continue; }
            seen = k.count == null ? ' (the Wikipedia probe did not answer: not checked)' : ` (${k.count} Wikipedia articles within 500 m)`;
          }
          did.push(describe(s) + seen + (await host.apply(s) || ''));
        } catch (e) { failed.push(String(e.message || e)); }
      }
      // what she says is true of what happened: if she asked for something and none of it was done (or one thing failed), her own words are not spoken, the failure is
      const wanted = r.actions.length + r.dropped.length > 0, why = [...failed, ...(wanted && !steps.length ? [...notes, ...r.dropped.map((d) => d.why || String(d))] : [])];
      // a dream that was had is always said aloud, so that what the room hears matches what happened: her own words if they say so, else a plain line
      const dreamt = did.some((d) => d.startsWith('a dream')), zh = CJK.test(utterance);
      const said = (why.length ? (zh ? '没有做成：' : 'Not done: ') + why.join(zh ? '；' : '; ') : r.say) + (dreamt && !DREAM_WORDS.test(r.say) ? (zh ? ' 她要做梦了。' : ' She is going to dream now.') : '');
      setNote('');
      for (const d of did) log('did', '→ ' + d);
      for (const n of failed) log('bad', '✗ ' + n);
      for (const n of notes) log('dim', '· ' + n);
      for (const d of r.dropped) log('dim', '· ' + (d.why || d));
      if (!did.length && !failed.length && !notes.length && !r.dropped.length && !twin) log('dim', '· no action (she could not see Yasmine\'s inner state: the background mind is an older version)');
      log('her', '◇ ' + said); caption(said); speak(said);
      history.push({ you: utterance, say: said }); if (history.length > 12) history.shift();
      text.value = ''; if (steps.length && !failed.length && host.done) host.done();
    } catch (e) { setNote(''); log('bad', 'Jasmine failed: ' + (e.message || e)); }
    finally { busy = false; talk.disabled = send.disabled = false; if (pending) { const p = pending; pending = ''; setTimeout(() => submit(p), 0); } }   // what was said while she was thinking is asked now
  }

  // ---- listening: one question at a time (TALK), or all the time (OPEN MIC). Both listen continuously and send what was said after a pause.
  let heard = '', interim = '', pauseTimer = null;
  // what is heard is her own voice coming back: most of its words are in what she is saying, or has just said
  // (by pairs of words in a row, not single words: a question that shares 'is' and 'she' with what she said is still a question)
  const pairs = (t) => { const w = wordsOf(t); const out = []; for (let i = 0; i + 1 < w.length; i++) out.push(w[i] + ' ' + w[i + 1]); return out.length ? out : w; };
  // a recogniser hearing a speaker gets her words half right, so: most of its word pairs are hers, or (in a long enough stretch) most of its longer words are
  const isEcho = (t) => {
    if (!lastSaid || (!speaking && Date.now() > saidUntil)) return false;
    const p = pairs(t), mine = new Set(pairs(lastSaid)); if (p.length && p.filter((x) => mine.has(x)).length / p.length >= ECHO_SHARE) return true;
    const long = wordsOf(t).filter((w) => w.length >= 4 || /\p{Script=Han}/u.test(w)), hers = new Set(wordsOf(lastSaid));
    return long.length >= 3 && long.filter((w) => hers.has(w)).length / long.length >= 0.7;
  };
  function clearHeard() { clearTimeout(pauseTimer); pauseTimer = null; heard = ''; interim = ''; }
  const enough = (t) => (CJK.test(t) ? t.replace(/\s/g, '').length >= 2 : wordsOf(t).length >= 2);
  function stopSpeaking() { if (cutSpeech) { const c = cutSpeech; cutSpeech = null; c(); } if ('speechSynthesis' in window) speechSynthesis.cancel(); voice.stop(); }
  // the speaker has paused: send what they said (or keep it, if she is still thinking about the last thing)
  function flush() {
    clearTimeout(pauseTimer); pauseTimer = null;
    const t = (heard + ' ' + interim).replace(/\s+/g, ' ').trim(); heard = ''; interim = '';
    if (!t || !enough(t) || isEcho(t)) return;
    text.value = t;
    if (busy) { pending = t; setNote('…heard: she will answer that next'); return; }
    if (openMic && Date.now() - lastAsk < GAP_MS) { pending = t; setTimeout(() => { if (pending && !busy) { const p = pending; pending = ''; submit(p); } }, GAP_MS); return; }
    lastAsk = Date.now(); submit(t);
    if (!openMic) stopRec();   // TALK: one question
  }
  function stopRec() { if (rec && listening) { try { rec.stop(); } catch { /* already stopped */ } } }
  function startRec() {
    if (!SR || listening) return;
    if (speaking && !(openMic && headphones)) return;
    rec = new SR(); rec.lang = lang.value; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      if (speaking && !headphones) { clearHeard(); return; }   // a recogniser that is still closing while she starts: nothing it hears now is anyone else
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) heard += ' ' + r[0].transcript; else interim += ' ' + r[0].transcript; }
      const now = (heard + ' ' + interim).trim();
      if (!openMic || !speaking) text.value = now;
      // someone is talking over her (and it is not her own voice): she stops and listens
      if (speaking && headphones && enough(now) && !isEcho(now)) { stopSpeaking(); setNote('…listening'); }
      clearTimeout(pauseTimer); pauseTimer = setTimeout(flush, PAUSE_MS);
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setNote('The microphone is not allowed for this page.'); setOpen(false); } else if (e.error !== 'no-speech' && e.error !== 'aborted') setNote('Could not listen: ' + e.error); };
    // the recogniser stops by itself now and then (a long silence, a minute's limit): an open microphone starts again; TALK sends what it has
    rec.onend = () => { listening = false; if (heard || interim) flush(); talk.classList.toggle('on', openMic); talk.textContent = openMic ? 'MIC OPEN' : 'TALK'; if (openMic) setTimeout(startRec, 250); };
    try { rec.start(); listening = true; talk.classList.add('on'); talk.textContent = openMic ? 'MIC OPEN' : 'LISTENING…'; if (!openMic) setNote(''); } catch (e) { setNote('Could not listen: ' + (e.message || e)); }
  }
  function toggleListen() {
    if (!SR) { setNote('This browser cannot listen; type instead.'); return; }
    if (openMic) { setOpen(false); return; }
    if (listening) { flush(); stopRec(); return; }   // a second tap: what was said so far is sent
    if (speaking) stopSpeaking();
    startRec();
  }
  function setOpen(on) {
    if (on && !SR) { setNote('This browser cannot listen; type instead.'); if (openSw) openSw.checked = false; return; }
    openMic = on; if (openSw) openSw.checked = on; if (live) live.hidden = !on; document.body.classList.toggle('mic-open', on);
    if (on) { voice.unlock(); if (listening) { rec.onend = null; stopRec(); listening = false; } startRec(); setNote(headphones ? 'Open microphone: she answers what she hears, and stops when you talk over her. Switch it off here.' : 'Open microphone: she answers what she hears; while she speaks she does not listen (tap TALK to cut her off). Switch it off here.'); }
    else { stopRec(); talk.classList.remove('on'); talk.textContent = 'TALK'; }
  }

  const hp = $('jas-headphones');
  if (hp) { hp.checked = headphones; hp.onchange = () => { headphones = hp.checked; try { localStorage.setItem('ants_headphones', headphones ? '1' : '0'); } catch { /* not kept */ } }; }
  talk.onclick = () => { voice.unlock(); toggleListen(); };   // a phone plays sound only from what a tap started
  send.onclick = () => { voice.unlock(); submit(text.value); };
  if (openSw) openSw.onchange = () => setOpen(openSw.checked);
  if (live) live.onclick = () => setOpen(false);
  text.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(text.value); });   // typing here is not a shortcut for the page
  codeIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { host.setCode(codeIn.value.trim()); codeIn.value = ''; codeRow.hidden = true; setNote('Code kept on this device. Ask again.'); } });
  codeRow.hidden = Boolean(host.code());
  if (!SR) { talk.title = 'this browser cannot listen'; if (openSw) openSw.disabled = true; }
  // leaving the page: the microphone and her voice stop
  const stop = () => { try { setOpen(false); } catch { /* not open */ } try { voice.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* none */ } };
  return { submit, toggleListen, setOpen, stop };
}

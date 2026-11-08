// Who this browser is to the paid endpoints, when it has no access code: a random id kept in this browser only (no name, no account),
// so that the free allowance (api/_quota.js) can be counted per visitor. Sent as x-ants-visitor beside the code, if there is one.
let id = null;
export function visitorId() {
  if (id) return id;
  try { id = localStorage.getItem('ants_visitor'); } catch { /* storage refused */ }
  if (!id || !/^[a-z0-9]{16,40}$/i.test(id)) {
    const b = new Uint8Array(12); (globalThis.crypto || { getRandomValues: (a) => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(b);
    id = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('ants_visitor', id); } catch { /* it lasts as long as the page, then */ }
  }
  return id;
}
export const paidHeaders = (code = '') => ({ 'x-ants-code': code || '', 'x-ants-visitor': visitorId() });

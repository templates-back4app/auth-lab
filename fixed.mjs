// The same backend with the corrected settings (parse-config.fixed.json):
// verification required, five wrong passwords lock an account for a minute,
// /login and /requestPasswordReset are rate limited, sessions are revoked when
// the password is reset. Every answer below is a request, not a setting.
import { anon, owner, call, waitUp, APP } from './client.mjs';
import { readFileSync } from 'node:fs';

await waitUp();
const line = (q, a) => console.log(`    ${q.padEnd(52)}${a}`);
const head = (t) => { console.log(''); console.log(`    ${t}`); };
const err = (r) => r.json?.error ?? r.text.slice(0, 80);
const outbox = () => { try { return readFileSync(new URL('./outbox/mail.log', import.meta.url), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); } catch { return []; } };
const mailFor = async (to, kind, after) => {
  for (let i = 0; i < 50; i++) {
    const m = outbox().slice(after).filter((x) => x.to === to && x.kind === kind).pop();
    if (m) return m;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
};
const fn = (name, session) => call('POST', `/functions/${name}`, { session, body: {} });
const notes = (session) => anon.get('/classes/Note', { session });
const signIn = (u, p) => anon.get(`/login?username=${u}&password=${encodeURIComponent(p)}`);
const state = JSON.parse(readFileSync(new URL('./outbox/state.json', import.meta.url), 'utf8'));

// Notes are readable by signed-in users only (class-level permission).
await owner.put('/schemas/Note', { classLevelPermissions: {
  find: { requiresAuthentication: true }, get: { requiresAuthentication: true },
  count: {}, create: {}, update: {}, delete: {}, addField: {} } }).then(async (r) => {
  if (!r.ok) await owner.post('/schemas/Note', { className: 'Note', fields: { owner: { type: 'Pointer', targetClass: '_User' } },
    classLevelPermissions: { find: { requiresAuthentication: true }, get: { requiresAuthentication: true },
      count: {}, create: {}, update: {}, delete: {}, addField: {} } });
});

// ── a brand-new account, before and after the address is proved ─────────────
head('A NEW ACCOUNT, BEFORE THE ADDRESS IS PROVED');
let mark = outbox().length;
const made = await anon.post('/users', { username: 'eve', password: 'correct-horse-6', email: 'eve@example.com' });
line('sign-up:', made.ok ? 'accepted' : `refused — ${err(made)}`);
line('session returned with the sign-up:', made.json?.sessionToken ? 'yes' : 'no');
const early = await signIn('eve', 'correct-horse-6');
line('signing in before verifying:', early.ok ? 'accepted' : `refused — ${err(early)}`);
const n0 = await notes(), w0 = await fn('whoami');
line('reading Note with no session:', n0.ok ? 'allowed' : `refused — ${err(n0)}`);
line('calling whoami with no session:', w0.ok ? 'allowed' : `refused — ${err(w0)}`);
const vmail = await mailFor('eve@example.com', 'verification', mark);
line('verification mail sent to the address:', vmail ? 'yes' : 'no');

head('AFTER FOLLOWING THE LINK IN THE MAIL');
const v = await fetch(vmail.link, { redirect: 'manual' });
line('the link answered:', `${v.status} → ${(v.headers.get('location') ?? '').replace(/\?.*/, '').split('/').pop()}`);
const eve = await signIn('eve', 'correct-horse-6');
line('signing in:', eve.ok ? 'accepted' : `refused — ${err(eve)}`);
line('reading Note:', (await notes(eve.json?.sessionToken)).ok ? 'allowed' : 'refused');
line('calling whoami / myNotes:', `${(await fn('whoami', eve.json?.sessionToken)).ok ? 'allowed' : 'refused'} / ${(await fn('myNotes', eve.json?.sessionToken)).ok ? 'allowed' : 'refused'}`);

// ── a session issued before the setting was switched on ─────────────────────
head('A SESSION ISSUED BEFORE VERIFICATION WAS REQUIRED (dora, never verified)');
const dora = state.doraSession;
const again = await signIn('dora', 'correct-horse-4');
line('signing in again now:', again.ok ? 'accepted' : `refused — ${err(again)}`);
line('the old session, /users/me:', (await anon.get('/users/me', { session: dora })).ok ? 'still works' : 'refused');
line('the old session, reading Note:', (await notes(dora)).ok ? 'still allowed' : 'refused');
line('the old session, whoami (session only):', (await fn('whoami', dora)).ok ? 'still allowed' : 'refused');
const dn = await fn('myNotes', dora);
line('the old session, myNotes (checks emailVerified):', dn.ok ? 'allowed' : `refused — ${err(dn)}`);
const sessions = await owner.get(`/sessions?where=${encodeURIComponent(JSON.stringify({ user: { __type: 'Pointer', className: '_User', objectId: state.doraId } }))}`);
for (const s of sessions.json.results) await owner.del(`/sessions/${s.objectId}`);
line(`revoking her ${sessions.json.results.length} session(s) with the master key:`, (await anon.get('/users/me', { session: dora })).ok ? 'old session still works' : 'old session refused');

// ── lockout ─────────────────────────────────────────────────────────────────
head('SIX WRONG PASSWORDS FOR ONE ACCOUNT (lockout: 5, for 1 minute)');
const tries = [];
for (let i = 1; i <= 6; i++) tries.push(await signIn('eve', `wrong-${i}`));
tries.forEach((r, i) => line(`attempt ${i + 1}:`, err(r)));
const afterLock = await signIn('eve', 'correct-horse-6');
line('the correct password, straight afterwards:', afterLock.ok ? 'accepted' : `refused — ${err(afterLock)}`);
let ghost; for (let i = 1; i <= 6; i++) ghost = await signIn('nobody-at-all', `wrong-${i}`);
line('the 6th wrong password for a username nobody has:', err(ghost));

// ── reset: unlocks, revokes sessions, single use ────────────────────────────
head('PASSWORD RESET (eve still holds the session from her verified sign-in)');
mark = outbox().length;
const rq = await anon.post('/requestPasswordReset', { email: 'eve@example.com' });
line('asking for a reset:', rq.ok ? 'accepted' : `refused — ${err(rq)}`);
const rmail = await mailFor('eve@example.com', 'password-reset', mark);
const u = new URL(rmail.link);
const form = (pw) => new URLSearchParams({ new_password: pw, token: u.searchParams.get('token'), username: u.searchParams.get('username') ?? 'eve' });
const doReset = (pw) => fetch(`${APP.base}/apps/${APP.appId}/request_password_reset`, {
  method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(pw) });
const r1 = await doReset('correct-horse-7');
line('setting a new password through the link:', `${r1.status} → ${(r1.headers.get('location') ?? '').replace(/\?.*/, '').split('/').pop()}`);
line('the session from before the reset:', (await anon.get('/users/me', { session: eve.json?.sessionToken })).ok ? 'still works' : 'refused — revoked');
const r2 = await doReset('attacker-chosen-1');
line('using the same link a second time:', `${r2.status} → ${(r2.headers.get('location') ?? '').replace(/\?.*/, '').split('/').pop()}`);
line('signing in with the old password:', (await signIn('eve', 'correct-horse-6')).ok ? 'accepted' : 'refused');
line('signing in with the second-use password:', (await signIn('eve', 'attacker-chosen-1')).ok ? 'accepted' : 'refused');
const fresh = await signIn('eve', 'correct-horse-7');
line('signing in with the new password (lock lifted):', fresh.ok ? 'accepted' : `refused — ${err(fresh)}`);

head('SIGNING OUT');
await call('POST', '/logout', { session: fresh.json?.sessionToken });
line('the session after /logout:', (await anon.get('/users/me', { session: fresh.json?.sessionToken })).ok ? 'still works' : 'refused — revoked');

console.log('');

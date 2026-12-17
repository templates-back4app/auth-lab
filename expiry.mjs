// parse-config.expiry.json sets sessionLength to five seconds, so the lab can
// watch a session expire instead of taking the setting's word for it.
import { anon, waitUp } from './client.mjs';

await waitUp();
const line = (q, a) => console.log(`    ${q.padEnd(52)}${a}`);
const s = await anon.get('/login?username=eve&password=correct-horse-7');
const tok = s.json?.sessionToken;
line('signing in (session length: 5 seconds):', s.ok ? 'accepted' : `refused — ${s.json?.error}`);
line('the session, immediately:', (await anon.get('/users/me', { session: tok })).ok ? 'works' : 'refused');
await new Promise((r) => setTimeout(r, 7000));
const later = await anon.get('/users/me', { session: tok });
line('the same session, 7 seconds later:', later.ok ? 'still works' : `refused — ${later.json?.error}`);
console.log('');

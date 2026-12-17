// Do the responses differ between an account that exists and one that does not?
// Same status and same body are necessary, not sufficient: time is a signal too.
// Requests are sequential and interleaved (known, unknown, known, ...) so drift
// in the machine affects both sides equally. Runs against the verify backend.
import { anon, waitUp } from './client.mjs';

await waitUp();
const line = (q, a) => console.log(`    ${q.padEnd(48)}${a}`);
const N = Number(process.env.N ?? 30);
await anon.post('/users', { username: 'erin', password: 'correct-horse-5', email: 'erin@example.com' });

const timed = async (fn) => { const t = performance.now(); const r = await fn(); return { ms: performance.now() - t, status: r.status, body: r.text }; };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
async function compare(label, known, unknown) {
  await known(); await unknown(); // warm-up, not counted
  const a = [], b = [];
  for (let i = 0; i < N; i++) { a.push(await timed(known)); b.push(await timed(unknown)); }
  const same = (k) => new Set([...a, ...b].map((r) => r[k])).size === 1;
  console.log(`    ${label}`);
  line('  same HTTP status for both:', same('status') ? `yes (${a[0].status})` : `no — ${a[0].status} vs ${b[0].status}`);
  line('  same response body for both:', same('body') ? 'yes' : 'no');
  line('  median time, account exists:', `${median(a.map((r) => r.ms)).toFixed(1)} ms`);
  line('  median time, no such account:', `${median(b.map((r) => r.ms)).toFixed(1)} ms`);
  console.log('');
}

console.log(`    (${N} interleaved requests per side)`);
console.log('');
await compare('password reset request',
  () => anon.post('/requestPasswordReset', { email: 'erin@example.com' }),
  () => anon.post('/requestPasswordReset', { email: 'nobody-at-all@example.com' }));
await compare('sign-in with a wrong password',
  () => anon.get('/login?username=erin&password=wrong'),
  () => anon.get('/login?username=nobody-at-all&password=wrong'));

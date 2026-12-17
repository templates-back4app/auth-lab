// Rate limits, on a freshly started server so nothing earlier has spent the
// window. Limits come from parse-config.fixed.json and are counted per IP.
import { anon, waitUp } from './client.mjs';

await waitUp();
const line = (q, a) => console.log(`    ${q.padEnd(52)}${a}`);
const head = (t) => { console.log(''); console.log(`    ${t}`); };
const signIn = (u, p) => anon.get(`/login?username=${u}&password=${encodeURIComponent(p)}`);
const login = (how, i) => how === 'POST'
  ? anon.post('/login', { username: 'nobody-at-all', password: `wrong-${i}` })
  : signIn('nobody-at-all', `wrong-${i}`);
head(`WRONG PASSWORDS AT AN ACCOUNT THAT DOES NOT EXIST (rateLimit requestPath "${process.env.LIMIT_PATH}", 30 a minute)`);
for (const [how, n] of [['POST', 40], ['GET', 150]]) {
  let answered = 0, limited = 0;
  for (let i = 0; i < n; i++) ((await login(how, i)).status === 429 ? limited++ : answered++);
  line(`${n} x ${how} /login — answered / refused with 429:`, `${answered} / ${limited}`);
}

if (process.env.LIMIT_PATH === '/login') process.exit(0);
head('TEN RESET REQUESTS FOR ONE ADDRESS (/requestPasswordReset: 3 an hour)');
let rOk = 0, rLimited = 0;
for (let i = 0; i < 10; i++) {
  const r = await anon.post('/requestPasswordReset', { email: 'eve@example.com' });
  if (r.status === 429) rLimited++; else if (r.ok) rOk++;
}
line('accepted / refused with 429:', `${rOk} / ${rLimited}`);
console.log('');

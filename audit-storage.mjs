// Stack: Node.js 22 | Parse Server REST API | File: audit-storage.mjs
//
// Does your app store a password you could read back? Run this against a
// staging or lab copy of the app, never production, after signing up ONE
// fictitious account through your app's own sign-up form with a throwaway
// password you generated for this test.
//
//   BASE=... APP_ID=... MASTER_KEY=... CLASS=Account \
//   AUDIT_EMAIL=audit-1@example.invalid AUDIT_PASSWORD=<the throwaway> node audit-storage.mjs
//
// It prints a verdict per field and nothing else: never the value, never the
// row. Delete the fictitious account when you are done.
const { BASE, APP_ID, MASTER_KEY, AUDIT_EMAIL, AUDIT_PASSWORD } = process.env;
const CLASS = process.env.CLASS ?? 'Account';
const EMAIL_FIELD = process.env.EMAIL_FIELD ?? 'email';
if (!BASE || !APP_ID || !MASTER_KEY || !AUDIT_EMAIL || !AUDIT_PASSWORD) {
  console.error('Set BASE, APP_ID, MASTER_KEY, AUDIT_EMAIL and AUDIT_PASSWORD.');
  process.exit(2);
}
const where = encodeURIComponent(JSON.stringify({ [EMAIL_FIELD]: AUDIT_EMAIL }));
const read = async (master) => {
  const headers = { 'X-Parse-Application-Id': APP_ID };
  if (master) headers['X-Parse-Master-Key'] = MASTER_KEY;
  const r = await fetch(`${BASE}/classes/${CLASS}?where=${where}&limit=1`, { headers });
  return r.ok ? (await r.json()).results[0] : null;
};
const HASH = /^(\$2[aby]\$\d\d\$|\$argon2(id|i|d)\$|\$scrypt\$|pbkdf2[_$])/;
const verdicts = (row) => Object.entries(row ?? {})
  .filter(([, v]) => typeof v === 'string')
  .map(([k, v]) => [k, v === AUDIT_PASSWORD ? 'plaintext detected' : HASH.test(v) ? 'hash detected' : null])
  .filter(([, v]) => v);

const row = await read(true);
if (!row) { console.log(`no ${CLASS} row with ${EMAIL_FIELD} = the audit address`); process.exit(1); }
const found = verdicts(row);
if (!found.length) console.log(`${CLASS}: no password-like value stored in this row`);
for (const [field, v] of found) console.log(`${CLASS}.${field}: ${v}`);
const open = await read(false);
console.log(`readable with only the app id: ${open ? `yes — ${verdicts(open).length} password-like field(s) returned` : 'no'}`);
process.exit(found.some(([, v]) => v === 'plaintext detected') ? 3 : 0);

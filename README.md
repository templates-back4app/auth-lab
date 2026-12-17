# auth-lab

A reproducible auth lab on a local Parse Server: the default login, the same
backend corrected (verification required, account lockout, rate limits, session
revocation and expiry), and a storage audit that prints only "plaintext
detected" or "hash detected", never a password.

**Local Parse Server 7.4.0 with MongoDB 7 in Docker, Node 22. Re-run twice from
clean on 17 December 2026 with identical outcomes (first measured 29 October
2026).** Local results; a managed backend can run a different version with
different defaults, so check the settings there before you rely on them.

> **Read the article:** [How to Secure AI-Generated Login Code: Passwords, Email Verification and Sessions](https://www.back4app.com/blog/why-ai-generated-login-code-is-unsafe?utm_source=github&utm_medium=repo&utm_campaign=auth-lab)

## What the "hand-written login" is

It is a reference implementation we wrote to reproduce a common pattern, not
the output of a particular AI model: `run.mjs` stores an account in a plain
`Account` class with `email` and `password` columns. No model or prompt was
tested. Everything else in the lab (guessing, verification, reset, sessions)
runs against Parse Server's built-in `/login`, `/users` and
`/requestPasswordReset`.

## Run it

```
./run.sh
```

Needs Docker and Node 22. The backend is destroyed and rebuilt every run, and
every account in it is fictitious.

## What it found

### Storage (verdicts only)

```
hand-written Account row, as stored:            plaintext detected
the built-in user row, as stored:               hash detected (bcrypt)
a stranger reading the Account table:           1 row(s) — password field included
```

### Default settings: guessing and verification

```
150 wrong passwords in a row:                   150 were answered, 0 were refused for trying
how long that took:                             2.5s — 60 guesses per second
sign-up, with verification switched on:         accepted, with a working session
signing in again, still unverified:             accepted
```

### Does a response reveal who has an account? (30 interleaved requests per side)

```
password reset, known vs unknown address:       same status (200), same body
sign-in with a wrong password:                  same status (404), same body
  median time, account exists:                  59–60 ms
  median time, no such account:                 2.1–2.2 ms
```

Same status and body are not enough: the wrong-password time differs by an
order of magnitude, and with a lockout configured the sixth attempt says
"locked" only for an account that exists.

### Corrected (`parse-config.fixed.json`)

```
new sign-up: session returned / sign-in before verifying:   no / refused — User email is not verified.
after following the link: sign-in, data, functions:         accepted / allowed / allowed
session issued BEFORE verification was required:            still works, until revoked
  ...myNotes, which checks emailVerified in Cloud Code:     refused
attempt 6 of 6 wrong passwords (lockout 5):                 locked, correct password refused
reset through the link: old session / link used twice:      revoked / refused
/logout, then the same session:                             refused
rateLimit "/login", 40 POST then 150 GET ?username=:   POST 30 answered, 10 refused; GET 150 answered, 0 refused
rateLimit "/login(.*)", the same requests:                POST 30 answered, 10 refused; GET 0 answered, 150 refused
10 reset requests (3 an hour):                              3 accepted / 7 refused with 429
sessionLength 5 s, the session 7 s later:                   refused — Session token is expired.
```

The rate limit matches against the URL including its query string, so on Parse
Server 7.4.0 a rule written as `"/login"` does not count `GET /login?username=…`.

## Audit your own app

`audit-storage.mjs` reads one fictitious account you created through your own
sign-up form, on a staging or lab copy, and prints a verdict per field. It never
prints or exports the value. If it says `plaintext detected` on production data,
treat it as an incident: restrict access to the table, move accounts to the
built-in user class (hashed), and force password resets.

## The pieces

| file | what it does |
| --- | --- |
| `run.mjs` | storage, guessing, and what an unverified account can do (defaults) |
| `verify.mjs` | the same backend with e-mail verification switched on |
| `enumerate.mjs` | status, body and timing for accounts that exist vs do not |
| `fixed.mjs` | the corrected flow: verification required, lockout, reset, sessions |
| `ratelimit.mjs` | the rate limits, on a freshly started server |
| `expiry.mjs` | a five-second session, watched until it expires |
| `audit-storage.mjs` | plaintext-or-hash check that prints verdicts only |
| `cloud/main.js` | `whoami` (session only) and `myNotes` (session + verified address) |
| `cloud/mail.js` | a mail adapter that writes to a file instead of sending |
| `parse-config*.json` | verification on; corrected; plain-path rate limit; short sessions |

// Cloud Code for the corrected configuration (parse-config.fixed.json).
//
// Two functions, so the lab can tell "signed in" apart from "signed in with a
// verified address":
//   whoami      requires a session, nothing else
//   myNotes     requires a session AND a verified address
//
// preventLoginWithUnverifiedEmail only refuses new logins. A session that was
// issued before you switched it on keeps working, so anything that matters
// checks emailVerified on the server as well.

Parse.Cloud.define('whoami', (req) => ({ username: req.user.get('username') }), {
  requireUser: true,
});

Parse.Cloud.define('myNotes', async (req) => {
  if (!req.user.get('emailVerified')) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'Verify your e-mail address first.');
  }
  const q = new Parse.Query('Note').equalTo('owner', req.user);
  return (await q.find({ sessionToken: req.user.getSessionToken() })).length;
}, { requireUser: true });

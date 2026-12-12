// THE TRACKING WEBHOOK — one URL every courier posts its updates to.
//
//   app.post('/api/shipments', express.text({ type: () => true, limit: '1mb' }), createWebhook({ key, receive, log }))
//
// Not behind sign-in: the caller is another system. OPEN while key() returns
// nothing; otherwise the caller must send it in the x-api-key header
// (Shiprocket: "Auth Token Type: x-api-key"; Delhivery's hook sends the same).
// Keep "shiprocket", "kartrocket", "sr" and "kr" out of the path: Shiprocket's
// form refuses URLs with them.
//
// ANSWERED 200 AT ONCE, then receive(update) runs: to a courier anything but a
// quick 200 is a failed delivery, so a slow database is never its problem.
//
// EVERY HIT is logged first, refused, malformed or blank, as one line of JSON
// with how it came and the body in full, so what a courier really sends is
// never a guess. Never the key: only whether one was sent.
var crypto = require('crypto');
var { readBody } = require('./body');

/** Length-independent, constant-time comparison of two strings. */
function sameKey(given, expected) {
  var a = crypto.createHash('sha256').update(String(given)).digest();
  var b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * @param {{
 *   key: () => string|undefined,              the x-api-key to demand (per company, per call); none: open
 *   receive: (update: object, req) => any,    the body as an object, after the 200
 *   log: { info: Function, warn: Function },
 *   label?: string                            the log lines' tag, default "couriers": "[couriers] hit {…}"
 * }} deps
 */
function createWebhook(deps) {
  if (!deps || typeof deps.receive !== 'function') throw new Error('createWebhook needs receive(update).');
  var log = deps.log || console;
  var tag = '[' + (deps.label || 'couriers') + ']';
  var keyOf = typeof deps.key === 'function' ? deps.key : function() { return undefined; };

  return function handle(req, res) {
    var body = readBody(req.body);
    // One line, the body in full: printed as an object, Node cuts it two levels
    // down (Delhivery's Status, and its StatusType, showed as [Object]).
    log.info(tag + ' hit ' + JSON.stringify({
      ip: req.ip,
      forwardedFor: req.get('x-forwarded-for') || null,
      contentType: req.get('content-type') || null,
      length: req.get('content-length') || null,
      userAgent: req.get('user-agent') || null,
      keySent: Boolean(req.get('x-api-key')),
      body: body.raw
    }));

    var key = keyOf(req);
    var given = req.get('x-api-key');
    if (key && (!given || !sameKey(given, key))) {
      log.warn(tag + ' refused a call without the right x-api-key', { ip: req.ip });
      return res.status(401).json({ error: 'Missing or wrong x-api-key.' });
    }
    if (!body.update) {
      // Refused, so the courier's own log shows it: not answered 200 and stored as blanks.
      var empty = body.raw === null || (typeof body.raw === 'string' && !body.raw.trim());
      return res.status(400).json({ error: empty ? 'The body was empty.' : 'Expected a JSON object.' });
    }

    res.status(200).json({ ok: true });
    setImmediate(function() {
      Promise.resolve().then(function() { return deps.receive(body.update, req); }).catch(function(err) {
        log.warn(tag + ' receiving an update failed: ' + (err && err.message ? err.message : err));
      });
    });
  };
}

module.exports = { createWebhook: createWebhook };

// ONE CALL TO A COURIER: Node's own fetch, a time limit, the caller's stop
// signal, and the answer read as JSON when it is JSON. Never throws for an
// HTTP status: the courier file decides what a status means.
var DEFAULT_TIMEOUT_MS = 20000;

function failed(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

/**
 * @param {object} req
 * @param {string} req.url
 * @param {string} [req.method]   GET
 * @param {object} [req.headers]
 * @param {object} [req.json]     sent as JSON
 * @param {string} [req.form]     sent as application/x-www-form-urlencoded, as given
 * @param {AbortSignal} [req.signal]
 * @param {number} [req.timeoutMs]
 * @returns {Promise<{ status: number, body: any }>}
 */
async function send(req) {
  var headers = Object.assign({ accept: 'application/json' }, req.headers || {});
  var body;
  if (req.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(req.json); }
  else if (req.form !== undefined) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = req.form; }
  var limit = AbortSignal.timeout(req.timeoutMs || DEFAULT_TIMEOUT_MS);
  var signal = req.signal ? AbortSignal.any([req.signal, limit]) : limit;
  var res;
  try {
    res = await fetch(req.url, { method: req.method || 'GET', headers: headers, body: body, signal: signal });
  } catch (e) {
    if (req.signal && req.signal.aborted) throw failed('STOPPED', 'Stopped before the courier answered.');
    if (limit.aborted) throw failed('COURIER_TIMEOUT', 'The courier did not answer within ' + Math.round((req.timeoutMs || DEFAULT_TIMEOUT_MS) / 1000) + ' seconds.');
    throw failed('COURIER_UNREACHABLE', 'Could not reach the courier: ' + ((e.cause && e.cause.message) || e.message));
  }
  var text = await res.text();
  var parsed = text;
  try { parsed = text ? JSON.parse(text) : null; } catch (e) { /* not JSON: kept as text */ }
  return { status: res.status, body: parsed };
}

/** A query string from an object, leaving out empty values. */
function query(params) {
  var parts = [];
  Object.keys(params).forEach(function(k) {
    var v = params[k];
    if (v === undefined || v === null || v === '') return;
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  });
  return parts.length ? '?' + parts.join('&') : '';
}

module.exports = { send: send, query: query, failed: failed, DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS };

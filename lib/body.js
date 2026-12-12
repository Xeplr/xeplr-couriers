// THE BODY, WHATEVER IT CAME AS. Couriers post JSON, JSON labelled
// text/plain, or a form. Mount the webhook with a text parser for every type
// (README) and this turns what arrived into an object: JSON if it is JSON,
// else form fields (a=1&b=2), or the JSON one field holds (data=<json>), else
// nothing. An already-parsed object passes through.

/** @returns {{ update: object|null, raw: string|object|null }}  raw: what arrived, for the log */
function readBody(body) {
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    // A blank JSON post arrives from a JSON parser as {}: no fields is no update.
    if (!Array.isArray(body) && !Object.keys(body).length) return { update: null, raw: null };
    return { update: Array.isArray(body) ? null : body, raw: body };
  }
  var raw = Buffer.isBuffer(body) ? body.toString('utf8') : (typeof body === 'string' ? body : '');
  if (!raw.trim()) return { update: null, raw: raw || null };
  try {
    var parsed = JSON.parse(raw);
    return { update: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null, raw: raw };
  } catch (e) {
    var form = {};
    new URLSearchParams(raw).forEach(function(v, k) { form[k] = v; });
    var keys = Object.keys(form);
    if (keys.length === 1) {
      try { var inner = JSON.parse(form[keys[0]]); if (inner && typeof inner === 'object') return { update: inner, raw: raw }; } catch (e2) { /* a plain field */ }
    }
    return { update: keys.length ? form : null, raw: raw };
  }
}

module.exports = { readBody: readBody };

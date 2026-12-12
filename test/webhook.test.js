// The webhook on a real HTTP server, with nobody signed in: the key, what is
// refused and why, the 200 before any work, any body type, and the log of
// every hit — never the key itself.
var { test, before, after } = require('node:test');
var assert = require('node:assert/strict');
var express = require('express');
var { createWebhook } = require('..');
var { SHIPROCKET, DELHIVERY } = require('./fixtures');

var KEY = 'k-' + require('crypto').randomBytes(24).toString('hex');
var state = { key: KEY, received: [], logged: [], receiveMs: 0, fail: false };
var server, base;

before(async function() {
  var log = { info: function() { state.logged.push(Array.prototype.join.call(arguments, ' ')); }, warn: function() { state.logged.push(Array.prototype.join.call(arguments, ' ')); } };
  var handle = createWebhook({
    key: function() { return state.key; },
    receive: function(update) {
      if (state.fail) throw new Error('database down');
      return new Promise(function(r) { setTimeout(function() { state.received.push(update); r(); }, state.receiveMs); });
    },
    log: log,
    label: 'shipments'
  });
  var app = express();
  app.use(express.json());
  app.post('/api/shipments', express.text({ type: function() { return true; }, limit: '1mb' }), handle);
  app.post('/open', express.text({ type: function() { return true; } }), createWebhook({ receive: function(u) { state.received.push(u); }, log: log }));
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port;
});

after(function() { server.close(); });

function call(headers, body, path) {
  return fetch(base + (path || '/api/shipments'), {
    method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers || {}),
    body: typeof body === 'string' ? body : JSON.stringify(body === undefined ? SHIPROCKET : body)
  }).then(async function(r) { return { status: r.status, body: await r.json().catch(function() { return null; }) }; });
}
function settle() { return new Promise(function(r) { setTimeout(r, 40); }); }

test('open without a key: any caller is taken', async function() {
  state.received = [];
  state.key = undefined;
  var open = await call({});
  state.key = KEY;
  var noKeyFn = await call({}, DELHIVERY, '/open');
  assert.deepEqual([open.status, noKeyFn.status], [200, 200]);
  await settle();
  assert.deepEqual(state.received, [SHIPROCKET, DELHIVERY]);
});

test('with a key: missing, wrong, or anywhere but x-api-key is 401, and nothing is received', async function() {
  state.received = [];
  assert.equal((await call({})).status, 401);
  assert.equal((await call({ 'x-api-key': KEY + 'x' })).status, 401);
  assert.equal((await call({ authorization: 'Bearer ' + KEY })).status, 401);
  await settle();
  assert.equal(state.received.length, 0);
});

test('Shiprocket\'s and Delhivery\'s samples: 200, then handed on as sent', async function() {
  state.received = [];
  var sr = await call({ 'x-api-key': KEY });
  var dl = await call({ 'x-api-key': KEY }, DELHIVERY);
  assert.deepEqual([sr.status, sr.body, dl.status], [200, { ok: true }, 200]);
  await settle();
  assert.deepEqual(state.received, [SHIPROCKET, DELHIVERY]);
});

test('answered before the work: 3 s of storing still gets the courier its 200 at once', async function() {
  state.receiveMs = 3000;
  var started = Date.now();
  var res = await call({ 'x-api-key': KEY });
  var took = Date.now() - started;
  state.receiveMs = 0;
  assert.equal(res.status, 200);
  assert.ok(took < 300, 'took ' + took + ' ms');
});

test('a failure after the 200 is logged, never thrown at the server', async function() {
  state.logged = [];
  state.fail = true;
  var res = await call({ 'x-api-key': KEY });
  await settle();
  state.fail = false;
  assert.equal(res.status, 200);
  assert.ok(state.logged.some(function(l) { return /\[shipments\] receiving an update failed: database down/.test(l); }), state.logged.join('\n'));
});

test('any body it is sent as', async function() {
  state.received = [];
  assert.equal((await call({ 'x-api-key': KEY, 'content-type': 'text/plain' }, JSON.stringify(DELHIVERY))).status, 200, 'JSON as text/plain');
  assert.equal((await call({ 'x-api-key': KEY, 'content-type': 'application/x-www-form-urlencoded' }, 'order_id=77&awb=A9&current_status=Shipped')).status, 200, 'a form');
  await settle();
  assert.equal(state.received[0].Shipment.AWB, 'XXXXXXXXXXXX', 'handed on as the object, not a string');
  assert.equal(state.received[1].awb, 'A9');
});

test('a blank body, or not an object, is refused, not answered 200 and stored as blanks', async function() {
  var blank = await call({ 'x-api-key': KEY }, '');
  var blankText = await call({ 'x-api-key': KEY, 'content-type': 'text/plain' }, '   ');
  var list = await call({ 'x-api-key': KEY }, '[1, 2]');
  assert.deepEqual([blank.status, blankText.status, list.status], [400, 400, 400]);
  assert.match(blankText.body.error, /empty/);
  assert.match(list.body.error, /JSON object/);
});

test('every hit is logged as one line, the body in full, refused ones too, never the key', async function() {
  state.logged = [];
  await call({ 'content-type': 'text/plain' }, 'hello');
  await call({ 'x-api-key': KEY, 'content-type': 'application/json' }, JSON.stringify({ Shipment: { AWB: '1', Status: { Status: 'In Transit', StatusType: 'RT' } } }));
  var hits = state.logged.filter(function(l) { return /^\[shipments\] hit /.test(l); });
  assert.equal(hits.length, 2);
  assert.ok(/"contentType":"text\/plain"/.test(hits[0]) && /"keySent":false/.test(hits[0]) && /"body":"hello"/.test(hits[0]), hits[0]);
  assert.ok(hits[1].indexOf('\n') === -1);
  assert.match(hits[1], /"Status":\{"Status":"In Transit","StatusType":"RT"/);
  assert.ok(!state.logged.some(function(l) { return l.indexOf(KEY) !== -1; }));
});

test('the label defaults to couriers; receive is required', function() {
  assert.throws(function() { createWebhook({}); }, /needs receive/);
  var lines = [];
  var h = createWebhook({ receive: function() {}, log: { info: function(l) { lines.push(l); }, warn: function() {} } });
  var res = { status: function() { return res; }, json: function() { return res; } };
  h({ body: {}, ip: '1', get: function() { return undefined; } }, res);
  assert.match(lines[0], /^\[couriers\] hit /);
});

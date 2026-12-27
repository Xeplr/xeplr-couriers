// Calling couriers: rates side by side, booking, login checks and every
// refusal — against test/standIn.js, a local server with Shiprocket's and
// Delhivery's paths and answers.
var test = require('node:test');
var assert = require('node:assert/strict');
var couriers = require('..');
var shiprocket = require('../lib/calls/shiprocket');
var delhivery = require('../lib/calls/delhivery');
var standIn = require('./standIn');

var api;
var SR = { courier: 'shiprocket', label: 'Shiprocket', login: { email: standIn.SR_EMAIL, password: standIn.SR_PASSWORD, pickupLocation: 'Main warehouse', pickupPin: '110028' } };
var DL = { courier: 'delhivery', label: 'Delhivery', login: { token: standIn.DL_TOKEN, warehouseName: 'Main warehouse', pickupPin: '110028' } };
var PARCEL = { toPin: '700016', weightKg: 1.4, lengthCm: 30, widthCm: 20, heightCm: 12, value: 2450 };
var SHIPMENT = { orderId: '#1042', to: { name: 'Asha Verma', phone: '9800000000', address: '14 Park Street', city: 'Kolkata', state: 'West Bengal', pin: '700016' },
  items: [{ name: 'Lamp', sku: 'LMP-1', units: 1, price: 2450 }], value: 2450, parcel: { weightKg: 1.4, lengthCm: 30, widthCm: 20, heightCm: 12 } };

test.before(async function() {
  api = await standIn.start();
  shiprocket.endpoint.origin = api.origin;
  delhivery.endpoint.origin = api.origin;
  delhivery.endpoint.staging = api.origin;
});
test.after(function() { return api.close(); });
test.beforeEach(function() { shiprocket.forgetTokens(); api.calls.length = 0; });

test('rates from every account, cheapest first, the cheapest and fastest marked', async function() {
  var out = await couriers.rates({ accounts: [SR, DL], parcel: PARCEL });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(out.rates.map(function(r) { return [r.name, r.price, r.etaDays, r.mode]; }), [
    ['DTDC Surface', 78, 4, 'surface'], ['Delhivery Surface', 81.4, 4, 'surface'], ['Xpressbees Surface', 86, null, 'surface'],
    ['Delhivery Express', 141.4, null, 'air'], ['Blue Dart Air', 168.5, 2, 'air']]);
  assert.equal(out.rates[0].cheapest, true);
  assert.equal(out.rates.filter(function(r) { return r.fastest; })[0].name, 'Blue Dart Air');
  assert.deepEqual([out.rates[0].via, out.rates[0].serviceId, out.rates[0].account], ['Shiprocket', '10', 'Shiprocket']);
  var asked = api.calls.filter(function(c) { return c.path === '/v1/external/courier/serviceability/'; })[0];
  assert.deepEqual([asked.query.pickup_postcode, asked.query.delivery_postcode, asked.query.weight, asked.query.cod], ['110028', '700016', '1.4', '0'], 'from the connection\'s pickup pin');
  var kinko = api.calls.filter(function(c) { return c.path === '/api/kinko/v1/invoice/charges/.json'; })[0];
  assert.deepEqual([kinko.query.o_pin, kinko.query.cgm, kinko.query.pt, kinko.auth], ['110028', '1400', 'Pre-paid', 'Token ' + standIn.DL_TOKEN]);
});

test('cash on delivery: asked as COD; Delhivery left out where it takes no cash', async function() {
  var cod = Object.assign({}, PARCEL, { cod: true });
  var out = await couriers.rates({ accounts: [DL], parcel: cod });
  assert.deepEqual(out.rates.map(function(r) { return r.price; }), [111.4, 171.4]);
  var none = await couriers.rates({ accounts: [DL, SR], parcel: Object.assign({}, cod, { toPin: '560001' }) });
  assert.deepEqual(none.rates.map(function(r) { return r.courier; }), ['shiprocket', 'shiprocket', 'shiprocket']);
});

test('a pin nobody serves: no rates, no problem', async function() {
  var out = await couriers.rates({ accounts: [SR, DL], parcel: Object.assign({}, PARCEL, { toPin: '799999' }) });
  assert.deepEqual(out, { rates: [], problems: [] });
});

test('one courier failing is a problem in words; the other still answers', async function() {
  var bad = { courier: 'delhivery', label: 'Delhivery', login: Object.assign({}, DL.login, { token: 'wrong' }) };
  var out = await couriers.rates({ accounts: [SR, bad], parcel: PARCEL });
  assert.equal(out.rates.length, 3);
  assert.equal(out.problems.length, 1);
  assert.equal(out.problems[0].code, 'COURIER_LOGIN');
  assert.match(out.problems[0].message, /Delhivery refused the token \(Invalid token\.\)/);
  var wrongPw = await couriers.rates({ accounts: [{ courier: 'shiprocket', login: Object.assign({}, SR.login, { password: 'x' }) }], parcel: PARCEL });
  assert.match(wrongPw.problems[0].message, /Shiprocket refused the login \(Invalid email and password combination\)/);
});

test('the parcel and the accounts are checked before anything is asked', async function() {
  await assert.rejects(couriers.rates({ accounts: [SR], parcel: { toPin: '12', weightKg: 0, lengthCm: -1, cod: true } }),
    { code: 'COURIER_BAD_PARCEL', message: 'Needs the delivery pin code (6 digits), the weight in kg, lengthCm, the amount to collect (cash on delivery).' });
  await assert.rejects(couriers.rates({ accounts: [], parcel: PARCEL }), { code: 'COURIER_NO_ACCOUNTS' });
  await assert.rejects(couriers.rates({ accounts: [SR], parcel: Object.assign({ type: 'return' }, PARCEL) }), { code: 'COURIER_TYPE_NOT_YET', message: /Return pickups are not booked yet/ });
  await assert.rejects(couriers.rates({ accounts: [SR], parcel: Object.assign({ type: 'boat' }, PARCEL) }), { code: 'COURIER_BAD_TYPE' });
  var noPin = await couriers.rates({ accounts: [{ courier: 'delhivery', login: { token: standIn.DL_TOKEN } }, { courier: 'fedex', login: {} }], parcel: PARCEL });
  assert.deepEqual(noPin.problems.map(function(p) { return p.code; }), ['COURIER_NO_PICKUP_PIN', 'COURIER_UNKNOWN']);
  assert.equal(api.calls.length, 0, 'nothing was sent');
});

test('Shiprocket signs in once, keeps the token, and signs in again after a 401', async function() {
  await couriers.rates({ accounts: [SR], parcel: PARCEL });
  await couriers.rates({ accounts: [SR], parcel: PARCEL });
  assert.equal(api.calls.filter(function(c) { return c.path === '/v1/external/auth/login'; }).length, 1, 'kept');
  api.expireOnce = true;
  var out = await couriers.rates({ accounts: [SR], parcel: PARCEL });
  assert.equal(out.rates.length, 3);
  assert.equal(api.calls.filter(function(c) { return c.path === '/v1/external/auth/login'; }).length, 2, 'signed in again, once');
});

test('booking with Shiprocket: order, AWB, pickup, label', async function() {
  var got = await couriers.book({ account: SR, choice: { serviceId: '10', name: 'DTDC Surface' }, shipment: SHIPMENT });
  assert.equal(got.courier, 'shiprocket');
  assert.match(got.awb, /^SR9\d+$/);
  assert.equal(got.carrier, 'DTDC Surface');
  assert.match(got.labelUrl, /^https:\/\/labels\.example\/9\d+\.pdf$/);
  var order = api.calls.filter(function(c) { return c.path === '/v1/external/orders/create/adhoc'; })[0].body;
  assert.deepEqual([order.pickup_location, order.payment_method, order.billing_pincode, order.weight, order.order_items[0].sku],
    ['Main warehouse', 'Prepaid', '700016', 1.4, 'LMP-1']);
  assert.match(order.order_date, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.equal(api.calls.filter(function(c) { return c.path === '/v1/external/courier/assign/awb'; })[0].body.courier_id, '10');
});

test('a Shiprocket booking that fails after the order is made names the shipment', async function() {
  api.failAwb = true;
  await assert.rejects(couriers.book({ account: SR, choice: { serviceId: '10' }, shipment: SHIPMENT }), function(err) {
    assert.equal(err.code, 'COURIER_PARTLY_BOOKED');
    assert.match(err.shipmentId, /^9\d+$/);
    assert.match(err.message, /The order is in Shiprocket \(shipment 9\d+\) but getting the AWB failed: Shiprocket refused the AWB: Courier not serviceable/);
    return true;
  });
  api.failAwb = false;
  var wrongPlace = { courier: 'shiprocket', login: Object.assign({}, SR.login, { pickupLocation: 'Nowhere' }) };
  await assert.rejects(couriers.book({ account: wrongPlace, choice: { serviceId: '10' }, shipment: SHIPMENT }), { code: 'COURIER_REFUSED', message: /Wrong Pickup location/ });
});

test('booking with Delhivery: the shipment with its warehouse, then the label', async function() {
  var got = await couriers.book({ account: DL, choice: { serviceId: 'express' }, shipment: Object.assign({}, SHIPMENT, { cod: true }) });
  assert.deepEqual(got, { courier: 'delhivery', awb: '1234567890123', carrier: 'Delhivery Express', shipmentId: '1234567890123', courierOrderId: '#1042',
    labelUrl: 'https://slips.example/1234567890123.pdf' });
  var sent = api.lastDelhivery;
  assert.deepEqual([sent.pickup_location.name, sent.shipments[0].payment_mode, sent.shipments[0].cod_amount, sent.shipments[0].weight, sent.shipments[0].shipping_mode, sent.shipments[0].quantity],
    ['Main warehouse', 'COD', 2450, 1400, 'Express', 1]);
  var wrong = { courier: 'delhivery', login: Object.assign({}, DL.login, { warehouseName: 'Old godown' }) };
  await assert.rejects(couriers.book({ account: wrong, choice: { serviceId: 'surface' }, shipment: SHIPMENT }), { code: 'COURIER_REFUSED', message: /ClientWarehouse matching query does not exist/ });
  await assert.rejects(couriers.book({ account: DL, choice: { serviceId: 'boat' }, shipment: SHIPMENT }), { code: 'COURIER_BAD_CHOICE' });
});

test('a shipment missing what a courier needs is refused in words, before any call', async function() {
  await assert.rejects(couriers.book({ account: DL, choice: { serviceId: 'surface' }, shipment: { to: {} } }),
    { code: 'COURIER_BAD_SHIPMENT', message: 'Needs the order id, the customer\'s name, address, city, state and phone, at least one item, the parcel\'s weight and size.' });
  await assert.rejects(couriers.book({ account: DL, choice: {}, shipment: SHIPMENT }), { code: 'COURIER_BAD_CHOICE' });
  assert.equal(api.calls.length, 0);
});

test('checkAccount: Shiprocket finds its pickup address and its pin; Delhivery checks the token and pin', async function() {
  assert.equal(await couriers.checkAccount(SR), 'Signed in to Shiprocket; pickup address "Main warehouse" (pin 110028) found.');
  await assert.rejects(couriers.checkAccount({ courier: 'shiprocket', login: Object.assign({}, SR.login, { pickupLocation: 'Main' }) }),
    { code: 'COURIER_NO_WAREHOUSE', message: /no pickup address named "Main"\. It has: Main warehouse, Godown 2\./ });
  await assert.rejects(couriers.checkAccount({ courier: 'shiprocket', login: Object.assign({}, SR.login, { pickupPin: '110001' }) }), { code: 'COURIER_PIN_MISMATCH' });
  assert.match(await couriers.checkAccount(Object.assign({}, DL, { login: Object.assign({ staging: true }, DL.login) })), /accepted the token \(test system\); pickup pin 110028 is served/);
  await assert.rejects(couriers.checkAccount({ courier: 'delhivery', login: Object.assign({}, DL.login, { pickupPin: '799999' }) }), { code: 'COURIER_PIN' });
  await assert.rejects(couriers.checkAccount({ courier: 'delhivery', login: Object.assign({}, DL.login, { token: 'no' }) }), { code: 'COURIER_LOGIN' });
});

test('a stop reaches every call; a courier that does not answer times out', async function() {
  api.slow = true;
  try {
    var ac = new AbortController();
    setTimeout(function() { ac.abort(); }, 100);
    await assert.rejects(couriers.rates({ accounts: [DL], parcel: PARCEL, signal: ac.signal }), { code: 'STOPPED' });
    var out = await couriers.rates({ accounts: [DL], parcel: PARCEL, timeoutMs: 150 });
    assert.equal(out.problems[0].code, 'COURIER_TIMEOUT');
  } finally { api.slow = false; }
  var gone = await couriers.rates({ accounts: [DL], parcel: PARCEL, timeoutMs: 500 }).then(function() { return null; });
  assert.equal(gone, null);
});

test('an address nobody answers on is said plainly', async function() {
  var was = delhivery.endpoint.origin;
  delhivery.endpoint.origin = 'http://127.0.0.1:9';
  try {
    var out = await couriers.rates({ accounts: [DL], parcel: PARCEL });
    assert.equal(out.problems[0].code, 'COURIER_UNREACHABLE');
  } finally { delhivery.endpoint.origin = was; }
});

test('registerCaller adds a courier; one without its calls is refused', async function() {
  assert.throws(function() { couriers.registerCaller({ name: 'x' }); }, /needs name, rates\(\), book\(\) and check\(\)/);
  couriers.registerCaller({ name: 'local', label: 'Local', rates: async function() { return [{ courier: 'local', name: 'Bike', price: 40, etaDays: 1 }]; },
    book: async function() { return { awb: 'L1' }; }, check: async function() { return 'ok'; } });
  var out = await couriers.rates({ accounts: [{ courier: 'local', login: { pickupPin: '110028' } }, SR], parcel: PARCEL });
  assert.deepEqual([out.rates[0].name, out.rates[0].cheapest, out.rates[0].fastest], ['Bike', true, true]);
});

test('a courier refusing with its own words: Shiprocket without permission, Delhivery down', async function() {
  api.forbidden = true;
  api.dlDown = true;
  try {
    var out = await couriers.rates({ accounts: [SR, DL], parcel: PARCEL });
    assert.deepEqual(out.problems.map(function(p) { return p.code; }), ['COURIER_LOGIN', 'COURIER_REFUSED']);
    assert.match(out.problems[0].message, /Shiprocket refused the login \(Unauthorized! You do not have the required permissions\.\)/);
    assert.match(out.problems[1].message, /Delhivery refused the pin code check: Service Unavailable/);
  } finally { api.forbidden = false; api.dlDown = false; }
});

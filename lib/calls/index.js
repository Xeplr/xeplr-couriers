// CALLING COURIERS: rates from every account at once, booking with the one
// chosen, and a login check for a connection's Test. Each courier is a file
// here ({ name, label, rates, book, check }); add one with registerCaller().
//
// An account is { courier: 'shiprocket' | 'delhivery', login } — the login is
// what @xeplr/connections' courier connections give (toConnection).
//
// Only a parcel to a customer for now: type 'freight' and 'return' are refused
// by name rather than booked the wrong way.
var http = require('./http');

var callers = { shiprocket: require('./shiprocket'), delhivery: require('./delhivery') };
var TYPES = ['parcel'];
var NOT_YET = { freight: 'Heavy / freight (B2B) shipments', 'return': 'Return pickups' };

function registerCaller(c) {
  if (!c || !c.name || typeof c.rates !== 'function' || typeof c.book !== 'function' || typeof c.check !== 'function') {
    throw new Error('A courier caller needs name, rates(), book() and check().');
  }
  callers[c.name] = c;
}

function callerOf(name) {
  var c = callers[name];
  if (!c) throw http.failed('COURIER_UNKNOWN', 'No courier "' + name + '": ' + Object.keys(callers).join(', ') + ' are known.');
  return c;
}

function pinOk(p) { return /^[1-9][0-9]{5}$/.test(String(p || '')); }

function checkType(type) {
  type = type || 'parcel';
  if (NOT_YET[type]) throw http.failed('COURIER_TYPE_NOT_YET', NOT_YET[type] + ' are not booked yet: only a parcel to a customer is.');
  if (TYPES.indexOf(type) === -1) throw http.failed('COURIER_BAD_TYPE', 'Type "' + type + '" is not one of: ' + TYPES.concat(Object.keys(NOT_YET)).join(', ') + '.');
  return type;
}

// What every courier needs about the parcel, checked once, in words.
function checkParcel(q) {
  var problems = [];
  if (!pinOk(q.toPin)) problems.push('the delivery pin code (6 digits)');
  if (!(Number(q.weightKg) > 0)) problems.push('the weight in kg');
  ['lengthCm', 'widthCm', 'heightCm'].forEach(function(k) { if (q[k] != null && !(Number(q[k]) > 0)) problems.push(k); });
  if (q.cod && !(Number(q.value) > 0)) problems.push('the amount to collect (cash on delivery)');
  if (problems.length) throw http.failed('COURIER_BAD_PARCEL', 'Needs ' + problems.join(', ') + '.');
}

function checkLogin(courier, login) {
  if (!login || !pinOk(login.pickupPin)) throw http.failed('COURIER_NO_PICKUP_PIN', 'The ' + courier + ' connection has no pickup pin code: add the warehouse\'s pin code to it.');
}

/**
 * RATES from every account, side by side.
 * @param {object} req
 * @param {Array<{courier, login, label?}>} req.accounts
 * @param {object} req.parcel  { toPin, weightKg, lengthCm?, widthCm?, heightCm?, cod?, value?, type? }
 * @param {AbortSignal} [req.signal]  stops every call
 * @param {number} [req.timeoutMs]    each call's limit
 * @returns {Promise<{ rates: Array, problems: Array<{ courier, label, code, message }> }>}
 *   rates: { courier, via, serviceId, name, mode, price, etaDays, cod, cheapest?, fastest? }, cheapest first.
 *   A courier that fails is in problems; the others still answer.
 */
async function rates(req) {
  checkType(req.parcel && req.parcel.type);
  checkParcel(req.parcel || {});
  var opts = { signal: req.signal, timeoutMs: req.timeoutMs };
  var accounts = req.accounts || [];
  if (!accounts.length) throw http.failed('COURIER_NO_ACCOUNTS', 'No courier is set up: add a Shiprocket or Delhivery connection first.');
  var answers = await Promise.allSettled(accounts.map(function(a) {
    return Promise.resolve().then(function() {
      var c = callerOf(a.courier);
      checkLogin(c.label, a.login);
      return c.rates(a.login, req.parcel, opts);
    });
  }));
  if (req.signal && req.signal.aborted) throw http.failed('STOPPED', 'Stopped before every courier answered.');
  var out = [];
  var problems = [];
  answers.forEach(function(r, i) {
    var a = accounts[i];
    if (r.status === 'fulfilled') r.value.forEach(function(x) { out.push(Object.assign({ account: a.label || null }, x)); });
    else problems.push({ courier: a.courier, label: a.label || null, code: r.reason.code || null, message: r.reason.message });
  });
  out.sort(function(x, y) { return x.price - y.price; });
  if (out.length) {
    out[0].cheapest = true;
    var timed = out.filter(function(x) { return x.etaDays != null; });
    if (timed.length) {
      var best = Math.min.apply(null, timed.map(function(x) { return x.etaDays; }));
      timed.filter(function(x) { return x.etaDays === best; }).sort(function(x, y) { return x.price - y.price; })[0].fastest = true;
    }
  }
  return { rates: out, problems: problems };
}

/**
 * BOOK the chosen rate.
 * @param {object} req
 * @param {{courier, login}} req.account  the account the rate came from
 * @param {{serviceId, name?}} req.choice a row from rates()
 * @param {object} req.shipment { orderId, orderDate, to: { name, phone, email?, address, city, state, pin, country? },
 *                               items: [{ name, sku?, units, price }], value, cod?, parcel: { weightKg, lengthCm, widthCm, heightCm }, type? }
 * @returns {Promise<{ courier, awb, carrier, shipmentId, courierOrderId, labelUrl }>}
 */
async function book(req) {
  var s = req.shipment || {};
  checkType(s.type);
  var problems = [];
  if (!s.orderId) problems.push('the order id');
  if (!s.to || !s.to.name || !s.to.address || !s.to.phone || !s.to.city || !s.to.state) problems.push('the customer\'s name, address, city, state and phone');
  if (!s.items || !s.items.length) problems.push('at least one item');
  if (!s.parcel) problems.push('the parcel\'s weight and size');
  if (problems.length) throw http.failed('COURIER_BAD_SHIPMENT', 'Needs ' + problems.join(', ') + '.');
  checkParcel(Object.assign({ toPin: s.to.pin, cod: s.cod, value: s.value }, s.parcel));
  if (!req.choice || !req.choice.serviceId) throw http.failed('COURIER_BAD_CHOICE', 'Choose a rate first.');
  var c = callerOf(req.account && req.account.courier);
  checkLogin(c.label, req.account.login);
  return c.book(req.account.login, Object.assign({ orderDate: new Date().toISOString().slice(0, 16).replace('T', ' ') }, s), req.choice,
    { signal: req.signal, timeoutMs: req.timeoutMs });
}

/** A connection's Test: signs in and checks the warehouse. A sentence, or throws one. */
async function check(account, opts) {
  var c = callerOf(account && account.courier);
  checkLogin(c.label, account.login);
  return c.check(account.login, opts || {});
}

module.exports = { rates: rates, book: book, check: check, registerCaller: registerCaller, callerOf: callerOf, TYPES: TYPES, NOT_YET: NOT_YET };

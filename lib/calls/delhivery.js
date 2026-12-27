// DELHIVERY — one courier, two speeds: Surface and Express, each its own rate.
//
// Login: { token, warehouseName, pickupPin, staging? }
//   token          the API token (One panel → Settings → API setup)
//   warehouseName  the pickup warehouse's name exactly as registered with Delhivery
//   pickupPin      its pin code — rates are asked from here
//   staging        true = Delhivery's test system (a staging token)
var http = require('./http');

// Where Delhivery answers. Properties so a test can point them at a local server.
var endpoint = { origin: 'https://track.delhivery.com', staging: 'https://staging-express.dlv.cm' };
var MODES = [{ md: 'S', mode: 'surface', name: 'Delhivery Surface', serviceId: 'surface' },
  { md: 'E', mode: 'air', name: 'Delhivery Express', serviceId: 'express' }];

function originOf(login) { return login.staging ? endpoint.staging : endpoint.origin; }

function get(login, path, opts) {
  return http.send({ url: originOf(login) + path, headers: { authorization: 'Token ' + login.token }, signal: opts.signal, timeoutMs: opts.timeoutMs });
}

function refused(got, what) {
  var b = got.body || {};
  var why = (typeof b === 'string' && b.slice(0, 200)) || b.detail || b.error || b.rmk || b.message || ('status ' + got.status);
  if (got.status === 401 || got.status === 403) {
    return http.failed('COURIER_LOGIN', 'Delhivery refused the token (' + why + '). Check it on the connection' +
      ' — a staging token only works with "Test system" ticked, and a live one only without.');
  }
  return http.failed('COURIER_REFUSED', 'Delhivery refused ' + what + ': ' + why);
}

// Does Delhivery deliver to this pin, and take cash there?
async function serves(login, pin, opts) {
  var got = await get(login, '/c/api/pin-codes/json/' + http.query({ filter_codes: pin }), opts);
  if (got.status >= 300) throw refused(got, 'the pin code check');
  var codes = (got.body && got.body.delivery_codes) || [];
  if (!codes.length) return null;
  var p = codes[0].postal_code || {};
  return { cod: p.cod === 'Y', prepaid: p.pre_paid !== 'N' };
}

/** Surface and Express rates from the pickup pin to `to` (none when Delhivery does not deliver there). */
async function rates(login, q, opts) {
  var where = await serves(login, q.toPin, opts);
  if (!where || (q.cod && !where.cod)) return [];
  var grams = Math.round(q.weightKg * 1000);
  var out = [];
  for (var i = 0; i < MODES.length; i++) {
    var m = MODES[i];
    var got = await get(login, '/api/kinko/v1/invoice/charges/.json' + http.query({
      md: m.md, ss: 'Delivered', o_pin: login.pickupPin, d_pin: q.toPin, cgm: grams, pt: q.cod ? 'COD' : 'Pre-paid', cod: q.cod ? q.value : 0
    }), opts);
    if (got.status >= 300) throw refused(got, 'the rates');
    var row = Array.isArray(got.body) ? got.body[0] : got.body;
    var price = row && Number(row.total_amount);
    if (!isFinite(price)) continue;
    var tat = await get(login, '/api/dc/expected_tat' + http.query({ origin_pin: login.pickupPin, destination_pin: q.toPin, mot: m.md, pdt: 'B2C' }), opts)
      .catch(function() { return null; });
    // The delivery time is a nicety: when Delhivery does not say, the rate stands without it.
    var days = tat && tat.status < 300 && tat.body && tat.body.data ? Number(tat.body.data.tat) : NaN;
    out.push({ courier: 'delhivery', via: 'Delhivery', serviceId: m.serviceId, name: m.name, mode: m.mode, price: price,
      etaDays: days > 0 ? days : null, cod: where.cod });
  }
  return out;
}

/** Book: the shipment (Delhivery gives the AWB at once), then its label. */
async function book(login, s, choice, opts) {
  var mode = MODES.filter(function(m) { return m.serviceId === choice.serviceId; })[0];
  if (!mode) throw http.failed('COURIER_BAD_CHOICE', 'Delhivery has no service "' + choice.serviceId + '": choose Surface or Express from its rates.');
  var data = {
    shipments: [{
      name: s.to.name, add: s.to.address, pin: s.to.pin, city: s.to.city, state: s.to.state, country: s.to.country || 'India', phone: s.to.phone,
      order: s.orderId, payment_mode: s.cod ? 'COD' : 'Prepaid', cod_amount: s.cod ? s.value : 0, total_amount: s.value,
      products_desc: s.items.map(function(i) { return i.name; }).join(', ').slice(0, 200),
      quantity: s.items.reduce(function(n, i) { return n + Number(i.units || 0); }, 0),
      weight: Math.round(s.parcel.weightKg * 1000), shipment_length: s.parcel.lengthCm, shipment_width: s.parcel.widthCm, shipment_height: s.parcel.heightCm,
      shipping_mode: mode.md === 'E' ? 'Express' : 'Surface', waybill: ''
    }],
    pickup_location: { name: login.warehouseName }
  };
  var made = await http.send({ method: 'POST', url: originOf(login) + '/api/cmu/create.json', headers: { authorization: 'Token ' + login.token },
    form: 'format=json&data=' + encodeURIComponent(JSON.stringify(data)), signal: opts.signal, timeoutMs: opts.timeoutMs });
  if (made.status >= 300) throw refused(made, 'the shipment');
  var pkg = made.body && made.body.packages && made.body.packages[0];
  if (!pkg || !pkg.waybill || String(pkg.status).toLowerCase() !== 'success') {
    var why = (pkg && pkg.remarks && [].concat(pkg.remarks).join(' ')) || (made.body && made.body.rmk) || 'no AWB given';
    throw http.failed('COURIER_REFUSED', 'Delhivery refused the shipment: ' + why);
  }
  var label = await get(login, '/api/p/packing_slip' + http.query({ wbns: pkg.waybill, pdf: 'true' }), opts).catch(function() { return null; });
  var slip = label && label.status < 300 && label.body && label.body.packages && label.body.packages[0];
  return { courier: 'delhivery', awb: String(pkg.waybill), carrier: mode.name, shipmentId: String(pkg.waybill), courierOrderId: pkg.refnum ? String(pkg.refnum) : null,
    labelUrl: (slip && slip.pdf_download_link) || null };
}

/** The token works (a pin code check on the pickup pin). Delhivery has no call that lists warehouses, so the name is checked when booking. */
async function check(login, opts) {
  var where = await serves(login, login.pickupPin, opts);
  if (!where) throw http.failed('COURIER_PIN', 'The token works, but Delhivery does not serve pin ' + login.pickupPin + ' — check the warehouse\'s pin code.');
  return 'Delhivery accepted the token' + (login.staging ? ' (test system)' : '') + '; pickup pin ' + login.pickupPin +
    ' is served. The warehouse name "' + login.warehouseName + '" is checked by the first booking.';
}

module.exports = { name: 'delhivery', label: 'Delhivery', rates: rates, book: book, check: check, endpoint: endpoint };

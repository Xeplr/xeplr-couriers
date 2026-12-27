// SHIPROCKET — one account, many carriers (DTDC, Xpressbees, Blue Dart,
// Delhivery…): its rates come back one row per carrier, and booking picks one.
//
// Login: { email, password, pickupLocation, pickupPin }
//   email/password  an API user (Settings → API → Configure → Create an API user)
//   pickupLocation  the warehouse's name as added in Shiprocket (Settings → Pickup addresses)
//   pickupPin       its pin code — rates are asked from here
//
// Sign-in gives a token Shiprocket keeps for 10 days; it is kept here (in this
// process) for 9, and a 401 signs in again once.
var http = require('./http');

// Where Shiprocket answers. A property so a test can point it at a local server.
var endpoint = { origin: 'https://apiv2.shiprocket.in' };
var TOKEN_DAYS = 9;
var tokens = new Map();

function refused(got, what) {
  var b = got.body || {};
  var why = (typeof b === 'string' && b) || b.message || (b.errors && JSON.stringify(b.errors)) || ('status ' + got.status);
  if (got.status === 401 || got.status === 403) {
    return http.failed('COURIER_LOGIN', 'Shiprocket refused the login (' + why + '). Check the API user\'s email and password on the connection.');
  }
  return http.failed('COURIER_REFUSED', 'Shiprocket refused ' + what + ': ' + why);
}

async function signIn(login, opts, fresh) {
  // Keyed by the whole login, so a password changed on the connection signs in again.
  var key = login.email + '\n' + login.password;
  var kept = tokens.get(key);
  if (!fresh && kept && kept.until > Date.now()) return kept.token;
  var got = await http.send({ method: 'POST', url: endpoint.origin + '/v1/external/auth/login', json: { email: login.email, password: login.password },
    signal: opts.signal, timeoutMs: opts.timeoutMs });
  if (got.status >= 300 || !got.body || !got.body.token) {
    throw http.failed('COURIER_LOGIN', 'Shiprocket refused the login' + (got.body && got.body.message ? ' (' + got.body.message + ')' : '') +
      '. Check the API user\'s email and password on the connection.');
  }
  tokens.set(key, { token: got.body.token, until: Date.now() + TOKEN_DAYS * 86400000 });
  return got.body.token;
}

// A call with the token; a 401 signs in again, once.
async function call(login, req, opts) {
  var token = await signIn(login, opts);
  var send = function(t) {
    return http.send(Object.assign({}, req, { url: endpoint.origin + req.path, headers: { authorization: 'Bearer ' + t }, signal: opts.signal, timeoutMs: opts.timeoutMs }));
  };
  var got = await send(token);
  if (got.status === 401) got = await send(await signIn(login, opts, true));
  return got;
}

/** Rates from the pickup pin to `to`: one row per carrier Shiprocket offers. */
async function rates(login, q, opts) {
  var got = await call(login, { path: '/v1/external/courier/serviceability/' + http.query({
    pickup_postcode: login.pickupPin, delivery_postcode: q.toPin, weight: q.weightKg, cod: q.cod ? 1 : 0,
    length: q.lengthCm, breadth: q.widthCm, height: q.heightCm, declared_value: q.value
  }) }, opts);
  if (got.status === 404) return [];   // no carrier serves this pair of pin codes
  if (got.status >= 300) throw refused(got, 'the rates');
  var list = (got.body && got.body.data && got.body.data.available_courier_companies) || [];
  return list.map(function(c) {
    return {
      courier: 'shiprocket', via: 'Shiprocket', serviceId: String(c.courier_company_id), name: c.courier_name,
      mode: c.is_surface ? 'surface' : 'air', price: Number(c.rate != null ? c.rate : c.freight_charge),
      etaDays: c.estimated_delivery_days != null && c.estimated_delivery_days !== '' ? Number(c.estimated_delivery_days) : null,
      cod: c.cod === 1 || c.cod === true
    };
  }).filter(function(r) { return isFinite(r.price); });
}

/**
 * Book: the order in Shiprocket, the chosen carrier's AWB, the pickup, the label.
 * A step after the order is made that fails says so, with the shipment id, so
 * nobody books it twice.
 */
async function book(login, s, choice, opts) {
  var made = await call(login, { method: 'POST', path: '/v1/external/orders/create/adhoc', json: {
    order_id: s.orderId, order_date: s.orderDate, pickup_location: login.pickupLocation,
    billing_customer_name: s.to.name, billing_last_name: '', billing_address: s.to.address, billing_city: s.to.city,
    billing_pincode: s.to.pin, billing_state: s.to.state, billing_country: s.to.country || 'India',
    billing_email: s.to.email || '', billing_phone: s.to.phone, shipping_is_billing: true,
    order_items: s.items.map(function(i) { return { name: i.name, sku: i.sku || i.name, units: i.units, selling_price: i.price }; }),
    payment_method: s.cod ? 'COD' : 'Prepaid', sub_total: s.value,
    length: s.parcel.lengthCm, breadth: s.parcel.widthCm, height: s.parcel.heightCm, weight: s.parcel.weightKg
  } }, opts);
  if (made.status >= 300 || !made.body || !made.body.shipment_id) throw refused(made, 'the order');
  var shipmentId = String(made.body.shipment_id);
  var partly = function(err, step) {
    err.message = 'The order is in Shiprocket (shipment ' + shipmentId + ') but ' + step + ' failed: ' + err.message +
      ' Finish it in Shiprocket, or cancel it there before booking again.';
    err.code = 'COURIER_PARTLY_BOOKED';
    err.shipmentId = shipmentId;
    return err;
  };
  var awb = await call(login, { method: 'POST', path: '/v1/external/courier/assign/awb', json: { shipment_id: shipmentId, courier_id: choice.serviceId } }, opts);
  var data = awb.body && awb.body.response && awb.body.response.data;
  if (awb.status >= 300 || !data || !data.awb_code) throw partly(refused(awb, 'the AWB'), 'getting the AWB');
  var pickup = await call(login, { method: 'POST', path: '/v1/external/courier/generate/pickup', json: { shipment_id: [shipmentId] } }, opts);
  if (pickup.status >= 300) throw partly(refused(pickup, 'the pickup'), 'asking for the pickup');
  var label = await call(login, { method: 'POST', path: '/v1/external/courier/generate/label', json: { shipment_id: [shipmentId] } }, opts);
  return {
    courier: 'shiprocket', awb: String(data.awb_code), carrier: data.courier_name || choice.name, shipmentId: shipmentId,
    courierOrderId: made.body.order_id != null ? String(made.body.order_id) : null,
    labelUrl: (label.status < 300 && label.body && label.body.label_url) || null
  };
}

/** Signs in and finds the pickup location by name; says its pin code. */
async function check(login, opts) {
  var got = await call(login, { path: '/v1/external/settings/company/pickup' }, opts);
  if (got.status >= 300) throw refused(got, 'the pickup addresses');
  var places = (got.body && got.body.data && got.body.data.shipping_address) || [];
  var names = places.map(function(p) { return p.pickup_location; });
  var mine = places.filter(function(p) { return p.pickup_location === login.pickupLocation; })[0];
  if (!mine) {
    throw http.failed('COURIER_NO_WAREHOUSE', 'Signed in, but Shiprocket has no pickup address named "' + login.pickupLocation + '". ' +
      (names.length ? 'It has: ' + names.join(', ') + '.' : 'It has none yet: add one in Settings → Pickup addresses.'));
  }
  var pin = String(mine.pin_code || '');
  if (login.pickupPin && pin && pin !== String(login.pickupPin)) {
    throw http.failed('COURIER_PIN_MISMATCH', 'Pickup address "' + login.pickupLocation + '" is at pin ' + pin + ', not ' + login.pickupPin + '. Put ' + pin + ' on the connection.');
  }
  return 'Signed in to Shiprocket; pickup address "' + login.pickupLocation + '" (pin ' + (pin || login.pickupPin) + ') found.';
}

module.exports = { name: 'shiprocket', label: 'Shiprocket', rates: rates, book: book, check: check, endpoint: endpoint,
  forgetTokens: function() { tokens.clear(); } };

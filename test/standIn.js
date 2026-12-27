// A LOCAL STAND-IN for Shiprocket's and Delhivery's APIs: the paths, headers
// and answer shapes of their documentation, checked as the real ones check
// them (the token, the pickup location, the pin codes). Every call is kept in
// `calls` so a test can see what was sent.
var http = require('http');

var SR_EMAIL = 'api@example.in', SR_PASSWORD = 'pw-1', SR_TOKEN = 'sr-token-1';
var DL_TOKEN = 'dl-token-1';
var PICKUP = { pickup_location: 'Main warehouse', pin_code: 110028 };
var SERVED = { '700016': { cod: 'Y', pre_paid: 'Y' }, '110028': { cod: 'Y', pre_paid: 'Y' }, '560001': { cod: 'N', pre_paid: 'Y' } };

function start() {
  var state = { calls: [], srToken: SR_TOKEN, logins: 0, slow: false, failAwb: false, expireOnce: false, shipments: 0 };
  var server = http.createServer(function(req, res) {
    var chunks = [];
    req.on('data', function(c) { chunks.push(c); });
    req.on('end', function() {
      var raw = Buffer.concat(chunks).toString();
      var url = new URL(req.url, 'http://x');
      var body = null;
      try { body = raw && req.headers['content-type'] === 'application/json' ? JSON.parse(raw) : raw; } catch (e) { body = raw; }
      state.calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: body, auth: req.headers.authorization || null });
      var send = function(status, out) { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); };
      if (state.slow) return setTimeout(function() { send(200, {}); }, 2000);
      var p = url.pathname, q = url.searchParams;

      // ── Shiprocket ──
      if (p === '/v1/external/auth/login') {
        state.logins++;
        if (body.email === SR_EMAIL && body.password === SR_PASSWORD) return send(200, { token: state.srToken });
        return send(400, { message: 'Invalid email and password combination' });
      }
      if (p.indexOf('/v1/external/') === 0) {
        if (state.expireOnce) { state.expireOnce = false; return send(401, { message: 'Token has expired' }); }
        if (state.forbidden) return send(403, { message: 'Unauthorized! You do not have the required permissions.' });
        if (req.headers.authorization !== 'Bearer ' + state.srToken) return send(401, { message: 'Unauthenticated.' });
        if (p === '/v1/external/settings/company/pickup') return send(200, { data: { shipping_address: [PICKUP, { pickup_location: 'Godown 2', pin_code: 122001 }] } });
        if (p === '/v1/external/courier/serviceability/') {
          if (!SERVED[q.get('delivery_postcode')]) return send(404, { message: 'No courier serviceable', status: 404 });
          var cod = q.get('cod') === '1';
          return send(200, { status: 200, data: { available_courier_companies: [
            { courier_company_id: 10, courier_name: 'DTDC Surface', rate: 78, estimated_delivery_days: '4', is_surface: true, cod: 1 },
            { courier_company_id: 24, courier_name: 'Blue Dart Air', rate: 168.5, estimated_delivery_days: '2', is_surface: false, cod: 1 },
            { courier_company_id: 33, courier_name: 'Xpressbees Surface', freight_charge: 86, estimated_delivery_days: '', is_surface: true, cod: cod ? 1 : 0 },
            { courier_company_id: 99, courier_name: 'Broken row', rate: 'n/a' }
          ] } });
        }
        if (p === '/v1/external/orders/create/adhoc') {
          if (body.pickup_location !== PICKUP.pickup_location) return send(422, { message: 'Wrong Pickup location entered. Please choose one location from data given', data: {} });
          state.shipments++;
          return send(200, { order_id: 5000 + state.shipments, shipment_id: 9000 + state.shipments, status: 'NEW' });
        }
        if (p === '/v1/external/courier/assign/awb') {
          if (state.failAwb) return send(400, { message: 'Courier not serviceable for this shipment' });
          return send(200, { awb_assign_status: 1, response: { data: { awb_code: 'SR' + body.shipment_id, courier_name: 'DTDC Surface' } } });
        }
        if (p === '/v1/external/courier/generate/pickup') return send(200, { pickup_status: 1 });
        if (p === '/v1/external/courier/generate/label') return send(200, { label_created: 1, label_url: 'https://labels.example/' + body.shipment_id[0] + '.pdf' });
        return send(404, { message: 'not here' });
      }

      // ── Delhivery ──
      if (req.headers.authorization !== 'Token ' + DL_TOKEN) return send(401, { detail: 'Invalid token.' });
      if (state.dlDown) return send(503, 'Service Unavailable');
      if (p === '/c/api/pin-codes/json/') {
        var pin = q.get('filter_codes');
        return send(200, { delivery_codes: SERVED[pin] ? [{ postal_code: Object.assign({ pin: Number(pin) }, SERVED[pin]) }] : [] });
      }
      if (p === '/api/kinko/v1/invoice/charges/.json') {
        var base = q.get('md') === 'E' ? 140 : 80;
        return send(200, [{ total_amount: base + Number(q.get('cgm')) / 1000 + (q.get('pt') === 'COD' ? 30 : 0), charge_DL: base }]);
      }
      if (p === '/api/dc/expected_tat') {
        if (q.get('mot') === 'E') return send(500, { error: 'tat down' });
        return send(200, { data: { tat: 4 } });
      }
      if (p === '/api/cmu/create.json') {
        var data = JSON.parse(decodeURIComponent(String(body).replace(/^format=json&data=/, '')));
        state.lastDelhivery = data;
        if (data.pickup_location.name !== 'Main warehouse') {
          return send(200, { success: false, packages: [{ status: 'Fail', waybill: '', remarks: ['ClientWarehouse matching query does not exist.'] }] });
        }
        return send(200, { success: true, packages: [{ status: 'Success', waybill: '1234567890123', refnum: data.shipments[0].order }] });
      }
      if (p === '/api/p/packing_slip') return send(200, { packages: [{ wbn: q.get('wbns'), pdf_download_link: 'https://slips.example/' + q.get('wbns') + '.pdf' }] });
      return send(404, { detail: 'not here' });
    });
  });
  return new Promise(function(resolve) {
    server.listen(0, '127.0.0.1', function() {
      state.origin = 'http://127.0.0.1:' + server.address().port;
      state.close = function() { return new Promise(function(r) { server.close(r); }); };
      resolve(state);
    });
  });
}

module.exports = { start: start, SR_EMAIL: SR_EMAIL, SR_PASSWORD: SR_PASSWORD, DL_TOKEN: DL_TOKEN };

var { test } = require('node:test');
var assert = require('node:assert/strict');
var c = require('..');
var { SHIPROCKET, DELHIVERY, DELHIVERY_B2B } = require('./fixtures');

test('Shiprocket: order, AWB, status, when, where (the newest scan), the carrier it names', function() {
  assert.deepEqual(c.parse(SHIPROCKET), { courier: 'Bluedart', source: 'shiprocket', orderId: '13905312', otherIds: ['enter your channel order id'], awb: 59629792084, status: 'Delivered',
    at: '2021-07-02 16:41:59', location: 'PATIALA', instructions: null, statusType: null, edd: '2021-07-02 16:41:59', pdd: null, packageType: null });
  assert.equal(c.parse({ order_id: 1 }).courier, 'Shiprocket', 'no carrier named: Shiprocket');
});

test('Delhivery: ReferenceNo as the order, AWB, Status.Status, its time and location', function() {
  assert.deepEqual(c.parse(DELHIVERY), { courier: 'Delhivery', source: 'delhivery', orderId: '28', otherIds: [], awb: 'XXXXXXXXXXXX', status: 'Manifested',
    at: '2019-01-09T17:10:42.767', location: 'Chandigarh_Raiprkln_C (Chandigarh)', instructions: 'Manifest uploaded', statusType: 'UD', edd: undefined, pdd: undefined, packageType: undefined });
  assert.equal(c.parse({ Shipment: { AWB: 'A1' } }).status, undefined, 'no Status object: no crash');
});

test('Delhivery B2B: the waybill (mwn), status, time, location and remark, and no order of its own', function() {
  assert.deepEqual(c.parse(DELHIVERY_B2B), { courier: 'Delhivery', source: 'delhivery', orderId: null, otherIds: [], awb: '40377410005003', status: 'In Transit',
    at: '2026-10-30T18:20:13', location: 'Delhi_RaghubirNagar_L (Delhi)', instructions: 'Vehicle departed from client location', statusType: 'UD',
    edd: '2026-11-06 23:59:59.000', pdd: '2026-11-06 23:59:59.000', packageType: 'Pre-paid' });
  assert.equal(c.parse({ lrnum: '1', status_type: 'UD', status: 'x' }).source, 'delhivery', 'lrnum and status_type without mwn');
});

test('order ids: a leading # dropped by default; the app\'s own rule when given', function() {
  assert.equal(c.parse({ Shipment: { ReferenceNo: '#GA2922' } }).orderId, 'GA2922');
  assert.equal(c.parse({ order_id: ' #ga2922 ' }).orderId, 'ga2922');
  assert.equal(c.parse({ order_id: 13905312 }).orderId, '13905312');
  assert.equal(c.parse({ order_id: '#' }).orderId, null);
  var upper = function(v) { var s = String(v == null ? '' : v).replace(/[^A-Za-z0-9-]/g, '').toUpperCase(); return s ? s.slice(0, 30) : null; };
  assert.equal(c.parse({ order_id: ' #ga2922 ' }, { tidyId: upper }).orderId, 'GA2922');
  assert.equal(c.parse({ order_id: 'X'.repeat(40) }, { tidyId: upper }).orderId.length, 30);
});

test('Shiprocket\'s channel_order_id is another id for the order; the same id twice, or none, is not', function() {
  var p = c.parse({ awb: 'A1', order_id: '6123456789012', channel_order_id: '#GA2952', current_status: 'In Transit' });
  assert.deepEqual([p.orderId, p.otherIds], ['6123456789012', ['GA2952']]);
  assert.deepEqual(c.parse({ awb: 'A1', order_id: 'GA2952', channel_order_id: '#GA2952', current_status: 'x' }).otherIds, []);
  assert.deepEqual(c.parse({ awb: 'A1', order_id: 'GA2952', current_status: 'x' }).otherIds, []);
});

test('nothing, or not an object, is read as an empty Shiprocket update, not a crash', function() {
  assert.equal(c.parse(null).source, 'shiprocket');
  assert.equal(c.parse('text').orderId, null);
});

test('a new courier: its shape is tried before the catch-all; a bad one is refused', function() {
  c.registerCourier({ name: 'xpressbees', label: 'Xpressbees', formats: [{ name: 'push', matches: function(b) { return b.xb_awb != null; },
    parse: function(b) { return { courier: 'Xpressbees', orderId: b.ref, otherIds: [b.ref], awb: b.xb_awb, status: b.state }; } }] });
  try {
    var p = c.parse({ xb_awb: 'XB1', ref: '#O1', state: 'Picked Up' });
    assert.deepEqual([p.source, p.courier, p.orderId, p.otherIds, p.awb], ['xpressbees', 'Xpressbees', 'O1', [], 'XB1']);
    assert.equal(c.courierFor(p), 'Xpressbees');
    assert.equal(c.orderStatusFor({ xb_awb: 'XB1', state: 'Picked Up' }), 'shipped');
    assert.equal(c.parse(SHIPROCKET).source, 'shiprocket', 'Shiprocket still catches the rest');
    assert.deepEqual(c.couriers().map(function(x) { return x.name; }), ['delhivery', 'xpressbees', 'shiprocket'], 'catch-all last');
    c.registerCourier({ name: 'xpressbees', label: 'XB', formats: [{ matches: function() { return false; }, parse: function() { return {}; } }] });
    assert.equal(c.courierOf('xpressbees').label, 'XB', 'the same name replaces');
  } finally {
    c.registerCourier({ name: 'xpressbees', label: 'off', formats: [{ matches: function() { return false; }, parse: function() { return {}; } }] });
  }
  assert.throws(function() { c.registerCourier(null); }, /needs a name/);
  assert.throws(function() { c.registerCourier({ name: 'a' }); }, /needs a label/);
  assert.throws(function() { c.registerCourier({ name: 'a', label: 'A', formats: [] }); }, /at least one format/);
  assert.throws(function() { c.registerCourier({ name: 'a', label: 'A', formats: [{ matches: 1 }] }); }, /matches\(\) and parse\(\)/);
  assert.equal(c.courierOf('nobody'), null);
});

test('with no catch-all left, a body no courier knows is null, and the steps read it as nothing', function() {
  var shiprocket = c.courierOf('shiprocket');
  c.registerCourier({ name: 'shiprocket', label: 'Shiprocket', catchAll: true, formats: [{ matches: function() { return false; }, parse: function() { return {}; } }] });
  try {
    assert.equal(c.parse({ hello: 1 }), null);
    assert.equal(c.orderStatusFor({ hello: 1 }), null);
  } finally {
    c.registerCourier(shiprocket);
  }
  assert.equal(c.parse({ order_id: 'A' }).source, 'shiprocket');
});

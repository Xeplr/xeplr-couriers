var { test } = require('node:test');
var assert = require('node:assert/strict');
var c = require('..');
var { DELHIVERY, DELHIVERY_B2B } = require('./fixtures');

var sr = function(s) { return { awb: '1', order_id: 'GA1', current_status: s, current_timestamp: '2026-11-01 10:00:00' }; };
var dl = function(s, type) { return { Shipment: { AWB: '1', ReferenceNo: 'GA1', Status: { Status: s, StatusType: type, StatusDateTime: '2026-11-01T10:00:00' } } }; };

test('the order status a courier\'s status means: manifested, shipped, delivered, RTO, cancelled; nothing else', function() {
  var st = c.orderStatusFor;
  assert.deepEqual([sr('IN TRANSIT'), sr('In Transit-En-Route'), sr('DELIVERED'), sr('RTO INITIATED'), sr('RTO DELIVERED')].map(st), ['shipped', 'shipped', 'delivered', 'rto', 'rto']);
  assert.deepEqual([sr('CANCELED'), sr('CANCELLED'), dl('Cancelled', 'CN')].map(st), ['cancelled', 'cancelled', 'cancelled']);
  assert.deepEqual([sr('PICKED UP'), sr('SHIPPED'), sr('In Transit')].map(st), ['shipped', 'shipped', 'shipped'], 'the courier has it');
  assert.deepEqual([sr('OUT FOR DELIVERY'), sr('AWB ASSIGNED'), sr(null)].map(st), [null, null, null]);
  assert.deepEqual(['OUT FOR PICKUP', 'PICKUP SCHEDULED', 'PICKUP GENERATED', 'PICKUP QUEUED', 'PICKUP RESCHEDULED', 'PICKUP EXCEPTION', 'MANIFEST GENERATED', 'Out For Pickup'].map(sr).map(st),
    Array(8).fill('manifested'), 'Shiprocket between the manifest and the pickup');
  assert.deepEqual([dl('In Transit', 'UD'), dl('Delivered', 'DL'), dl('In Transit', 'RT'), dl('RTO', 'DL'), dl('Manifested', 'UD'), sr('MANIFESTED')].map(st),
    ['shipped', 'delivered', 'rto', 'rto', 'manifested', 'manifested']);
  assert.equal(st(DELHIVERY_B2B), 'shipped');
  assert.equal(st(Object.assign({}, DELHIVERY_B2B, { status_type: 'RT' })), 'rto');
  assert.equal(c.STEPS.RTO, 'rto');
});

test('milestones: what an update records, for either courier', function() {
  var m = c.milestonesFor;
  assert.deepEqual([m(sr('MANIFESTED')), m(dl('Manifested', 'UD')), m(sr('OUT FOR PICKUP'))], [['manifested'], ['manifested'], ['manifested']]);
  assert.deepEqual([m(sr('PICKED UP')), m(dl('In Transit', 'UD'))], [['shipped'], ['shipped']]);
  assert.deepEqual([m(sr('OUT FOR DELIVERY')), m(dl('Dispatched', 'UD'))], [['dispatched'], ['dispatched']]);
  assert.deepEqual([m(sr('RTO INITIATED')), m(dl('In Transit', 'RT')), m(sr('RTO DELIVERED')), m(dl('RTO', 'DL'))], [['rto'], ['rto'], ['rto'], ['rto']]);
  assert.deepEqual([m(sr('DELIVERED')), m(sr('Delayed'))], [[], []], 'Delivered is the app\'s');
});

test('StatusType kept as sent, upper-cased; none from Shiprocket', function() {
  assert.equal(c.statusTypeOf(c.parse(DELHIVERY)), 'UD');
  assert.equal(c.statusTypeOf(c.parse(Object.assign({}, DELHIVERY_B2B, { status_type: 'rt' }))), 'RT');
  assert.equal(c.statusTypeOf(c.parse(sr('x'))), null);
  assert.equal(c.statusTypeOf(null), null);
});

test('the RTO reason: the hub\'s latest Pending before the turn, not the return scan\'s remark', function() {
  var p = function(status, type, instructions) { return { status: status, statusType: type, instructions: instructions }; };
  var current = p('In Transit', 'RT', 'Bag Received at Facility');
  assert.equal(c.rtoReasonFrom([current, p('Pending', 'UD', 'Code verified cancellation'), p('Dispatched', 'UD', 'Out for delivery'), p('Pending', 'UD', 'Consignee Unavailable')], current), 'Code verified cancellation');
  assert.equal(c.rtoReasonFrom([p('Pending', 'RT', 'Added to Bag'), p('Undelivered', 'UD', 'Maximum attempts reached')], current), 'Maximum attempts reached', 'a Pending on the way back is not the reason');
  assert.equal(c.rtoReasonFrom([p('In Transit', 'UD', 'Vehicle Departed')], current), 'Bag Received at Facility', 'none: its own remark');
  assert.equal(c.rtoReasonFrom(null, { status: 'RTO INITIATED' }), null);
});

test('the same status, whatever its case and spaces', function() {
  assert.equal(c.sameStatus('In Transit', ' IN  TRANSIT '), true);
  assert.equal(c.sameStatus('In Transit', 'Pending'), false);
  assert.equal(c.sameStatus(null, ''), true);
});

var { test } = require('node:test');
var assert = require('node:assert/strict');
var c = require('..');
var { SHIPROCKET, DELHIVERY, DELHIVERY_B2B } = require('./fixtures');

test('a courier\'s time becomes the wall time it says; anything else, nothing', function() {
  assert.equal(c.wallTimeOf('2021-07-02 16:41:59'), '2021-07-02T16:41');
  assert.equal(c.wallTimeOf('2019-01-09T17:10:42.767'), '2019-01-09T17:10');
  assert.equal(c.wallTimeOf('02 07 2021 16:41:59'), '2021-07-02T16:41', 'day first');
  assert.equal(c.wallTimeOf('soon'), null);
  assert.equal(c.wallTimeOf(null), null);
});

test('a courier\'s date, whatever it is written as; a date that is not one is none', function() {
  assert.deepEqual(['2026-11-06 23:59:59.000', '06 11 2026', '2026-11-06', ' ', null].map(c.dateOf), ['2026-11-06', '2026-11-06', '2026-11-06', null, null]);
  assert.deepEqual(['0000-00-00 00:00:00', '2026-13-01', '2026-02-30', 'NA', '1970-01-01'].map(c.dateOf), [null, null, null, null, null]);
  assert.equal(c.dayLabel('2026-11-06'), '6 Nov 2026');
});

test('one update in words: Order ID | AWB | status Location: where and instructions', function() {
  assert.equal(c.summaryFor(c.parse(SHIPROCKET)), 'Order ID: 13905312 | AWB: 59629792084 | Delivered Location: PATIALA');
  assert.equal(c.summaryFor(c.parse(DELHIVERY)), 'Order ID: 28 | AWB: XXXXXXXXXXXX | Manifested Location: Chandigarh_Raiprkln_C (Chandigarh) and Manifest uploaded');
  assert.equal(c.summaryFor(c.parse({ Shipment: { AWB: 'A1' } })), 'Order ID: — | AWB: A1 | —', 'nothing sent: dashes');
});

test('who brought it: the courier, and the carrier an aggregator names', function() {
  assert.equal(c.courierFor(c.parse(DELHIVERY)), 'Delhivery');
  assert.equal(c.courierFor(c.parse(SHIPROCKET)), 'Shiprocket (Bluedart)');
  assert.equal(c.courierFor(c.parse({ order_id: 'GA1' })), 'Shiprocket');
  assert.equal(c.courierFor({ source: 'unknown', courier: 'Someone' }), 'Someone');
  assert.equal(c.courierFor({ source: 'unknown' }), '—');
  assert.equal(c.statusReasonFor(c.parse({ Shipment: { AWB: '4037', ReferenceNo: 'GA1', Status: { Status: 'In Transit' } } })), 'Delhivery update "In Transit", AWB 4037');
  assert.equal(c.statusReasonFor(c.parse({ order_id: 'GA1' })), 'Shiprocket update "—"');
});

test('as lines: courier and AWB, status, then location and note when sent, then EDD and PDD', function() {
  assert.deepEqual(c.linesFor(c.parse(DELHIVERY)), ['Courier: Delhivery : XXXXXXXXXXXX', 'Status: Manifested', 'Location: Chandigarh_Raiprkln_C (Chandigarh)', 'Note: Manifest uploaded']);
  assert.deepEqual(c.linesFor(c.parse({ order_id: 'GA2949', awb: '', courier_name: null, current_status: 'CANCELED' })), ['Courier: Shiprocket : —', 'Status: CANCELED']);
  assert.deepEqual(c.linesFor(c.parse(DELHIVERY_B2B)).slice(-2), ['EDD: 6 Nov 2026', 'PDD: 6 Nov 2026']);
  var bare = c.parse({ order_id: 'GA1', awb: 'A1', current_status: 'IN TRANSIT', etd: ' ' });
  assert.deepEqual(c.linesFor(bare), ['Courier: Shiprocket : A1', 'Status: IN TRANSIT']);
  assert.deepEqual(c.linesFor(bare, { edd: '2026-11-08', pdd: '2026-11-09' }).slice(-2), ['EDD: 8 Nov 2026', 'PDD: 9 Nov 2026'], 'the ones already known');
});

test('any body it is sent as', function() {
  assert.equal(c.readBody(JSON.stringify(DELHIVERY)).update.Shipment.AWB, 'XXXXXXXXXXXX', 'JSON sent as text');
  assert.equal(c.readBody(Buffer.from(JSON.stringify(SHIPROCKET))).update.order_id, '13905312', 'as bytes');
  assert.equal(c.readBody('order_id=77&awb=A9&current_status=Shipped').update.awb, 'A9', 'a form');
  assert.equal(c.readBody('data=' + encodeURIComponent(JSON.stringify(SHIPROCKET))).update.order_id, '13905312', 'a form whose one field holds JSON');
  assert.equal(c.readBody('note=hello').update.note, 'hello', 'one plain field');
  assert.deepEqual(c.readBody({}), { update: null, raw: null }, 'a blank JSON post');
  assert.deepEqual(c.readBody(DELHIVERY).update, DELHIVERY, 'already an object');
  assert.deepEqual(c.readBody('   '), { update: null, raw: '   ' });
  assert.deepEqual(c.readBody(undefined), { update: null, raw: null });
  assert.equal(c.readBody('[1, 2]').update, null, 'not an object');
  assert.equal(c.readBody([1, 2]).update, null);
});

test('tidy text', function() {
  assert.equal(c.tidyText('  a \n b '), 'a b');
  assert.equal(c.tidyId('## 12'), '12');
});

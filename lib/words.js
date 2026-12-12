// AN UPDATE IN WORDS — for notes, messages and status comments. Each takes an
// update parse() read.
var { tidyOrNull } = require('./text');
var { dateOf, dayLabel } = require('./dates');
var { courierOf } = require('./couriers');

/**
 * Who brought it: the courier's label, and for an aggregator the carrier it
 * names — "Delhivery", "Shiprocket", "Shiprocket (Bluedart)".
 */
function courierFor(p) {
  var c = courierOf(p.source);
  var carrier = tidyOrNull(p.courier);
  if (!c) return carrier || '—';
  return carrier && carrier !== c.label ? c.label + ' (' + carrier + ')' : c.label;
}

/** `AWB: <awb> | <status> Location: <location> and <instructions>`; a part not sent is left out, or a dash. */
function trackingFor(p) {
  var where = [tidyOrNull(p.location), tidyOrNull(p.instructions)].filter(Boolean).join(' and ');
  return 'AWB: ' + (tidyOrNull(p.awb) || '—') + ' | ' + (tidyOrNull(p.status) || '—') + (where ? ' Location: ' + where : '');
}

/** `Order ID: <order> | ` and the tracking. */
function summaryFor(p) {
  return 'Order ID: ' + (tidyOrNull(p.orderId) || '—') + ' | ' + trackingFor(p);
}

/** The reason for a status change: `Delhivery update "In Transit", AWB 4037`. */
function statusReasonFor(p) {
  return courierFor(p) + ' update "' + (tidyOrNull(p.status) || '—') + '"' + (tidyOrNull(p.awb) ? ', AWB ' + tidyOrNull(p.awb) : '');
}

/**
 * THE UPDATE AS A FEW LINES (a chat message, a notification):
 *   Courier: <courier> : <AWB>
 *   Status: <status>
 *   Location: <location>     only when sent
 *   Note: <instructions>     only when sent
 *   EDD: 6 Nov 2026          this update's, else the one already known
 *   PDD: 6 Nov 2026          the same
 *
 * @param {{ edd?: string|null, pdd?: string|null }} [known]  "YYYY-MM-DD" the shipment already has
 */
function linesFor(p, known) {
  known = known || {};
  var lines = ['Courier: ' + courierFor(p) + ' : ' + (tidyOrNull(p.awb) || '—'), 'Status: ' + (tidyOrNull(p.status) || '—')];
  if (tidyOrNull(p.location)) lines.push('Location: ' + tidyOrNull(p.location));
  if (tidyOrNull(p.instructions)) lines.push('Note: ' + tidyOrNull(p.instructions));
  var edd = dateOf(p.edd) || dateOf(known.edd);
  var pdd = dateOf(p.pdd) || dateOf(known.pdd);
  if (edd) lines.push('EDD: ' + dayLabel(edd));
  if (pdd) lines.push('PDD: ' + dayLabel(pdd));
  return lines;
}

module.exports = { courierFor: courierFor, trackingFor: trackingFor, summaryFor: summaryFor, statusReasonFor: statusReasonFor, linesFor: linesFor };

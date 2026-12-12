// WHAT AN UPDATE MEANS. Each courier words its statuses its own way; these
// read them into a few steps every app can act on:
//   manifested   the manifest is made, the pickup is coming
//   shipped      the courier has the parcel (picked up, in transit)
//   dispatched   out for delivery (a milestone only: no status change)
//   delivered
//   rto          turned back to the seller (any RTO, Delhivery StatusType RT)
//   cancelled
// orderStatusFor and milestonesFor take the body as the courier sent it;
// statusTypeOf and rtoReasonFrom take updates parse() already read.
var { tidyOrNull, tidyText } = require('./text');
var { parse } = require('./parse');

var STEPS = Object.freeze({ MANIFESTED: 'manifested', SHIPPED: 'shipped', DISPATCHED: 'dispatched', DELIVERED: 'delivered', RTO: 'rto', CANCELLED: 'cancelled' });

/**
 * The manifest is made and the courier is coming for it: Delhivery's
 * "Manifested"; Shiprocket's "MANIFEST GENERATED", "PICKUP SCHEDULED",
 * "PICKUP GENERATED", "PICKUP QUEUED", "PICKUP RESCHEDULED", "PICKUP
 * EXCEPTION" and "OUT FOR PICKUP". Not "PICKED UP": that is shipped.
 */
function isManifest(status) {
  return /^(MANIFEST(ED| GENERATED)?|PICKUP\b.*|OUT FOR PICKUP)$/.test(status);
}

/** The courier has the parcel: Shiprocket's "PICKED UP" and "SHIPPED", anyone's "In transit". */
function isShipped(status) {
  return status === 'PICKED UP' || status === 'SHIPPED' || status.indexOf('IN TRANSIT') === 0;
}

function upperStatus(p) { return (tidyOrNull(p.status) || '').toUpperCase(); }
function upperType(p) { return String(p.statusType || '').toUpperCase(); }

/**
 * The order status an update means: 'manifested', 'shipped', 'delivered',
 * 'rto' or 'cancelled'; every other status (out for delivery, AWB assigned,
 * delayed…) means no change: null.
 */
function orderStatusFor(update) {
  var p = parse(update) || {};
  var status = upperStatus(p);
  var type = upperType(p);
  if (type === 'RT' || /\bRTO\b/.test(status)) return STEPS.RTO;
  if (type === 'CN' || status.indexOf('CANCEL') === 0) return STEPS.CANCELLED;
  if (status === 'DELIVERED') return STEPS.DELIVERED;
  if (isShipped(status)) return STEPS.SHIPPED;
  if (isManifest(status)) return STEPS.MANIFESTED;
  return null;
}

/**
 * The milestone dates an update records, whatever the order's status:
 * ['manifested'], ['shipped'], ['dispatched'] (out for delivery; Delhivery
 * says "Dispatched") or ['rto']; else []. Delivered is left to the app, and
 * so is "back at the warehouse": couriers mark an RTO delivered before it
 * reaches the seller.
 */
function milestonesFor(update) {
  var p = parse(update) || {};
  var status = upperStatus(p);
  var type = upperType(p);
  if (type === 'RT' || /\bRTO\b/.test(status)) return [STEPS.RTO];
  if (isManifest(status)) return [STEPS.MANIFESTED];
  if (isShipped(status)) return [STEPS.SHIPPED];
  if (status === 'OUT FOR DELIVERY' || status === 'DISPATCHED') return [STEPS.DISPATCHED];
  return [];
}

/** A parsed update's StatusType (Delhivery's) as sent, upper-cased, at most 10 characters; null when none (Shiprocket never sends one). */
function statusTypeOf(p) {
  var t = tidyText(p && p.statusType);
  return t ? t.toUpperCase().slice(0, 10) : null;
}

/**
 * WHY IT WAS RTO'D, in the courier's words. The update that turns a shipment
 * back (Delhivery's first StatusType RT) only says where the parcel is ("Bag
 * Received at Facility"); the reason is on the delivery hub's last word before
 * it: its latest "Pending" (or "Undelivered") update on the way out —
 * "Maximum attempts reached", "Code verified cancellation", "Consignee
 * refused". None: this update's own remark, if any.
 *
 * @param {object[]} earlier  the shipment's updates before this one, parsed, newest first
 * @param {object} current    this update, parsed
 */
function rtoReasonFrom(earlier, current) {
  for (var i = 0; i < (earlier || []).length; i++) {
    var p = earlier[i];
    if (statusTypeOf(p) === 'RT') continue;
    var status = upperStatus(p);
    if ((status === 'PENDING' || status === 'UNDELIVERED') && tidyOrNull(p.instructions)) return tidyOrNull(p.instructions);
  }
  return tidyOrNull(current && current.instructions);
}

/** "In Transit" and "IN TRANSIT " are one status. */
function sameStatus(a, b) {
  return tidyText(a).toUpperCase() === tidyText(b).toUpperCase();
}

module.exports = { STEPS: STEPS, orderStatusFor: orderStatusFor, milestonesFor: milestonesFor, statusTypeOf: statusTypeOf, rtoReasonFrom: rtoReasonFrom,
  sameStatus: sameStatus, isManifest: isManifest, isShipped: isShipped };

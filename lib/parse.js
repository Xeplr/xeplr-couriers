// ONE UPDATE, WHICHEVER COURIER SENT IT, AS THE SAME FIELDS:
//   courier       who carries it ("Delhivery"; for Shiprocket, the carrier it names: "Bluedart")
//   source        which courier's system sent it ("delhivery", "shiprocket")
//   orderId       the order id it names, tidied (options.tidyId), or null
//   otherIds      its other ids for the same order, tidied, never orderId again
//   awb           the waybill, as sent
//   status        the courier's status, as sent ("In Transit", "RTO INITIATED")
//   at            when, as sent (dates.js wallTimeOf reads it)
//   location, instructions, statusType ("UD", "RT", "DL", "CN"; Delhivery only)
//   edd, pdd      expected / promised delivery date, as sent (dates.js dateOf)
//   packageType   "Pre-paid" / "COD", when sent
// Which courier sent it is read off the body's shape (couriers/index.js).
var { tidyId: defaultTidyId } = require('./text');
var { couriers } = require('./couriers');

/**
 * @param {object} update  the body as the courier sent it
 * @param {{ tidyId?: (v: any) => string|null }} [options]  how the app keeps an order id (default: text.tidyId)
 */
function parse(update, options) {
  var u = update && typeof update === 'object' ? update : {};
  var tidyId = (options && options.tidyId) || defaultTidyId;
  var list = couriers();
  for (var i = 0; i < list.length; i++) {
    for (var j = 0; j < list[i].formats.length; j++) {
      var f = list[i].formats[j];
      if (!f.matches(u)) continue;
      var raw = f.parse(u);
      var p = {
        courier: raw.courier, source: list[i].name, orderId: tidyId(raw.orderId), otherIds: [], awb: raw.awb, status: raw.status, at: raw.at,
        location: raw.location, instructions: raw.instructions, statusType: raw.statusType, edd: raw.edd, pdd: raw.pdd, packageType: raw.packageType
      };
      p.otherIds = (raw.otherIds || []).map(tidyId).filter(function(id, k, all) { return id && id !== p.orderId && all.indexOf(id) === k; });
      return p;
    }
  }
  return null;
}

module.exports = { parse: parse };

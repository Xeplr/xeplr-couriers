// SHIPROCKET — an aggregator: the parcel travels with a carrier it names
// (courier_name: Bluedart, Xpressbees, Delhivery…).
//   { awb, order_id, channel_order_id, current_status, current_timestamp, etd,
//     courier_name, scans: [{ date, activity, location }, …] }   (newest scan first)
// Taking its orders from Shopify, it sends Shopify's own order id in order_id
// and maybe the shop's order number in channel_order_id: both are ids for the
// order (orderId, otherIds). It sends no StatusType: RTO is in its words
// ("RTO INITIATED", "RTO DELIVERED").
//
// The CATCH-ALL: Shiprocket's form is the one any body that matches no other
// courier is read as, so it stays last (couriers/index.js).

module.exports = {
  name: 'shiprocket',
  label: 'Shiprocket',
  catchAll: true,
  formats: [
    {
      name: 'tracking',
      matches: function() { return true; },
      parse: function(b) {
        var scan = Array.isArray(b.scans) && b.scans[0] ? b.scans[0] : {};
        var carrier = b.courier_name == null ? '' : String(b.courier_name).replace(/\s+/g, ' ').trim();
        return { courier: carrier || 'Shiprocket', orderId: b.order_id, otherIds: [b.channel_order_id], awb: b.awb, status: b.current_status, at: b.current_timestamp,
          location: scan.location, instructions: null, statusType: null, edd: b.etd, pdd: null, packageType: null };
      }
    }
  ]
};

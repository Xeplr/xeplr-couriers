// DELHIVERY — two pushes reach the same webhook:
//   Shipment (B2C):  { Shipment: { AWB, ReferenceNo, PackageType, ExpectedDeliveryDate, PromisedDeliveryDate,
//                      Status: { Status, StatusDateTime, StatusType, StatusLocation, Instructions } } }
//   B2B (freight):   { mwn, lrnum, status, status_type, timestamp, location, shipment_remark,
//                      expected_delivery_date, promised_delivery_date, package_type, … }
// The B2B push names no order at all, only the waybill (mwn): orderId null,
// so the app finds the order by AWB.
//
// StatusType: "UD" on the way to the customer, "RT" on the way back, "DL"
// delivered (to the customer, or back to the seller on an "RTO" scan), "CN"
// cancelled.

module.exports = {
  name: 'delhivery',
  label: 'Delhivery',
  formats: [
    {
      name: 'shipment',
      matches: function(b) { return Boolean(b.Shipment) && typeof b.Shipment === 'object'; },
      parse: function(b) {
        var s = b.Shipment;
        var st = s.Status && typeof s.Status === 'object' ? s.Status : {};
        return { courier: 'Delhivery', orderId: s.ReferenceNo, awb: s.AWB, status: st.Status, at: st.StatusDateTime, location: st.StatusLocation,
          instructions: st.Instructions, statusType: st.StatusType, edd: s.ExpectedDeliveryDate, pdd: s.PromisedDeliveryDate, packageType: s.PackageType };
      }
    },
    {
      name: 'b2b',
      matches: function(b) { return b.mwn != null || (b.lrnum != null && b.status_type != null); },
      parse: function(b) {
        return { courier: 'Delhivery', orderId: null, awb: b.mwn, status: b.status, at: b.timestamp, location: b.location,
          instructions: b.shipment_remark, statusType: b.status_type, edd: b.expected_delivery_date, pdd: b.promised_delivery_date, packageType: b.package_type };
      }
    }
  ]
};

// Couriers' own sample payloads, for the tests (as they reached a live webhook).

// Shiprocket's own sample payload (their "Download Sample Payload"), trimmed to two scans.
var SHIPROCKET = {
  awb: 59629792084, current_status: 'Delivered', order_id: '13905312',
  current_timestamp: '2021-07-02 16:41:59', etd: '2021-07-02 16:41:59', current_status_id: 7,
  shipment_status: 'Delivered', shipment_status_id: 7, channel_order_id: 'enter your channel order id',
  channel: 'enter your channel name', courier_name: 'Bluedart',
  scans: [{ date: '2019-06-25 12:08:00', activity: 'SHIPMENT DELIVERED', location: 'PATIALA' },
    { date: '2019-06-24 18:56:00', activity: 'SHIPMENT PICKED UP', location: 'COD PROCESSING CENTRE I' }]
};
// Delhivery's sample (their "Shipment" push), as they sent it.
var DELHIVERY = {
  Shipment: {
    Status: { Status: 'Manifested', StatusDateTime: '2019-01-09T17:10:42.767', StatusType: 'UD',
      StatusLocation: 'Chandigarh_Raiprkln_C (Chandigarh)', Instructions: 'Manifest uploaded' },
    PickUpDate: '2019-01-09 17:10:42.543', NSLCode: 'X-UCI', Sortcode: 'IXC/MDP', ReferenceNo: '28', AWB: 'XXXXXXXXXXXX'
  }
};

// Delhivery's B2B (freight) push, as it reached a live webhook on 2026-10-30.
var DELHIVERY_B2B = {
  shipment_remark: 'Vehicle departed from client location', mwn: '40377410005003', status_type: 'UD', lrnum: '322126622', count: 2,
  expected_delivery_date: '2026-11-06 23:59:59.000', package_type: 'Pre-paid', cl_uuid: 'cms::client::509e7181-51c7-11f0-8d4f-021e0a8efa33',
  promised_delivery_date: '2026-11-06 23:59:59.000', name: 'Soma Chatterjee, Soma Chatterjee', location: 'Delhi_RaghubirNagar_L (Delhi)',
  timestamp: '2026-10-30T18:20:13', status: 'In Transit'
};

module.exports = { SHIPROCKET: SHIPROCKET, DELHIVERY: DELHIVERY, DELHIVERY_B2B: DELHIVERY_B2B };

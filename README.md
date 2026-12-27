# @xeplr/couriers

Indian couriers, **Delhivery** and **Shiprocket**, in one shape:

- **Tracking.** Point both at one webhook. Every update comes out with the same fields and one of a few plain steps: manifested, shipped, out for delivery, delivered, RTO or cancelled.
- **Calling them.** Get rates from every account side by side, then book the one you choose (AWB, pickup and label). See [Rates and booking](#rates-and-booking).

## Tested with Delhivery and Shiprocket

Both couriers have been tested end to end against a live order desk, receiving their real tracking updates:

| Courier | What was tested |
|---|---|
| **Delhivery** | The B2C Shipment push and the B2B (freight) push, from manifest to delivery, and returns (RTO) |
| **Shiprocket** | Its tracking webhook (x-api-key auth) for the carriers it books, Xpressbees among them, from pickup to delivery |

The tests in this package run against the couriers' own sample payloads, plus a Delhivery B2B update captured from a live webhook.

```
npm install @xeplr/couriers
```

No dependencies. Node 20 or later. MIT.

**This version reads what couriers send you.** Calling the couriers (creating a shipment, booking a pickup, tracking by AWB, labels, serviceability) is the next step and is not in it yet.

## The webhook

One URL for every courier. Which courier sent an update is read off its shape.

```js
var express = require('express');
var couriers = require('@xeplr/couriers');

app.post('/api/shipments',
  express.text({ type: function() { return true; }, limit: '1mb' }),   // every content type, as text
  couriers.createWebhook({
    key: function(req) { return process.env.COURIER_KEY; },           // the x-api-key to demand; none: open
    receive: async function(update) {                                 // runs after the 200
      var p = couriers.parse(update);
      var step = couriers.orderStatusFor(update);                     // 'shipped', 'rto', … or null
      // find the order by p.orderId, p.otherIds or p.awb, and store it
    },
    log: console,
    label: 'shipments'                                                // log lines read "[shipments] hit {…}"
  }));
```

What it does, and why:

- **It answers 200 at once.** `receive` runs afterwards. To a courier anything but a quick 200 is a failed delivery, so a slow database is never its problem. A failure inside `receive` is logged, not thrown.
- **The key is the `x-api-key` header.** In Shiprocket's webhook form pick "Auth Token Type: x-api-key" and paste the key; Delhivery's hook sends the same header. While `key()` returns nothing the URL is open. `key(req)` can answer per company, so each company keeps its own key.
- **Keep "shiprocket", "kartrocket", "sr" and "kr" out of the path.** Shiprocket's form refuses URLs with them.
- **Any body is read:** JSON, JSON labelled text/plain, a form, or a form whose one field holds JSON. Mount it with the text parser above, after your app's JSON parser. A blank body, or one that is not an object, is answered 400, so it shows in the courier's own log instead of being stored as blanks.
- **Every hit is logged first**, refused ones too, as one line of JSON: IP, content type, length, user agent, whether a key was sent, and the body in full. Never the key itself.

## One update, the same fields

`parse(update, options?)` returns:

| Field | What it is |
|---|---|
| `courier` | Who carries it: "Delhivery"; for Shiprocket, the carrier it names ("Bluedart"), else "Shiprocket" |
| `source` | Which courier's system sent it: `delhivery`, `shiprocket` |
| `orderId` | The order id it names, tidied; `null` for Delhivery's B2B push, which names only the waybill |
| `otherIds` | Its other ids for the same order. Shiprocket sends Shopify's order id in `order_id` and maybe the shop's order number in `channel_order_id`: try both |
| `awb` | The waybill, as sent |
| `status` | The courier's own status, as sent ("In Transit", "RTO INITIATED") |
| `at` | When, as sent. `wallTimeOf(at)` reads it |
| `location`, `instructions` | Where, and the courier's remark ("Consignee unavailable") |
| `statusType` | Delhivery's: `UD` on the way out, `RT` on the way back, `DL` delivered, `CN` cancelled. Shiprocket sends none |
| `edd`, `pdd` | Expected and promised delivery date, as sent. `dateOf()` reads them |
| `packageType` | "Pre-paid" or "COD", when sent |

Order ids: by default a leading `#` is dropped (`"#GA2922"` → `"GA2922"`). If you keep order numbers another way, pass your own rule so updates match your orders: `parse(update, { tidyId: function(v) { … } })`.

## What it means

| Function | Gives |
|---|---|
| `orderStatusFor(update)` | `'manifested'`, `'shipped'`, `'delivered'`, `'rto'`, `'cancelled'`, or `null` for a status that changes nothing (out for delivery, AWB assigned, delayed). Takes the body as sent |
| `milestonesFor(update)` | The dates an update records: `['manifested']`, `['shipped']`, `['dispatched']` (out for delivery) or `['rto']`, else `[]`. Delivered is left to you. Takes the body as sent |
| `rtoReasonFrom(earlier, current)` | Why it turned back, in the courier's words. The update that turns a shipment back only says where the parcel is; the reason is the delivery hub's latest "Pending" or "Undelivered" remark before it ("Maximum attempts reached", "Code verified cancellation"). `earlier`: the shipment's earlier updates, parsed, newest first |
| `statusTypeOf(p)` | A parsed update's StatusType, upper-cased, or `null` |
| `sameStatus(a, b)` | `"In Transit"` and `" IN TRANSIT "` are one status: for skipping repeats |
| `STEPS` | The step names, as constants |

How statuses are read:

- **RTO** wins: any status with "RTO" in it (Shiprocket's "RTO INITIATED", "RTO DELIVERED"), or Delhivery's StatusType `RT`, or an "RTO" scan with `DL` (back at the seller).
- **Cancelled:** a status starting "CANCEL" (Shiprocket spells it "CANCELED"), or StatusType `CN`.
- **Shipped:** "PICKED UP", "SHIPPED", anything starting "IN TRANSIT".
- **Manifested:** "MANIFESTED", "MANIFEST GENERATED", every "PICKUP …" step and "OUT FOR PICKUP". "PICKED UP" is shipped, not manifested.
- **Back at the warehouse is never read from a courier.** Couriers mark an RTO delivered before it reaches the seller, so only your own check should record it.

## In words

For notes, chat messages and status comments. Each takes a parsed update.

| Function | Example |
|---|---|
| `courierFor(p)` | `Delhivery`, `Shiprocket (Bluedart)` |
| `summaryFor(p)` | `Order ID: GA2922 \| AWB: 4037 \| In Transit Location: Hubli_H (Karnataka) and Trip Arrived` |
| `trackingFor(p)` | The same without the order |
| `statusReasonFor(p)` | `Delhivery update "In Transit", AWB 4037` |
| `linesFor(p, known?)` | `['Courier: Delhivery : 4037', 'Status: In Transit', 'Location: …', 'Note: …', 'EDD: 6 Nov 2026', 'PDD: 6 Nov 2026']`. Location and note only when sent; EDD and PDD from this update, else from `known` (`{ edd, pdd }` the shipment already has) |

## Dates

Couriers send India time with no zone. It is read as the wall time it says, never shifted.

- `wallTimeOf(at)`: `"2021-07-02 16:41:59"`, `"2019-01-09T17:10:42.767"`, `"02 07 2021 16:41:59"` → `"2021-07-02T16:41"`, else `null`.
- `dateOf(v)`: `"2026-11-06 23:59:59.000"`, `"06 11 2026"` → `"2026-11-06"`. Blanks, placeholders (`0000-00-00`, `1970-01-01`) and impossible days are `null`, so a missing date never overwrites a known one.
- `dayLabel("2026-11-06")` → `"6 Nov 2026"`.

## Adding a courier

```js
couriers.registerCourier({
  name: 'xpressbees', label: 'Xpressbees',
  formats: [{
    name: 'push',
    matches: function(body) { return body.xb_awb != null; },
    parse: function(body) { return { courier: 'Xpressbees', orderId: body.ref, awb: body.xb_awb, status: body.state, at: body.time }; }
  }]
});
```

A courier's formats are tried before Shiprocket's, which is the catch-all for any body nobody else claims. Registering a name again replaces it. `couriers()` lists them in the order tried; `courierOf(name)` finds one.

## Rates and booking

**Rates** come from every courier account at once. Shiprocket gives one row per carrier it books (DTDC, Xpressbees, Blue Dart…), and Delhivery gives Surface and Express. **Booking** then uses the row you choose.

```js
var couriers = require('@xeplr/couriers');

var accounts = [
  { courier: 'shiprocket', label: 'Shiprocket', login: { email, password, pickupLocation: 'Main warehouse', pickupPin: '110028' } },
  { courier: 'delhivery',  label: 'Delhivery',  login: { token, warehouseName: 'Main warehouse', pickupPin: '110028', staging: false } }
];

var { rates, problems } = await couriers.rates({
  accounts,
  parcel: { toPin: '700016', weightKg: 1.4, lengthCm: 30, widthCm: 20, heightCm: 12, cod: false, value: 2450 },
  signal            // optional: stops every call
});
// rates: [{ courier, via, serviceId, name, mode: 'surface'|'air', price, etaDays, cod, account, cheapest?, fastest? }], cheapest first
// problems: [{ courier, label, code, message }]: a courier that failed; the others still answer

var booked = await couriers.book({
  account: accounts[0], choice: rates[0],
  shipment: { orderId: '#1042', to: { name, phone, email, address, city, state, pin },
              items: [{ name, sku, units, price }], value: 2450, cod: false,
              parcel: { weightKg: 1.4, lengthCm: 30, widthCm: 20, heightCm: 12 } }
});
// → { courier, awb, carrier, shipmentId, courierOrderId, labelUrl }

await couriers.checkAccount(accounts[0]);   // a connection's Test: a sentence, or throws one
```

**Where the parcel leaves from.** Each login carries its warehouse, under the name that courier registered it:

| Courier | Login | Warehouse |
|---|---|---|
| Shiprocket | `email`, `password`: an API user (Settings → API) | `pickupLocation`: the pickup address's name (Settings → Pickup addresses). `checkAccount` finds it and checks its pin |
| Delhivery | `token` (One panel → Settings → API setup); `staging: true` for the test system | `warehouseName`: as registered with Delhivery. Delhivery cannot list warehouses, so the first booking checks it |

Both also need `pickupPin`, the warehouse's pin code; rates are asked from there. In Xeplr apps these logins are `@xeplr/connections`' **Shiprocket** and **Delhivery** connections.

**What a booking does:**
- **Shiprocket:** it makes the order, takes the chosen carrier's AWB, asks for the pickup and gets the label. If a step fails after the order exists, it refuses with `COURIER_PARTLY_BOOKED` and `err.shipmentId`, so nobody books it twice.
- **Delhivery:** it makes the shipment, which gives the AWB at once, then gets the label. Delhivery picks up on its usual schedule.

**Rules:**
- **Parcels only.** Only a parcel to a customer is booked for now. `type: 'freight'` and `type: 'return'` are refused by name (`COURIER_TYPE_NOT_YET`) rather than booked the wrong way.
- **Checked first.** The parcel and the shipment are checked before anything is sent, and the refusal says what is missing (`COURIER_BAD_PARCEL`, `COURIER_BAD_SHIPMENT`).
- **No serving courier.** A pin no courier serves gives no rates and no problem. Delhivery is left out of cash-on-delivery rates where it takes no cash.
- **Stoppable.** Every call takes the caller's `signal` and a time limit (`timeoutMs`, default 20 s).
- **Codes:**
  - `COURIER_LOGIN` (sign-in refused), `COURIER_REFUSED` (the courier refused, with its own reason), `COURIER_NO_WAREHOUSE`, `COURIER_PIN_MISMATCH`, `COURIER_PIN`;
  - `COURIER_TIMEOUT`, `COURIER_UNREACHABLE`, `STOPPED`;
  - `COURIER_UNKNOWN`, `COURIER_NO_PICKUP_PIN`, `COURIER_NO_ACCOUNTS`, `COURIER_BAD_CHOICE`.
- **Shiprocket's token** is kept in the process for 9 days (Shiprocket allows 10). A 401 signs in again once, and so does a changed password.
- **More couriers:** `couriers.registerCaller({ name, label, rates, book, check })` adds one.

**Tested** against a local server with both couriers' documented paths and answers (`test/standIn.js`), not against live accounts yet.

## Tests

```
npm test
```

They run against the couriers' own sample payloads and the webhook on a real HTTP server. Rates and booking run against a local stand-in for both couriers' APIs (`test/calls.test.js`).

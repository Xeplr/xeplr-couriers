# @xeplr/couriers — map

Indian couriers (Delhivery, Shiprocket): tracking updates read into one shape, and
calling them (rates from every account, booking the chosen one). No dependencies (Node's fetch). Lifted from
Taskie (`xeplr-labs/taskie/api/modules/shipments`), which now uses it.

## What lives where

- `index.js` — the public exports, grouped. Nothing else.
- `lib/couriers/` — one file per courier: `{ name, label, formats: [{ name, matches, parse }], catchAll? }`.
  - `delhivery.js` — the Shipment (B2C) push and the B2B (freight) push (orderId null: by AWB).
  - `shiprocket.js` — the catch-all: any body nobody else claims is read as Shiprocket's.
  - `index.js` — the registry: `registerCourier`, `couriers()` (catch-alls last), `courierOf`.
- `lib/parse.js` — `parse(update, { tidyId })` → the common fields (list at the top of the file). Adds `source`, tidies ids, de-duplicates `otherIds`.
- `lib/status.js` — `orderStatusFor`, `milestonesFor` (take the BODY), `statusTypeOf`, `rtoReasonFrom` (take PARSED updates), `sameStatus`, `STEPS`, `isManifest`/`isShipped`.
- `lib/words.js` — `courierFor` (label + carrier from the registry), `trackingFor`, `summaryFor`, `statusReasonFor`, `linesFor`.
- `lib/dates.js` — `wallTimeOf`, `dateOf`, `dayLabel`. India time, never shifted.
- `lib/body.js` — `readBody`: JSON / text JSON / form / form-holding-JSON.
- `lib/webhook.js` — `createWebhook({ key, receive, log, label })`: log every hit, x-api-key check, 400 on blank, 200 then `receive` in `setImmediate`.
- `lib/calls/` — CALLING couriers. `index.js`: `rates({ accounts, parcel, signal, timeoutMs })` (all accounts in parallel, `Promise.allSettled` → `{ rates, problems }`, cheapest/fastest marked), `book({ account, choice, shipment })`, `check(account)` (exported as `checkAccount`), `registerCaller`, `checkType` (only `parcel`; `NOT_YET` freight/return), `checkParcel`, `checkLogin` (pickupPin).
  - `http.js` — `send()` (fetch + `AbortSignal.any([signal, timeout])`, never throws on status; `STOPPED`/`COURIER_TIMEOUT`/`COURIER_UNREACHABLE`), `query()`, `failed(code, message)`.
  - `shiprocket.js` — token kept 9 days per email+password, 401 → sign in once more (`call`); `rates` (serviceability, a row per carrier), `book` (adhoc order → assign AWB → pickup → label; `COURIER_PARTLY_BOOKED` + `shipmentId` after the order), `check` (pickup addresses: name + pin), `endpoint`.
  - `delhivery.js` — `serves` (pin-codes: delivers? COD?), `rates` (kinko charges per mode S/E + expected_tat, a failed tat = no days), `book` (cmu/create form `format=json&data=` with `pickup_location.name` → waybill → packing_slip label), `check` (token + pickup pin), `endpoint` (+ `staging`).

## To change X, edit Y

- A courier sends a new shape → a format in its file under `lib/couriers/`, plus its sample in `test/fixtures.js`.
- A new courier → a new file in `lib/couriers/`, listed in `lib/couriers/index.js` (before the catch-all).
- A status read the wrong way → `lib/status.js` (`orderStatusFor` / `milestonesFor`), with a case in `test/status.test.js`.
- The words in a note or message → `lib/words.js`.
- How a courier is called (rates, booking) → its file in `lib/calls/`, plus the stand-in in `test/standIn.js`; a new courier → a file there with `{ name, label, rates, book, check }`, listed in `lib/calls/index.js` `callers`.
- Freight / return booking → `lib/calls/index.js` `TYPES` / `NOT_YET`, then each courier's `book`.

## Traps

- `statusTypeOf` and `rtoReasonFrom` take parsed updates. Handing them a raw body re-reads nothing: a raw Delhivery body has no `statusType` key.
- Keep a catch-all courier last: without one, `parse` returns null for unknown bodies (tested).
- The webhook must answer before `receive` runs; never `await` it before `res`.
- Never log the key, only `keySent`.
- Taskie depends on the exact field list and words (its tests check them): a change here is a change there.
- Logins come from `@xeplr/connections`' shiprocket / delhivery types (`toConnection` → the login shape here). Never read process.env.
- Every call passes `signal` + `timeoutMs` to `http.send`.

## Not here yet

Freight and return booking, cancel, track by AWB, a Delhivery pickup request, the manifest PDF; actions steps (Get courier rates / Book courier). Not yet run against live accounts.

## Tests

`npm test` — node:test, no database. `test/webhook.test.js` runs a real Express server; `test/calls.test.js` runs rates/booking against `test/standIn.js` (a local server with both couriers' paths and answers).

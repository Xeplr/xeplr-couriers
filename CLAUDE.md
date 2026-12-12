# @xeplr/couriers — map

Indian couriers' tracking updates (Delhivery, Shiprocket) read into one shape.
Pure rules plus one Express-shaped handler; no dependencies. Lifted from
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

## To change X, edit Y

- A courier sends a new shape → a format in its file under `lib/couriers/`, plus its sample in `test/fixtures.js`.
- A new courier → a new file in `lib/couriers/`, listed in `lib/couriers/index.js` (before the catch-all).
- A status read the wrong way → `lib/status.js` (`orderStatusFor` / `milestonesFor`), with a case in `test/status.test.js`.
- The words in a note or message → `lib/words.js`.

## Traps

- `statusTypeOf` and `rtoReasonFrom` take parsed updates. Handing them a raw body re-reads nothing: a raw Delhivery body has no `statusType` key.
- Keep a catch-all courier last: without one, `parse` returns null for unknown bodies (tested).
- The webhook must answer before `receive` runs; never `await` it before `res`.
- Never log the key, only `keySent`.
- Taskie depends on the exact field list and words (its tests check them): a change here is a change there.

## Not here yet

Calling couriers: sign-in (Shiprocket email+password → token ~10 days; Delhivery fixed token), create shipment / AWB, pickup, labels and manifest, track by AWB, cancel, serviceability. Planned as connection types in `@xeplr/connections` and steps in `@xeplr/actions`.

## Tests

`npm test` — node:test, no database. `test/webhook.test.js` runs a real Express server.

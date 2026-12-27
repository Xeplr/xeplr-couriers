// @xeplr/couriers — Indian couriers (Delhivery, Shiprocket): their tracking
// updates read into one shape and one set of steps, and calling them — rates
// from every account, booking the one chosen. See README.md; the map is CLAUDE.md.
var text = require('./lib/text');
var dates = require('./lib/dates');
var couriers = require('./lib/couriers');
var { parse } = require('./lib/parse');
var status = require('./lib/status');
var words = require('./lib/words');
var { readBody } = require('./lib/body');
var { createWebhook } = require('./lib/webhook');
var calls = require('./lib/calls');

module.exports = {
  // reading an update
  parse: parse,
  readBody: readBody,
  createWebhook: createWebhook,
  // what it means
  STEPS: status.STEPS,
  orderStatusFor: status.orderStatusFor,
  milestonesFor: status.milestonesFor,
  statusTypeOf: status.statusTypeOf,
  rtoReasonFrom: status.rtoReasonFrom,
  sameStatus: status.sameStatus,
  // in words
  courierFor: words.courierFor,
  trackingFor: words.trackingFor,
  summaryFor: words.summaryFor,
  statusReasonFor: words.statusReasonFor,
  linesFor: words.linesFor,
  // dates and text
  wallTimeOf: dates.wallTimeOf,
  dateOf: dates.dateOf,
  dayLabel: dates.dayLabel,
  tidyText: text.tidyText,
  tidyId: text.tidyId,
  // calling couriers: rates, booking, a login check
  rates: calls.rates,
  book: calls.book,
  checkAccount: calls.check,
  registerCaller: calls.registerCaller,
  // the couriers
  registerCourier: couriers.registerCourier,
  couriers: couriers.couriers,
  courierOf: couriers.courierOf
};

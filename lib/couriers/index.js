// THE COURIERS, in the order a body is tried against them: every courier's
// own formats first, in the order registered, and a catch-all courier
// (Shiprocket) last, so a new courier's shape is never swallowed by it.
//
// A courier is { name, label, formats: [{ name, matches(body), parse(body) }], catchAll? }.
// parse returns the common fields (parse.js FIELDS) except source, which is
// the courier's name. Add one with registerCourier().
var list = [require('./delhivery'), require('./shiprocket')];

function check(c) {
  if (!c || typeof c.name !== 'string' || !c.name) throw new Error('A courier needs a name.');
  if (typeof c.label !== 'string' || !c.label) throw new Error('Courier "' + c.name + '" needs a label.');
  if (!Array.isArray(c.formats) || !c.formats.length) throw new Error('Courier "' + c.name + '" needs at least one format.');
  c.formats.forEach(function(f) {
    if (typeof f.matches !== 'function' || typeof f.parse !== 'function') throw new Error('Courier "' + c.name + '": every format needs matches() and parse().');
  });
}

/** Adds a courier, or replaces the one with its name. */
function registerCourier(courier) {
  check(courier);
  list = list.filter(function(c) { return c.name !== courier.name; }).concat([courier]);
}

/** Every courier, catch-alls last. */
function couriers() {
  return list.filter(function(c) { return !c.catchAll; }).concat(list.filter(function(c) { return c.catchAll; }));
}

/** The courier by name, or null. */
function courierOf(name) {
  return list.find(function(c) { return c.name === name; }) || null;
}

module.exports = { registerCourier: registerCourier, couriers: couriers, courierOf: courierOf };

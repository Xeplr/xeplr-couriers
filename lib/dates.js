// Couriers' times and dates. Indian couriers send India time with no zone
// ("2021-07-02 16:41:59", "2019-01-09T17:10:42.767", "02 07 2021 16:41:59"),
// so a time is read as the wall time it says, never shifted.
var { tidyText } = require('./text');

var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A courier's time -> the wall time "YYYY-MM-DDTHH:MM", or null. Accepts
 * year first ("2021-07-02 16:41:59", "2019-01-09T17:10:42.767") and day
 * first ("02 07 2021 16:41:59", "02/07/2021 16:41").
 */
function wallTimeOf(at) {
  var s = tidyText(at);
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
  if (m) return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5];
  m = /^(\d{2})[ \/-](\d{2})[ \/-](\d{4})[ T](\d{2}):(\d{2})/.exec(s);
  if (m) return m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + ':' + m[5];
  return null;
}

/**
 * A courier's date ("2026-11-06 23:59:59.000", "06 11 2026", "2026-11-06")
 * -> "YYYY-MM-DD", or null: for a blank (Shiprocket's etd: " "), a
 * placeholder ("0000-00-00", "1970-01-01") or a day the calendar does not have.
 */
function dateOf(v) {
  var s = tidyText(v);
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  var ymd = m ? [m[1], m[2], m[3]] : null;
  m = ymd ? null : /^(\d{2})[ \/-](\d{2})[ \/-](\d{4})/.exec(s);
  if (m) ymd = [m[3], m[2], m[1]];
  if (!ymd) return null;
  var d = new Date(Date.UTC(+ymd[0], +ymd[1] - 1, +ymd[2]));
  var real = +ymd[0] >= 2000 && d.getUTCFullYear() === +ymd[0] && d.getUTCMonth() === +ymd[1] - 1 && d.getUTCDate() === +ymd[2];
  return real ? ymd.join('-') : null;
}

/** "2026-11-06" -> "6 Nov 2026". */
function dayLabel(ymd) {
  var p = String(ymd).split('-');
  return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] + ' ' + p[0];
}

module.exports = { wallTimeOf: wallTimeOf, dateOf: dateOf, dayLabel: dayLabel };

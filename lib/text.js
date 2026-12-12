// Small text helpers every courier rule shares.

/** Any value as one line of text: runs of spaces become one, ends trimmed; null/undefined -> ''. */
function tidyText(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

/** tidyText, or null when nothing is left. */
function tidyOrNull(value) {
  var s = tidyText(value);
  return s || null;
}

/**
 * An order id as a courier sent it, tidied: one line, a leading "#" dropped
 * ("#GA2922" -> "GA2922", 13905312 -> "13905312"), or null. The default for
 * parse(); an app that keeps its order numbers another way passes its own.
 */
function tidyId(value) {
  var s = tidyText(value).replace(/^#+\s*/, '');
  return s || null;
}

module.exports = { tidyText: tidyText, tidyOrNull: tidyOrNull, tidyId: tidyId };

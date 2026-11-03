'use strict';
const now = () => new Date().toISOString();
const flag = (v) => (v ? 1 : 0);

/** Build `col = ?, col2 = ?` from a patch limited to allowed columns. Returns null when nothing to update. */
function setClause(patch, allowed) {
  const cols = Object.keys(patch).filter((k) => allowed.includes(k) && patch[k] !== undefined);
  if (!cols.length) return null;
  return { sql: cols.map((c) => `${c} = ?`).join(', '), params: cols.map((c) => patch[c]) };
}
module.exports = { now, flag, setClause };

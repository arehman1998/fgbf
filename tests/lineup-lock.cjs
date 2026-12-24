// Lock copies saved picks, keeps last period's starters otherwise, and never reads the workbook between writes
// (each such read recalculates the whole workbook; it cost ~3 minutes in the Minor 1 rehearsal).
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const log = [];
const grid = (r, c) => Array.from({ length: r }, () => Array(c).fill(''));
function sheet(name, rows) {
  const at = (r, c) => (rows[r - 1] || [])[c - 1] ?? '';
  return { name, rows, getMaxRows: () => rows.length, getMaxColumns: () => rows[0].length, getLastRow: () => rows.length,
    getRange(r, c, nr = 1, nc = 1) {
      if (r === 'A5') { r = 5; c = 1; }
      const read = () => { log.push('read ' + name); return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(at(r + i, c + j)))); };
      const set = v => { log.push('write ' + name); rows[r - 1][c - 1] = v; };
      return { getDisplayValues: read, getValues: read, getDisplayValue: () => read()[0][0], getFormulas: () => read().map(q => q.map(v => v.startsWith('=') ? v : '')), setValue: set, setFormula: set };
    } };
}
const slots = [[1, 18], [1, 21], [1, 23], [1, 26], [7, 18], [7, 21], [7, 23], [7, 26]];
const names = ['AR', 'Chin', 'Huq', 'Ilya', 'Lij', 'Roho', 'Shah', 'Tan'];
const tab = grid(30, 26), prev = grid(30, 26), lc = grid(80, 12);
names.forEach((n, i) => {
  const [r, c] = slots[i];
  tab[r - 1][c - 1] = prev[r - 1][c - 1] = n;
  for (let k = 1; k <= 4; k++) { tab[r - 1 + k][c - 1] = n + 'old' + k; prev[r - 1 + k][c - 1] = n + k; }
  const row = i * 9; lc[row][0] = n; lc[row + 1][1] = 'Roster';
  for (let k = 1; k <= 6; k++) lc[row + 1 + k][1] = n + k;
  for (let k = 1; k <= 4; k++) { const p = i * 4 + k - 1; tab[1 + p % 22][[1, 4, 7, 10][Math.floor(p / 22)]] = n + k; }
});
tab[23 - 1][10] = 'AR5';
const st = grid(200, 20); st[9][13] = 'min1.2';
const subs = [['Owner', '', '', '', ''], ['AR', 'AR1', 'AR5', 'AR3', 'AR4'], ['Tan', 'Tan1', 'Gone', 'Tan3', 'Tan4']];
const tabs = { 'min1.1': sheet('min1.1', prev), 'min1.2': sheet('min1.2', tab), 'Lineup Center': sheet('Lineup Center', lc), 'Standings 2.0': sheet('Standings 2.0', st), 'Lineup Submissions': sheet('Lineup Submissions', subs) };
const claims = sheet('claims', grid(3, 9));
const ctx = vm.createContext({ console, statsKey_: s => String(s).trim().toLowerCase(), key_: s => String(s).trim().toLowerCase(),
  a1_: (r, c) => String.fromCharCode(64 + c) + r, SUBMISSIONS_TAB: 'Lineup Submissions', OWNER_NAMES: Object.fromEntries(names.map(n => [n.toLowerCase(), n])),
  movesSwaps_: () => { claims.getRange(1, 1).getDisplayValues(); return {}; },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) },
  SpreadsheetApp: { openById: () => ({ getSheetByName: n => tabs[n] || null }), flush() {} } });
vm.runInContext(fs.readFileSync('feed/LineupLock.gs', 'utf8'), ctx);
const r = ctx.lineupLockPeriod_([{ id: 'min1.1', name: 'Kickoff' }, { id: 'min1.2', name: 'Minor 1' }], 'min1.2', false);
assert.equal(r.ok, true);
assert.deepEqual([1, 2, 3, 4].map(k => tab[k][17]), ['AR1', 'AR5', 'AR3', 'AR4']);          // saved lineup copied
assert.equal(tab[2][18], '=L23');                                                              // and linked to that player's total
assert.deepEqual([1, 2, 3, 4].map(k => tab[k][20]), ['Chin1', 'Chin2', 'Chin3', 'Chin4']);   // no save: last period's starters
assert.deepEqual([1, 2, 3, 4].map(k => tab[6 + k][25]), ['Tan1', 'Tan2', 'Tan3', 'Tan4']);   // off-roster pick replaced
assert.ok(r.issues.some(x => x.includes('Gone')));
assert.equal(st[9][18], 'Provisional'); assert.match(lc[4][0], /^🔒 LOCKED/);
const w = log.map((x, i) => x.startsWith('write') ? i : -1).filter(i => i >= 0);
assert.equal(w.length, 66);
assert.equal(log.slice(w[0], w[65] + 1).filter(x => x.startsWith('read')).length, 0);
console.log('PASS: lineup lock copies picks, keeps starters, no reads between writes');
// A second lock with nothing changed rewrites only the banner.
log.length = 0; st[9][18] = 'Provisional';
ctx.lineupLockPeriod_([{ id: 'min1.1', name: 'Kickoff' }, { id: 'min1.2', name: 'Minor 1' }], 'min1.2', false);
assert.deepEqual(log.filter(x => x.startsWith('write')), ['write Lineup Center']);
console.log('PASS: unchanged lineup cells are not rewritten');

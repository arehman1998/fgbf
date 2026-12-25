// The public archive of a Final period (Code.gs): scores and map numbers, and the Final starters apart from them.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const grid = Array.from({ length: 60 }, (_, r) => Array.from({ length: 40 }, (_, c) => `${r},${c}`));
let status = 'Final';
const rows = [['', 'min1.2', 'AR', 'Shah', '', '', () => status, ''], ['', 'min1.2', 'Shah', 'AR', '', '', () => status, '']];
const tab = { getMaxRows: () => 60, getMaxColumns: () => 40, getRange: () => ({ getDisplayValues: () => grid.map(r => [...r]) }) };
const standings = { getMaxRows: () => 200, getRange: () => ({ getDisplayValues: () => rows.map(r => r.map(v => typeof v === 'function' ? v() : v)) }) };
const ctx = vm.createContext({ console, PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'x' }) },
  SpreadsheetApp: { openById: () => ({ getSheetByName: n => (n === 'Standings 2.0' ? standings : n === 'min1.2' ? tab : null) }) } });
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../feed/Code.gs'), 'utf8'), ctx);
const out = JSON.parse(JSON.stringify(ctx.finalScoringPeriod_('min1.2')));
assert.equal(out.scoring[0].length, 12, 'the lineup area is not among the scores');
assert.equal(out.scoring[30].length, 40);
assert.equal(out.lineup.length, 12); assert.deepEqual([out.lineup[0][0], out.lineup[11][8]], ['0,17', '11,25']);   // R1:Z12
// Nothing at all before the week is Final.
status = 'Provisional'; assert.deepEqual(JSON.parse(JSON.stringify(ctx.finalScoringPeriod_('min1.2'))), { ok: false });
console.log('PASS: archive of a Final period');

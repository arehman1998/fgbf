// A small stand-in for the league workbook and Google's services, so the real scripts can run in Node. Holds only the tabs
// the owner actions, the lineup lock and the backend copy use. Also used by fgbf-backend's switch rehearsal (test/switch.ts).
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const FEED = path.join(__dirname, '../../feed');
const OWNERS = ['AR', 'Chin', 'Huq', 'Ilya', 'Lij', 'Roho', 'Shah', 'Tan'];
const SLOTS = [[1, 18], [1, 21], [1, 23], [1, 26], [7, 18], [7, 21], [7, 23], [7, 26]];
const col = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

function sheet(name, id, rows = 40, cols = 30) {
  const g = Array.from({ length: rows }, () => Array(cols).fill(''));
  const grow = r => { while (g.length < r) g.push(Array(cols).fill('')); };
  const sh = {
    name, g, getSheetId: () => id, getMaxRows: () => g.length, getMaxColumns: () => cols, hideSheet() {}, setFrozenRows() {},
    getLastRow() { let r = g.length; while (r && g[r - 1].every(v => v === '')) r--; return r; },
    appendRow(v) { const r = sh.getLastRow() + 1; grow(r); v.forEach((x, i) => { g[r - 1][i] = x; }); },
    getRange(r, c, nr = 1, nc = 1) {
      if (typeof r === 'string') {
        const [a, b = a] = r.split(':').map(x => x.match(/([A-Z]+)(\d+)/));
        [r, c, nr, nc] = [+a[2], col(a[1]), +b[2] - +a[2] + 1, col(b[1]) - col(a[1]) + 1];
      }
      grow(r + nr - 1);
      const read = f => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => f(g[r - 1 + i][c - 1 + j])));
      const formula = v => (String(v).startsWith('=') ? v : '');
      return { getValues: () => read(v => v), getDisplayValues: () => read(String), getDisplayValue: () => String(g[r - 1][c - 1]),
        getFormulas: () => read(formula), getFormula: () => formula(g[r - 1][c - 1]), setValue(v) { g[r - 1][c - 1] = v; }, setFormula(v) { g[r - 1][c - 1] = v; },
        setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { g[r - 1 + i][c - 1 + j] = x; })); } };
    },
  };
  return sh;
}

// rosters: {owner: [6 names]}, starters: {owner: [4 names]}, players: [{name, role, am}], order: [owner], periods: [{id, name}],
// windows: () => [{periodId, name, from, to}] as Dates. Extra globals replace the scripts' own (feed, clock, notices).
function league({ rosters, starters, players, order, waivers = [], agents = [], periods, windows, globals = {} }) {
  const book = {}, files = {}, props = { SHEET_ID: 'main' }, posts = [], pushes = [], cache = new Map();
  const add = (name, rows, cols) => (book[name] = sheet(name, Object.keys(book).length + 1, rows, cols));
  const put = (sh, r, c, v) => { sh.getRange(r, c).setValue(v); };
  const R = add('Rosters 2.0', 200, 24), S = add('Standings 2.0', 200), L = add('List2.0', 200), C = add('Lineup Center', 80, 12);
  const T = add('Transactions', 5), P = add('Lineup Submissions', 12);
  [['Trade Proposals', 12], ['Waiver Claims', 11]].forEach(([n, c]) => { add(n, 2, 30); for (let i = 1; i <= c; i++) put(book[n], 1, i, 'h' + i); });
  put(T, 1, 1, 'Date'); put(P, 1, 1, 'Owner');
  ['Player', 'Role', 'Role source', 'Pro/AM'].forEach((h, i) => put(L, 1, 21 + i, h));
  players.forEach((p, i) => [p.name, p.role || '', '', p.am ? 'AM' : 'Pro'].forEach((v, j) => put(L, 2 + i, 21 + j, v)));
  put(S, 1, 1, 'League'); put(S, 1, 21, 'Waiver'); put(R, 18, 14, 'Waiver Order');
  OWNERS.forEach((o, i) => {
    const r = i < 4 ? 1 : 10, c = [2, 6, 10, 14][i % 4];
    put(R, r, c, o); put(R, r, c + 1, 'Avg 2.0');
    rosters[o].forEach((n, k) => put(R, r + 1 + k, c, n));
    put(S, 2 + i, 1, o); put(S, 2 + i, 21, order.indexOf(o) + 1); put(R, 19 + i, 14, order[i]);
    const f = files[o.toLowerCase()] = sheet('Lineup', 1, 12, 4);
    rosters[o].forEach((n, k) => put(f, 7 + k, 4, n)); starters[o].forEach((n, k) => put(f, 7 + k, 2, n));
  });
  waivers.forEach((n, i) => put(R, 2 + i, 21, n)); agents.forEach((n, i) => put(R, 2 + i, 18, n));
  for (const p of periods) {
    const sh = add(p.id, 40, 30);
    players.forEach((x, i) => { put(sh, 2 + i % 22, [2, 5, 8, 11][Math.floor(i / 22)], x.name); });
    OWNERS.forEach((o, i) => put(sh, SLOTS[i][0], SLOTS[i][1], o));
  }
  const first = book[periods[0].id];
  OWNERS.forEach((o, i) => starters[o].forEach((n, k) => put(first, SLOTS[i][0] + 1 + k, SLOTS[i][1], n)));
  // Lineup Center shows Rosters 2.0 through formulas.
  const center = () => { OWNERS.forEach((o, i) => { const r = 4 + Math.floor(i / 2) * 9, c = i % 2 ? 7 : 1; put(C, r, c, o); put(C, r + 2, c + 1, 'Roster');
    names(o).forEach((n, k) => put(C, r + 3 + k, c + 1, n)); }); return C; };
  const names = o => { const i = OWNERS.indexOf(o); return Array.from({ length: 6 }, (_, k) => R.g[(i < 4 ? 1 : 10) + k][[2, 6, 10, 14][i % 4] - 1]); };
  const main = { getId: () => 'main', getSheetByName: n => (n === 'Lineup Center' ? center() : book[n] || null), insertSheet: n => add(n) };

  const byId = id => Object.values(book).find(s => s.getSheetId() === id);
  const value = c => c.userEnteredValue.stringValue;
  const lock = { tryLock: () => true, releaseLock() {} };
  const ctx = vm.createContext({
    console: { log() {}, error() {} }, Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; }, getKeys: () => Object.keys(props) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getUserLock: () => lock, getScriptLock: () => lock },
    SpreadsheetApp: { flush() {}, openById: id => (id === 'main' ? main : { getSheetByName: () => files[id] }) },
    Sheets: { Spreadsheets: { batchUpdate({ requests }) {
      for (const q of requests) {
        if (q.updateCells) byId(q.updateCells.start.sheetId).getRange(q.updateCells.start.rowIndex + 1, q.updateCells.start.columnIndex + 1).setValue(value(q.updateCells.rows[0].values[0]));
        else q.appendCells.rows.forEach(r => byId(q.appendCells.sheetId).appendRow(r.values.map(value)));
      }
    } } },
    Utilities: { formatDate: (d, z, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: z, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).formatToParts(new Date(d)).map(x => [x.type, x.value]));
      return f.startsWith('EEE') ? `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod}` :
        f === 'yyyy-MM-dd h:mm a' ? `${new Intl.DateTimeFormat('sv-SE', { timeZone: z, dateStyle: 'short' }).format(new Date(d))} ${p.hour}:${p.minute} ${p.dayPeriod}` : new Date(d).toISOString(); } },
    ContentService: { createTextOutput: t => ({ setMimeType: () => t }), MimeType: { JSON: 1 } },
  });
  for (const f of ['Lineups', 'Trades', 'Moves', 'Push', 'LineupLock', 'Backend']) vm.runInContext(fs.readFileSync(`${FEED}/${f}.gs`, 'utf8'), ctx, { filename: f + '.gs' });
  Object.assign(ctx, {
    LINEUP_FILES: Object.fromEntries(OWNERS.map(o => [o.toLowerCase(), o.toLowerCase()])),
    statsKey_: s => ctx.key_(s), a1_: (r, c) => String.fromCharCode(64 + c) + r,
    checkOwnerCredential_: () => null, seasonPeriods_: () => periods, cachedBp_: () => [], periodWindows_: windows,
    warmFeed_: () => 'ok', post_: t => { posts.push(t); }, ...globals,
  });
  const starting = pid => Object.fromEntries(OWNERS.map((o, i) => [o, [1, 2, 3, 4].map(k => book[pid].g[SLOTS[i][0] - 1 + k][SLOTS[i][1] - 1])]));
  // The parts of the public feed (Code.gs) the backend copies before the switch.
  const raw = pid => ({
    backendMode: ctx.backendMode_(), builtAt: new Date().toISOString(), teamRev: 0,
    lineupSheet: [['FGBF 2027'], [`Lineup  •  ${pid}`], ...center().g.slice(2, 60)], scoring: book[pid].g,
    standingsHead: S.g[0], standings: S.g.slice(1), waivers: R.g.slice(1).map(r => r[20]).filter(Boolean),
    roleRows: L.g.slice(1).map(r => r.slice(20, 26)), transactions: T.g.slice(1).filter(r => r[0]),
  });
  return { ctx, book, files, props, posts, pushes, raw, starting, roster: names, put,
    order: () => Array.from(ctx.waiverOrder_(main), t => ctx.OWNER_NAMES[t]),
    post: body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } })) };
}
module.exports = { league, OWNERS };

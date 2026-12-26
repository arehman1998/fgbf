// The switch to the new backend (feed/Backend.gs): the modes, and the copy from the backend's feed into the workbook.
const assert = require('node:assert/strict'), { league, OWNERS } = require('./lib/workbook.cjs');
const rosters = Object.fromEntries(OWNERS.map(o => [o, [1, 2, 3, 4, 5].map(k => o + k).concat(o + 'Am')]));
const free = ['Free1', 'Free2', 'FreeAm'], isAm = n => n.endsWith('Am');
const players = [...Object.values(rosters).flat(), ...free].map(name => ({ name, role: 'SMG', am: isAm(name) }));
const starters = Object.fromEntries(OWNERS.map(o => [o, rosters[o].slice(0, 4)]));
const day = 864e5, now = Date.now();
let locked = false, feed, asked;
const build = () => league({ rosters, starters, players, order: [...OWNERS], agents: free, periods: [{ id: 'min1.2', name: 'Minor 1' }, { id: '1.1', name: '1.1' }],
  windows: () => [{ periodId: '1.1', name: '1.1', from: new Date(now + (locked ? -36e5 : 3 * day)), to: new Date(now + 5 * day) }],
  globals: { UrlFetchApp: { fetch: url => { asked = url; return { getResponseCode: () => 200, getContentText: () => JSON.stringify(feed) }; } }, movesPhase_: () => ({ kind: 'running', periodId: 'min1.2' }),
    LOCK_COPY_SINCE: new Date(0) } });
const same = () => ({ backend: true, builtAt: new Date().toISOString(), movesOpen: true, lineupsLocked: false, period: { id: '1.1' }, waivers: [], transactions: [],
  teams: OWNERS.map((o, i) => ({ id: o.toLowerCase(), waiver: i + 1 })), amPlayers: players.filter(p => p.am).map(p => p.name),
  lineups: OWNERS.map(o => ({ teamId: o.toLowerCase(), starters: rosters[o].slice(0, 4).map(player => ({ player })), bench: rosters[o].slice(4).map(player => ({ player })) })) });
const swap = (f, o, drop, add) => { for (const p of ['starters', 'bench'].flatMap(k => f.lineups.find(l => l.teamId === o)[k])) if (p.player === drop) p.player = add; };

// Off: nothing here runs.
let w = build();
assert.equal(w.ctx.backendMode_(), ''); assert.equal(w.ctx.backendBlocks_('save'), null);
assert.throws(() => w.ctx.backendGoLive(), /backendClose first/); assert.throws(() => w.ctx.backendRollback(), /not live/);

// Closing refuses while something would be lost, then stops every owner write but not reading.
w.book['Waiver Claims'].appendRow(['C-1', '', 'AR', 'min1.2', '1', 'Free1', 'AR5', 'Pending']);
assert.throws(() => w.ctx.backendClose(), /1 Waiver Claims rows are Pending/); assert.equal(w.ctx.backendMode_(), '');
w.book['Waiver Claims'].g[1][7] = 'Won';
w.ctx.backendClose();
for (const action of ['save', 'moves_claim', 'moves_add', 'moves_cancel', 'trade_propose', 'trade_accept', 'trade_veto', 'team_save', 'chat_send', 'push_register'])
  assert.match(w.post({ action, team: 'ar' }).error, /Nothing was saved/, action);
for (const action of ['load', 'moves_load', 'trade_load', 'chat_load', 'owner_session_resume']) assert.equal(w.ctx.backendBlocks_(action), null, action);

// A backend that differs without a move to explain it is not followed.
feed = same(); swap(feed, 'ar', 'AR5', 'Free1');
assert.throws(() => w.ctx.backendGoLive(), /without a move that explains it/); assert.equal(w.ctx.backendMode_(), 'closed');
// F-03: not before the backend itself says it is open, read past its 30-second copy.
for (const open of [false, undefined, 'true']) { feed = { ...same(), movesOpen: open }; assert.throws(() => w.ctx.backendGoLive(), /does not say it is open/); assert.equal(w.ctx.backendMode_(), 'closed'); }
assert.match(asked, /\?fresh=1$/);
feed = same(); w.ctx.backendGoLive(); assert.equal(w.ctx.backendMode_(), 'live');
assert.match(w.post({ action: 'save', team: 'ar' }).error, /Reload the page/);
console.log('PASS: closing and going live');

// F-09: one real move does not excuse the other differences.
const pickup = { date: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(now - 36e5).replace(/^(\w+),/, '$1').replace(/\s/g, ' ') + ' ET', teamId: 'huq', type: 'Free agent', added: 'Free2', dropped: 'Huq5' };
const moved = () => { const f = same(); swap(f, 'huq', 'Huq5', 'Free2'); f.transactions = [pickup]; f.waivers = ['Huq5']; return f; };
const w9 = build(); w9.ctx.backendClose();
for (const [breakIt, why] of [[f => swap(f, 'ar', 'AR5', 'Free1'), /AR has Free1; AR lacks AR5/], [f => { f.teams[0].waiver = 2; f.teams[1].waiver = 1; }, /the waiver order is/],
  [f => { f.waivers.push('Free1'); }, /Free1 is on waivers/], [f => { f.waivers = []; }, /Huq5 is not on waivers/], [f => { f.transactions[0] = { ...pickup, dropped: 'Tan1' }; }, /Huq dropped Tan1/],
  [f => swap(f, 'huq', 'Free2', 'Huq5'), /Huq has Huq5; Huq lacks Free2/]]) {
  feed = moved(); breakIt(feed); assert.throws(() => w9.ctx.backendGoLive(), why); assert.equal(w9.ctx.backendMode_(), 'closed');
  feed.movesOpen = false; assert.throws(() => w9.ctx.backendRollback(), why); assert.equal(w9.ctx.backendMode_(), 'closed');
}
// Claim runs explain the waiver order: two winners in one run, the first of them last.
feed = moved(); swap(feed, 'ar', 'AR5', 'Free1'); swap(feed, 'chin', 'ChinAm', 'FreeAm'); feed.amPlayers = feed.amPlayers.filter(n => n !== 'ChinAm');
feed.transactions = [{ date: 'Tue Jan 12, 12:03 AM ET', teamId: 'chin', type: 'Waiver', added: 'FreeAm', dropped: 'ChinAm' }, { date: 'Tue Jan 12, 12:03 AM ET', teamId: 'ar', type: 'Waiver', added: 'Free1', dropped: 'AR5' }, pickup];
feed.waivers = ['Huq5', 'AR5', 'ChinAm'];
const ranked = l => feed.teams.forEach(t => { t.waiver = l.indexOf(t.id) + 1; }), rest = OWNERS.map(o => o.toLowerCase()).filter(t => t !== 'ar' && t !== 'chin');
ranked([...rest, 'ar', 'chin']); assert.throws(() => w9.ctx.backendGoLive(), /the waiver order is/);
ranked([...rest, 'chin', 'ar']); w9.ctx.backendGoLive(); assert.equal(w9.ctx.backendMode_(), 'live');
// The workbook clears its waivers list only in free agency: a player whose 24 hours are over may still be on it, a fresh one may not go missing.
const ago = h => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York', dateStyle: 'short' }).format(now - h * 36e5) + ' ' +
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(now - h * 36e5).replace(/\s/g, ' ');
for (const [hours, ok] of [[23, false], [25, true], [24 * 20, true]]) {
  const x = build(); x.ctx.writeList_(x.ctx.backendWorkbook_(), 21, ['Free1']); x.book.Transactions.appendRow([ago(hours), 'AR', 'Free agent', 'AR5', 'Free1', '']);
  x.ctx.backendClose(); feed = same();
  if (ok) x.ctx.backendGoLive(); else assert.throws(() => x.ctx.backendGoLive(), /Free1 is not on waivers/);
  assert.equal(x.ctx.backendMode_(), ok ? 'live' : 'closed');
}
console.log('PASS: every difference needs its own move');

// F-10: an outage the backend can't report itself. One post after 30 minutes, one when it is back, and nothing for a short one.
const w10 = build(), said = () => w10.posts.filter(t => /new system/.test(t)).length;
const up = () => ({ checkedAt: new Date().toISOString() }), stopped = () => ({ checkedAt: new Date(Date.now() - 36e5).toISOString() });
for (const [state, times, posts] of [[up(), 2, 0], [stopped(), 5, 0], [up(), 1, 0], [stopped(), 9, 1], [up(), 3, 2], [{}, 6, 3], [{ checkedAt: null }, 3, 3], [up(), 1, 4]]) {
  feed = state; for (let i = 0; i < times; i++) w10.ctx.backendWatch_();
  assert.equal(said(), posts, JSON.stringify([state, times]));
}
assert.match(asked, /\/health$/); assert.equal(w10.ctx.backendMode_(), '');
console.log('PASS: an outage is noticed from outside');
feed = same();

// Moves come across: a pickup, an AM for an AM, a trade, the waiver order and lists, saved picks and the private files.
w.book['Lineup Submissions'].appendRow(['AR', 'AR1', 'AR2', 'AR3', 'ARAm', 'then']);
swap(feed, 'ar', 'AR5', 'Free1'); swap(feed, 'ar', 'ARAm', 'FreeAm'); feed.amPlayers = feed.amPlayers.filter(n => n !== 'ARAm' && n !== 'FreeAm').concat('FreeAm');
swap(feed, 'tan', 'Tan1', 'Lij2'); swap(feed, 'lij', 'Lij2', 'Tan1');
feed.teams.forEach(t => { t.waiver = t.id === 'ar' ? 8 : t.waiver - 1; }); feed.waivers = ['AR5', 'ARAm'];
feed.transactions = [['Tue Jan 12, 9:05 AM ET', 'tan', 'Trade', 'Lij2', 'Tan1'], ['Tue Jan 12, 9:05 AM ET', 'lij', 'Trade', 'Tan1', 'Lij2'],
  ['Tue Jan 12, 12:03 AM ET', 'ar', 'Waiver', 'FreeAm', 'ARAm'], ['Tue Jan 12, 12:03 AM ET', 'ar', 'Waiver', 'Free1', 'AR5'], ['Tue Dec 15, 12:03 AM ET', 'chin', 'Waiver', 'Chin1', 'Free2']]
  .map(([date, teamId, type, added, dropped]) => ({ date, teamId, type, added, dropped }));
w.book.Transactions.appendRow(['2026-12-15 12:03 AM', 'Chin', 'Waiver', 'Chin1', 'Free2', 'already here']);
w.ctx.backendTick_();
assert.equal(JSON.parse(w.props.BACKEND_COPY).problem, null);
assert.deepEqual(w.roster('AR'), ['AR1', 'AR2', 'AR3', 'AR4', 'Free1', 'FreeAm']);   // each in the spot of the one who left
assert.equal(w.roster('Tan')[0], 'Lij2'); assert.equal(w.roster('Lij')[1], 'Tan1');
assert.deepEqual(w.order(), ['Chin', 'Huq', 'Ilya', 'Lij', 'Roho', 'Shah', 'Tan', 'AR']);
assert.deepEqual(w.book.Transactions.g.slice(1).filter(r => r[0]).map(r => r[3]), ['Chin1', 'Free1', 'FreeAm', 'Tan1', 'Lij2']);
assert.equal(w.book['Lineup Submissions'].g[1][4], 'FreeAm');
assert.equal(w.files.ar.g[11][3], 'FreeAm'); assert.equal(w.files.tan.g[6][1], 'Lij2');
assert.deepEqual(w.raw('1.1').waivers, ['AR5', 'ARAm']);
assert.ok(w.book['Rosters 2.0'].g.some(r => r[17] === 'AR5') && !w.book['Rosters 2.0'].g.some(r => r[17] === 'Tan1'));
assert.ok(w.props['claimsRun:min1.2']);
const before = JSON.stringify(Object.values(w.book).map(s => s.g)); w.ctx.backendTick_();
assert.equal(JSON.stringify(Object.values(w.book).map(s => s.g)), before, 'a second run changed something');
console.log('PASS: moves are copied once');

// F-15: an old answer from the backend is not a backup. It is asked past its kept copy, and must say when it was made.
const done = JSON.parse(w.props.BACKEND_COPY).ok;
assert.match(asked, /\?fresh=1$/);
for (const builtAt of [new Date(Date.now() - 20 * 60000).toISOString(), undefined, 'soon']) {
  feed = { ...feed, builtAt }; w.ctx.backendTick_();
  const copy = JSON.parse(w.props.BACKEND_COPY); assert.match(copy.problem, /old copy/); assert.equal(copy.ok, done);
}
assert.throws(() => w.ctx.backendRollback(), /old copy/); assert.equal(w.ctx.backendMode_(), 'live');
feed = { ...feed, builtAt: new Date().toISOString() }; w.ctx.backendTick_(); assert.equal(JSON.parse(w.props.BACKEND_COPY).problem, null);
console.log('PASS: an old copy is not a backup');

// A feed that doesn't add up changes nothing, and is reported once after half an hour.
const good = feed;
for (const [breakIt, why] of [[f => f.lineups[0].bench.pop(), /6 players/], [f => { f.amPlayers = []; }, /one AM/], [f => swap(f, 'chin', 'Chin1', 'Huq1'), /two teams|6 players/],
  [f => { f.teams[0].waiver = null; }, /waiver order/], [f => { delete f.backend; }, /incomplete/]]) {
  feed = structuredClone(good); breakIt(feed); w.ctx.backendTick_();
  assert.match(JSON.parse(w.props.BACKEND_COPY).problem, why);
}
for (let i = 0; i < 4; i++) w.ctx.backendTick_();
assert.equal(JSON.stringify(Object.values(w.book).map(s => s.g)), before);
assert.equal(w.posts.filter(t => /30 minutes/.test(t)).length, 1);
console.log('PASS: a bad feed changes nothing');

// At the lock the workbook waits for the backend's starters and copies exactly those.
feed = good; locked = true;
assert.equal(w.ctx.lineupLock_(false).length, 0); assert.ok(!w.props['lineupsDone:1.1']);
feed.lineupsLocked = true; feed.lineups.find(l => l.teamId === 'ar').starters[0].player = 'Mystery';
assert.equal(w.ctx.lineupLock_(false)[0].ok, false); assert.equal(w.starting('1.1').AR.join(''), '', 'copied a player who is not on the roster');
feed.lineups.find(l => l.teamId === 'ar').starters = ['Free1', 'AR2', 'AR3', 'FreeAm'].map(player => ({ player }));
feed.lineups.find(l => l.teamId === 'ar').bench = ['AR1', 'AR4'].map(player => ({ player }));
assert.equal(w.ctx.lineupLock_(false)[0].ok, true);
assert.deepEqual(w.starting('1.1').AR, ['Free1', 'AR2', 'AR3', 'FreeAm']); assert.ok(w.props['lineupsDone:1.1']);
console.log('PASS: locked starters');

// Alerts the backend sends are not sent from here.
Object.assign(w.ctx, { pushSettings_: () => ({ mode: 'live' }) });
w.ctx.Utilities.computeDigest = (a, s) => s; w.ctx.Utilities.DigestAlgorithm = {}; w.ctx.Utilities.base64EncodeWebSafe = s => s; w.ctx.Utilities.getUuid = () => 'u';
assert.equal(w.ctx.pushQueue_('final', 'x', null), false); assert.equal(w.ctx.pushQueue_('gameDay', 'x', null), false); assert.equal(w.ctx.pushQueue_('roster', 'x', ['ar']), false);

// Back: not before the backend is closed, then a last copy, then the workbook runs the league again.
assert.throws(() => w.ctx.backendRollback(), /Close the backend first/); assert.equal(w.ctx.backendMode_(), 'live');
feed.movesOpen = false; swap(feed, 'huq', 'Huq5', 'Free2'); feed.transactions.unshift({ date: 'Tue Jan 12, 9:30 AM ET', teamId: 'huq', type: 'Free agent', added: 'Free2', dropped: 'Huq5' });
w.ctx.backendRollback();
assert.equal(w.ctx.backendMode_(), ''); assert.equal(w.roster('Huq')[4], 'Free2');
assert.equal(w.ctx.backendBlocks_('save'), null); assert.equal(w.ctx.pushQueue_('final', 'x', null), true);
console.log('PASS: switching back');

// F-04: the backend was opened, but the workbook never went live. Both ways out, and neither may leave two leagues open.
const fa = { date: 'Tue Jan 12, 9:30 AM ET', teamId: 'huq', type: 'Free agent', added: 'Free2', dropped: 'Huq5' };
locked = false; w = build(); w.ctx.backendClose(); feed = same();
assert.throws(() => w.ctx.backendReopen(), /backend is open/); assert.throws(() => w.ctx.backendRollback(), /Close the backend first/);
feed.movesOpen = false; swap(feed, 'huq', 'Huq5', 'Free2'); feed.transactions = [fa]; feed.waivers = ['Huq5'];
assert.throws(() => w.ctx.backendReopen(), /1 moves this workbook lacks/); assert.equal(w.ctx.backendMode_(), 'closed');
w.ctx.backendRollback();
assert.equal(w.ctx.backendMode_(), ''); assert.equal(w.roster('Huq')[4], 'Free2'); assert.equal(w.book.Transactions.g.filter(r => r[3] === 'Free2').length, 1);
// Never opened, and the backend's copy is older: its rosters must not overwrite the workbook's.
w = build(); w.ctx.backendClose(); feed = { ...same(), movesOpen: false }; swap(feed, 'huq', 'Huq5', 'Free2');
assert.throws(() => w.ctx.backendRollback(), /run backendReopen/); assert.equal(w.roster('Huq')[4], 'Huq5');
w.ctx.backendReopen(); assert.equal(w.ctx.backendMode_(), ''); assert.equal(w.roster('Huq')[4], 'Huq5');
// F-13: a backend that can't be compared may hold moves nobody can see, so the workbook stays closed.
for (const [breakIt, why] of [[f => { delete f.transactions; }, /incomplete/], [f => f.lineups[0].bench.pop(), /6 players/], [f => { f.teams[0].waiver = null; }, /waiver order/]]) {
  w = build(); w.ctx.backendClose(); feed = { ...same(), movesOpen: false }; breakIt(feed);
  assert.throws(() => w.ctx.backendReopen(), why); assert.equal(w.ctx.backendMode_(), 'closed');
}
console.log('PASS: the way back from half a switch');

// F-17: a player listed twice on the workbook's rosters stops every comparison, so nothing reopens, goes live or is copied.
const spot = (x, o, i) => x.ctx.readRosters_(x.ctx.backendWorkbook_(), 'Rosters 2.0')[o][i];
const type = (x, at, name) => { x.book['Rosters 2.0'].g[at.row - 1][at.col - 1] = name; };
const twice = /is listed twice on the workbook's rosters/;
for (const other of ['Chin1', 'AR1']) {   // another team's player, or one already on this team
  w = build(); w.ctx.backendClose(); const at = spot(w, 'ar', 4); type(w, at, other);
  feed = { ...same(), movesOpen: false };
  assert.throws(() => w.ctx.backendReopen(), twice); assert.throws(() => w.ctx.backendRollback(), twice); assert.equal(w.ctx.backendMode_(), 'closed');
  feed = same(); assert.throws(() => w.ctx.backendGoLive(), twice); assert.equal(w.ctx.backendMode_(), 'closed');
  type(w, at, 'AR5'); w.ctx.backendGoLive(); assert.equal(w.ctx.backendMode_(), 'live');
  type(w, at, other); const kept = JSON.stringify(Object.values(w.book).map(s => s.g));
  w.ctx.backendTick_(); assert.match(JSON.parse(w.props.BACKEND_COPY).problem, twice);
  assert.equal(JSON.stringify(Object.values(w.book).map(s => s.g)), kept, 'a workbook with a doubled player was written to');
  feed = { ...same(), movesOpen: false }; assert.throws(() => w.ctx.backendRollback(), twice); assert.equal(w.ctx.backendMode_(), 'live');
}
// A change made in the workbook alone is still the workbook's to make.
w = build(); w.ctx.backendClose(); type(w, spot(w, 'ar', 4), 'Free1'); feed = { ...same(), movesOpen: false };
w.ctx.backendReopen(); assert.equal(w.ctx.backendMode_(), ''); assert.equal(w.roster('AR')[4], 'Free1');
console.log('PASS: a doubled player on the workbook stops the switch');

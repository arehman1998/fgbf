// Opens the real site in a browser with a saved copy of the public feed (tests/fixtures/feed.json) and a stand-in
// owner service that records what the page sends. Claims, offers and votes here are invented. No live traffic.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.join(__dirname, '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const NOW = new Date('2027-01-01T11:26:00-05:00');
const TOKEN = 'a'.repeat(96);
const FEED = fs.readFileSync(path.join(root, 'tests/fixtures/feed.json'), 'utf8');

async function serve() {
  const srv = http.createServer((q, r) => {
    let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/') f = '/index.html';
    try { const b = fs.readFileSync(path.join(root, path.normalize(f))); r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  await new Promise(ok => srv.listen(0, ok));
  return { url: `http://localhost:${srv.address().port}/`, close: () => srv.close() };
}

function mockViews() {
  const raw = JSON.parse(FEED).raw, roster = {};
  let pair = null;
  for (const r of raw.lineupSheet.slice(8)) {
    if (r.length > 6 && r[0] && !r[0].startsWith('Fantasy')) { pair = [r[0].toLowerCase(), r[6].toLowerCase()]; roster[pair[0]] = []; roster[pair[1]] = []; continue; }
    if (pair && r.length > 7 && r[1] && r[1] !== 'Roster') { roster[pair[0]].push(r[1]); roster[pair[1]].push(r[7]); }
  }
  const taken = new Set(Object.values(roster).flat().map(n => n.toLowerCase()).concat('scrap', 'decieves', 'teej'));
  const pro = Object.fromEntries(raw.proRows), role = Object.fromEntries(raw.roleRows.map(r => [r[0], r[1]]));
  const free = raw.avgVals.slice(2).filter(r => r[1] && !taken.has(r[1].toLowerCase()) && isFinite(parseFloat(r[2])))
    .sort((a, b) => parseFloat(b[2]) - parseFloat(a[2])).slice(0, 14);
  const mine = roster.ar;
  return {
    roster,
    // Invented messages.
    chat_load: { ok: true, view: { rev: '4', me: 'ar', rooms: { league: [['chin', '09:02', 'Happy new year. Minor 1 next week.'], ['lij', '09:05', 'Who is getting dropped first?'],
      ['ar', '09:20', 'Claims close tonight at midnight ET, get them in.'], ['huq', '10:41', 'Sample message for the mockup.']].map(([from, at, text], i) => ({ id: i + 1, from, at: `2027-01-01T${at}:00-05:00`, text })),
      ...Object.fromEntries(['chin', 'huq', 'ilya', 'lij', 'roho', 'shah', 'tan'].map(id => [id, id === 'lij' ? [{ id: 5, from: 'lij', at: '2027-01-01T11:00:00-05:00', text: 'Sample direct message.' }] : []])) } } },
    load: { ok: true, lineup: { defaults: mine.slice(0, 4), changes: ['', '', '', ''], eligible: mine, savedNote: '' }, lock: { locked: false, locksAt: '2027-01-08T10:00:00-05:00' } },
    moves_load: { ok: true, view: {
      phase: { kind: 'claims', reason: null, periodId: 'min1.2', name: 'Minor 1', claimsFrom: '2027-01-01T00:00:00-05:00', claimsTo: '2027-01-02T00:00:00-05:00', lockAt: '2027-01-08T10:00:00-05:00' },
      roster: mine, newAm: [], waiverSpot: 5, waiverOrder: ['Shah', 'Huq', 'Tan', 'Lij', 'AR', 'Ilya', 'Roho', 'Chin'],
      claims: [{ id: 'W-901', rank: 1, add: free[0][1], drop: mine[5], status: 'Pending', note: null, editable: true }, { id: 'W-902', rank: 2, add: free[2][1], drop: mine[4], status: 'Pending', note: null, editable: true }],
      available: free.map(r => ({ name: r[1], pro: pro[r[1]] || '', role: role[r[1]] || '', avg: parseFloat(r[2]), onWaivers: true, individualClaim: false, individualLocked: false, deadline: null })) } },
    trade_load: { ok: true, view: {
      window: { open: true, canAccept: true, reason: null, lockAt: '2027-01-08T10:00:00-05:00', cutoff: '2027-01-07T10:00:00-05:00' }, eliminated: [], roster: mine, rosters: roster,
      offers: [{ id: 'T-901', from: 'lij', to: 'ar', give: [roster.lij[0]], get: [mine[1]], status: 'Proposed', proposed: '2027-01-01T09:12:00-05:00', ends: null, vetoes: 0, note: '' }],
      reviews: [{ id: 'T-902', from: 'chin', to: 'tan', give: [roster.chin[0]], get: [roster.tan[0]], status: 'Under review', proposed: '2026-12-31T20:05:00-05:00', ends: '2027-01-02T08:30:00-05:00', vetoes: 1, note: '', mine: false, voted: false }] } }
  };
}

// Returns the stand-in owner service for one page. `sent` collects every request body the page posts.
async function fakeLeague(context, { online = false } = {}) {
  const views = mockViews(), sent = [];
  await context.route(/^https?:\/\/(?!localhost)/, r => {
    const q = r.request();
    if (!/script\.google(usercontent)?\.com/.test(q.url())) return online && !/onesignal/.test(q.url()) && q.method() === 'GET' ? r.continue() : r.abort();
    if (q.method() !== 'POST') return r.fulfill({ contentType: 'application/json', body: FEED });
    const a = JSON.parse(q.postData() || '{}'); sent.push(a);
    let out = { ok: false, error: 'Not in the test stand-in.' };
    if (/^owner_session_(login|resume)$/.test(a.action)) out = { ok: true, verified: true, session: TOKEN, until: NOW.getTime() + 9e8 };
    else if (a.action === 'owner_session_logout') out = { ok: true, verified: true };
    else if (views[a.action]) out = views[a.action];
    else if (a.action === 'chat_send') out = views.chat_load;
    else if (a.action === 'save') out = { ok: true, saved: true, lineup: { ...views.load.lineup, changes: a.starters }, lock: views.load.lock };
    else if (a.action === 'trade_veto') out = { ok: true, vote: { id: a.id, vetoes: 2, status: 'Under review' }, msg: 'Veto saved.' };
    else if (/^(moves|trade)_/.test(a.action)) out = { ok: true, msg: 'Done.', view: views[a.action.startsWith('moves') ? 'moves_load' : 'trade_load'].view };
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(out) });
  });
  return { sent, roster: views.roster };
}

// Skips the PIN screen: the same saved session the site keeps for "Remember this device".
const signedIn = context => context.addInitScript(([token, until]) => {
  try {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('fgbf-myteam', 'ar');
    localStorage.setItem('fgbf-owner-session-v1', JSON.stringify({ team: 'ar', token, until }));
  } catch (e) {}
}, [TOKEN, NOW.getTime() + 9e8]);

module.exports = { serve, fakeLeague, signedIn, NOW };

// The ?backend=1 preview: Google sign-in replaces the PIN, and owner actions go through the backend (faked here).
// Without ?backend=1 nothing changes. Run: node tests/backend-preview.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const fake = `window.__saved = null; window.__calls = []; window.supabase = { createClient: () => {
  const names = ['Simp','Abuzah','Hydra','Scrap','Kremp','Lunarz','Shotzzy','Dashy','Free Pro'];
  const own = i => i < 6 ? 'T' : 'T2';
  const rows = { league: [{ id: 'OTHER', name: 'FGBF' }, { id: 'L', name: 'Renamed' }],
    league_team: [{ id: 'T', league_id: 'L', owner_name: 'AR', owner_user_id: 'U', waiver_spot: 2, eliminated: false },
      { id: 'T2', league_id: 'L', owner_name: 'Ilya', owner_user_id: 'V', waiver_spot: 1, eliminated: false }],
    league_period: [{ code: 'min1.1' }, { code: 'min1.2' }],
    league_player: names.map((name, i) => ({ player_id: i + 1, name, role: 'SMG', am: false, waivers_until: null })),
    roster_player: names.slice(0, 8).map((name, i) => ({ team_id: own(i), player_id: i + 1, name })),
    lineup_slot: [1,2,3,4].map(player_id => ({ period_code: 'min1.1', team_id: 'T', player_id, starter: true })),
    waiver_claim: [], trade: [] };
  const chat = [{ id: 1, from_team: 'T2', to_team: null, body: 'gl this week', sent_at: '2026-12-24T20:00:00Z' }];
  const q = data => { const filters = []; const chain = { select: () => chain, order: () => chain,
    eq: (k, v) => { filters.push([k, v]); return chain; },
    then: (a, b) => Promise.resolve({ data: Array.isArray(data) ? data.filter(r => filters.every(([k, v]) => !(k in r) || r[k] === v)) : data }).then(a, b) }; return chain; };
  const rpcs = {
    lineup_period: () => [window.__open || { code: 'min1.2', name: 'Minor 1', locks_at: '2027-01-08T17:00:00Z', locked: false }],
    set_lineup: a => { window.__saved = a; rows.lineup_slot = a.starters.map(player_id => ({ period_code: 'min1.2', team_id: 'T', player_id, starter: true })); return null; },
    moves_phase: () => [{ kind: window.__phase || 'claims', period_code: 'min1.1', period_name: 'Kickoff', claims_to: '2027-01-05T05:00:00Z', locks_at: '2027-01-08T17:00:00Z' }],
    new_ams: () => window.__newAms || [],
    // Like the database: one answer per request id, kept. __lose drops the next answers on the way back.
    make_move: a => {
      const kept = window.__receipts = window.__receipts || {};
      if (!kept[a.request_id]) { window.__done = (window.__done || 0) + 1; kept[a.request_id] = moves[a.action]({ team: a.team, ...a.args }); }
      if (window.__lose > 0) { window.__lose--; return { lost: true }; }
      return kept[a.request_id];
    },
    move_receipt: a => (window.__receipts || {})[a.request_id] || null,
    trade_window: () => [{ is_open: true, cutoff: '2027-01-07T17:00:00Z' }],
    my_vetoes: () => [],
    chat_recent: () => chat.slice(),
    send_chat: a => { chat.push({ id: chat.length + 1, from_team: 'T', to_team: a.to_team, body: a.body, sent_at: '2026-12-24T21:00:00Z' }); return null; },
    set_team_look: () => null,
    league_looks: () => ({ rev: 5, looks: { ar: { name: 'New Name', logo: '' } } }),
  };
  const moves = {
    claim: a => { rows.waiver_claim.push({ id: 7, league_id: 'L', team_id: 'T', period_code: 'min1.1', rank: 1, add_id: a.add, drop_id: a.drop, status: 'Pending' }); return 'Claim 1 saved.'; },
    add: a => { rows.roster_player.forEach(r => { if (r.player_id === a.drop) { r.player_id = a.add; r.name = names[a.add - 1]; } }); return 'Added.'; },
    claims: a => { rows.waiver_claim.forEach(c => { if (!a.claims.includes(c.id)) c.status = 'Cancelled'; }); return 'Your claims are saved.'; },
    offer: a => { rows.trade.push({ id: 3, league_id: 'L', from_team: a.team, to_team: a.to, gives: a.gives, gets: a.gets, status: 'Proposed', proposed_at: '2026-12-24T20:00:00Z', vetoes: 0 }); return 'Offer sent to Ilya.'; },
  };
  return { from: t => q(rows[t]),
    rpc: (fn, args) => { window.__calls.push([fn, args]); const r = rpcs[fn](args);
      return r && r.lost ? Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } }) : q(r); },
    auth: { getSession: async () => ({ data: { session: { user: { id: 'U', email: 'a@b.c' } } } }), signOut: async () => ({}) } };
} };`;
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.end(b); });
}).listen(0, async () => {
  const base = `http://localhost:${srv.address().port}/`, browser = await chromium.launch();
  try {
    const open = async query => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' }), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const snapshot = fs.readFileSync(path.join(root, 'data/sample.json'), 'utf8');
      await page.route('**/*', route => {
        const url = route.request().url();
        if (url.includes('/functions/v1/feed') || url.includes('script.google.com/macros')) return route.fulfill({ contentType: 'application/json', body: snapshot });
        if (url.includes('js/vendor/supabase')) return route.fulfill({ contentType: 'text/javascript', body: fake });
        return url.startsWith(base) ? route.continue() : route.abort();
      });
      // The fake database knows FGBF as 'L'; the league with the same name must never be picked.
      if (query === '?backend=1') await page.route('**/js/config.js*', async route => route.fulfill({ contentType: 'text/javascript',
        body: fs.readFileSync(path.join(root, 'js/config.js'), 'utf8').replace('d8140f55-9051-4197-85b6-db48f176c72d', 'L') }));
      await page.goto(base + query + '#lineup');
      return { page, errors };
    };
    const preview = await open('?backend=1');
    await preview.page.waitForSelector('#lusave');
    await preview.page.click('[data-lupick="s:0"]');
    await preview.page.click('[data-lupick="b:Kremp"]');
    await preview.page.click('#lusave button[type=submit]');
    await preview.page.waitForFunction(() => window.__saved);
    assert.deepEqual(await preview.page.evaluate(() => window.__saved), { team: 'T', period: 'min1.2', starters: [5, 2, 3, 4] });
    await preview.page.waitForSelector('text=Lineup saved.');
    const page = preview.page, go = hash => page.evaluate(h => { location.hash = h; }, hash);
    const called = fn => page.evaluate(f => window.__calls.filter(c => c[0] === f).map(c => c[1]), fn);
    const did = async action => (await called('make_move')).filter(c => c.action === action).map(c => c.args);
    const post = body => page.evaluate(b => fetch(window.FGBF_CONFIG.lineupUrl, { method: 'POST', body: JSON.stringify({ team: 'ar', ...b }) }).then(r => r.json()), body);
    // Another period opened while the page showed Minor 1: nothing is saved to it, and the page shows the new one.
    await page.evaluate(() => { window.__saved = null; window.__open = { code: '1.1', name: '1.1', locks_at: '2027-01-15T17:00:00Z', locked: false }; });
    await page.click('[data-lupick="s:0"]');
    await page.click('[data-lupick="b:Lunarz"]');
    await page.click('#lusave button[type=submit]');
    await page.waitForSelector('text=Lineups are now open for 1.1, so nothing was saved.');
    assert.equal(await page.evaluate(() => window.__saved), null);
    assert.match((await post({ action: 'save', starters: ['Simp', 'Abuzah', 'Hydra', 'Scrap'] })).error, /nothing was saved/);  // no period named
    assert.equal(await page.evaluate(() => window.__saved), null);
    await page.evaluate(() => { window.__open = null; });
    // A pickup whose answers are all lost is found by its receipt, and was done once.
    const id = '00000000-0000-4000-8000-000000000001', add = { action: 'moves_add', add: 'Free Pro', drop: 'Lunarz', requestId: id };
    assert.deepEqual(await post({ action: 'moves_receipt', requestId: id }), { pending: true });
    await page.evaluate(() => { window.__lose = 2; });
    assert.equal((await post(add)).uncertain, true);
    assert.deepEqual(await post({ action: 'moves_receipt', requestId: id }), { ok: true, msg: 'Added.' });
    assert.equal((await post(add)).msg, 'Added.');
    assert.equal(await page.evaluate(() => window.__done), 1);
    await post({ action: 'moves_add', add: 'Lunarz', drop: 'Free Pro' });  // put back
    // Waiver claim, then cancel it.
    await go('moves');
    await page.selectOption('#mvnew select[name=add]', 'Free Pro');
    await page.selectOption('#mvnew select[name=drop]', 'Simp');
    await page.click('#mvnew button[type=submit]');
    await page.waitForSelector('text=Claim 1 saved.');
    assert.deepEqual(await did('claim'), [{ add: 9, drop: 1 }]);
    await page.click('[data-mvact="moves_cancel"]');
    await page.waitForSelector('text=Claim cancelled.');
    assert.deepEqual(await did('claims'), [{ claims: [] }]);
    // A new AM can be claimed during free agency; everyone else is added at once.
    await page.evaluate(() => { window.__phase = 'fa'; window.__newAms = [{ playerId: 9, name: 'Free Pro', phase: 'claim', deadline: new Date(Date.now() + 864e5).toISOString(), reason: null }]; });
    await go('home'); await page.click('[data-refresh-owner]').catch(() => {}); await go('moves');
    await page.evaluate(() => fetch(window.FGBF_CONFIG.lineupUrl, { method: 'POST', body: JSON.stringify({ action: 'moves_load', team: 'ar' }) }).then(r => r.json()).then(r => { window.__view = r.view; }));
    const am = await page.evaluate(() => window.__view.available.find(x => x.name === 'Free Pro'));
    assert.equal(am.individualClaim, true); assert.equal(am.onWaivers, true);
    assert.equal(await page.evaluate(() => window.__view.newAm.length), 1);
    // Trade offer.
    await go('trades');
    await page.selectOption('#trnew select[name=to]', 'ilya');
    await page.check('#trnew [data-trside="give"][value="Simp"]');
    await page.check('#trnew [data-trside="get"][value="Shotzzy"]');
    await page.evaluate(() => { window.__lose = 1; });
    await page.click('#trnew button[type=submit]');
    await page.waitForSelector('text=Offer sent to Ilya.');
    // Its first answer was lost: the same request was asked again, and there is one offer.
    assert.deepEqual(await did('offer'), [{ to: 'T2', gives: [1], gets: [7] }, { to: 'T2', gives: [1], gets: [7] }]);
    assert.equal(new Set((await called('make_move')).filter(c => c.action === 'offer').map(c => c.request_id)).size, 1);
    assert.equal(await page.locator('[data-tract="trade_cancel"]').count(), 1);
    await page.waitForSelector('[data-tract="trade_cancel"]');
    // Chat.
    await go('chat');
    await page.waitForSelector('text=gl this week');
    await page.fill('#chat-input', 'you too');
    await page.click('#chat-send');
    await page.waitForSelector('#chat-msgs >> text=you too');
    // Team name.
    await go('look');
    await page.fill('[data-look-name]', 'New Name');
    await page.click('#look-form button[type=submit]');
    await page.waitForSelector('text=Saved.');
    assert.deepEqual(await called('set_team_look'), [{ team: 'T', name: 'New Name', logo: null }]);
    // Alerts use the backend's panel, not OneSignal's.
    await go('alerts');
    await page.waitForSelector('#push-settings >> text=Enable notifications').catch(async e => { console.log(await page.locator('#push-settings').innerText()); throw e; });
    await page.screenshot({ path: process.env.SHOT || path.join(require('os').tmpdir(), 'alerts.png') });
    assert.deepEqual(preview.errors, []);
    // Saved copies are kept apart from the live site's, and each league asks for its own data.
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /^fgbf-(last-live|looks)$/.test(k))), []);
    const trial = await open('?backend=1&league=test');
    await trial.page.waitForSelector('#picker', { state: 'attached' });
    const cfg = p => p.evaluate(() => ({ ...window.FGBF_CONFIG.backend, feed: window.FGBF_CONFIG.feedUrl.split('/v1')[1] }));
    const [one, two] = [await cfg(preview.page), await cfg(trial.page)];
    assert.deepEqual([one.site, one.feed, two.site, two.feed], ['main', '/feed', 'test', '/feed/test']);
    assert.notEqual(two.league, 'L');
    const live = await open('');
    await live.page.waitForSelector('#owner-login input[name=pin]');
    assert.equal(await live.page.locator('[data-google-signin]').count(), 0);
    assert.deepEqual(live.errors, []);
    console.log('PASS backend preview: Google session, lineups, claims, trades, chat, team name and alerts panel; the live site still asks for a PIN');
  } finally { await browser.close(); srv.close(); }
});

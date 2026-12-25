// The ?backend=1 preview: Google sign-in replaces the PIN, and owner actions go through the backend (faked here).
// Without ?backend=1 nothing changes. Run: node tests/backend-preview.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const fake = `window.__saved = null; window.__calls = []; window.supabase = { createClient: () => {
  const names = ['Simp','Abuzah','Hydra','Scrap','Kremp','Lunarz','Shotzzy','Dashy','Free Pro'];
  const own = i => i < 6 ? 'T' : 'T2';
  const rows = { league: [{ id: 'L', name: 'FGBF' }],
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
    lineup_period: () => [{ code: 'min1.2', name: 'Minor 1', locks_at: '2027-01-08T17:00:00Z', locked: false }],
    set_lineup: a => { window.__saved = a; rows.lineup_slot = a.starters.map(player_id => ({ period_code: 'min1.2', team_id: 'T', player_id, starter: true })); return null; },
    moves_phase: () => [{ kind: window.__phase || 'claims', period_code: 'min1.1', period_name: 'Kickoff', claims_to: '2027-01-05T05:00:00Z', locks_at: '2027-01-08T17:00:00Z' }],
    new_ams: () => window.__newAms || [],
    submit_claim: a => { rows.waiver_claim.push({ id: 7, league_id: 'L', team_id: 'T', period_code: 'min1.1', rank: 1, add_id: a.add_player, drop_id: a.drop_player, status: 'Pending' }); return 'Claim 1 saved.'; },
    set_claims: a => { rows.waiver_claim.forEach(c => { if (!a.claims.includes(c.id)) c.status = 'Cancelled'; }); return 'Your claims are saved.'; },
    trade_window: () => [{ is_open: true, cutoff: '2027-01-07T17:00:00Z' }],
    my_vetoes: () => [],
    propose_trade: a => { rows.trade.push({ id: 3, league_id: 'L', from_team: a.team, to_team: a.other_team, gives: a.gives, gets: a.gets, status: 'Proposed', proposed_at: '2026-12-24T20:00:00Z', vetoes: 0 }); return 'Offer sent to Ilya.'; },
    chat_recent: () => chat.slice(),
    send_chat: a => { chat.push({ id: chat.length + 1, from_team: 'T', to_team: a.to_team, body: a.body, sent_at: '2026-12-24T21:00:00Z' }); return null; },
    set_team_look: () => null,
    league_looks: () => ({ rev: 5, looks: { ar: { name: 'New Name', logo: '' } } }),
  };
  return { from: t => q(rows[t]),
    rpc: (fn, args) => { window.__calls.push([fn, args]); return q(rpcs[fn](args)); },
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
    // Waiver claim, then cancel it.
    await go('moves');
    await page.selectOption('#mvnew select[name=add]', 'Free Pro');
    await page.selectOption('#mvnew select[name=drop]', 'Simp');
    await page.click('#mvnew button[type=submit]');
    await page.waitForSelector('text=Claim 1 saved.');
    assert.deepEqual(await called('submit_claim'), [{ team: 'T', add_player: 9, drop_player: 1 }]);
    await page.click('[data-mvact="moves_cancel"]');
    await page.waitForSelector('text=Claim cancelled.');
    assert.deepEqual(await called('set_claims'), [{ team: 'T', claims: [] }]);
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
    await page.click('#trnew button[type=submit]');
    await page.waitForSelector('text=Offer sent to Ilya.');
    assert.deepEqual(await called('propose_trade'), [{ team: 'T', other_team: 'T2', gives: [1], gets: [7] }]);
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
    const live = await open('');
    await live.page.waitForSelector('#owner-login input[name=pin]');
    assert.equal(await live.page.locator('[data-google-signin]').count(), 0);
    assert.deepEqual(live.errors, []);
    console.log('PASS backend preview: Google session, lineups, claims, trades, chat, team name and alerts panel; the live site still asks for a PIN');
  } finally { await browser.close(); srv.close(); }
});

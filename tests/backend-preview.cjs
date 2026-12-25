// The ?backend=1 preview: Google sign-in replaces the PIN, and lineups load and save through the backend (faked here).
// Without ?backend=1 nothing changes. Run: node tests/backend-preview.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const fake = `window.__saved = null; window.supabase = { createClient: () => {
  const roster = ['Simp','Abuzah','Hydra','Scrap','Kremp','Lunarz'].map((name, i) => ({ player_id: i + 1, name }));
  const rows = { league: [{ id: 'L' }], league_team: [{ id: 'T', owner_name: 'AR' }], league_period: [{ code: 'min1.1' }, { code: 'min1.2' }],
    roster_player: roster, lineup_slot: [1,2,3,4].map(player_id => ({ period_code: 'min1.1', player_id })) };
  const q = data => { const p = Promise.resolve({ data }); const chain = { select: () => chain, eq: () => chain, order: () => chain, then: (a, b) => p.then(a, b) }; return chain; };
  return { from: t => q(rows[t]), rpc: (fn, args) => { if (fn === 'set_lineup') { window.__saved = args; rows.lineup_slot = args.starters.map(player_id => ({ period_code: 'min1.2', player_id })); return Promise.resolve({ data: null }); }
      return q([{ code: 'min1.2', name: 'Minor 1', locks_at: '2027-01-08T17:00:00Z', locked: false }]); },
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
    assert.deepEqual(preview.errors, []);
    const live = await open('');
    await live.page.waitForSelector('#owner-login input[name=pin]');
    assert.equal(await live.page.locator('[data-google-signin]').count(), 0);
    assert.deepEqual(live.errors, []);
    console.log('PASS backend preview: Google session, lineup load and save; the live site still asks for a PIN');
  } finally { await browser.close(); srv.close(); }
});

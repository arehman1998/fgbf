// The backend's feed carries matches, transfers and Player Status under "side": the game day card and the roster-news flags
// must work from them. Run: node tests/backend-news.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const feed = JSON.parse(fs.readFileSync(path.join(root, 'data/sample.json'), 'utf8'));
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
Object.assign(feed.period, { status: 'provisional', start: day(-1), end: day(1) });
feed.matchups.forEach(m => { m.status = 'provisional'; });
const home = feed.lineups.find(l => l.teamId === feed.matchups[0].home.teamId), pro = home.starters.find(p => p.proTeam).proTeam;
const [out, back] = home.starters.map(p => p.player);
feed.side = {
  seasonPeriods: [[feed.period.label, 1, feed.period.start, feed.period.end, feed.period.id, 'Ready']],
  bp: [{ id: '1', ev: 1, start: new Date(Date.now() - 6e5).toISOString(), round: '', st: 'live', t1: pro, t2: 'Test Opponent', s1: 1, s2: 0, w: null, lnx: true }],
  transfers: [{ id: 9, tag: out, date: day(0), logged: day(0), from: pro, to: null, roleFrom: 'Player', roleTo: 'Free Agent' }],
  playerStatus: [[back, 'Benched', 'flu', 'today']],
};
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.end(b); });
}).listen(0, async () => {
  const base = `http://localhost:${srv.address().port}/`, browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.includes('/functions/v1/feed')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(feed) });
      return url.startsWith(base) ? route.continue() : route.abort();
    });
    await page.goto(base + '?backend=1#matchup');
    await page.waitForSelector('.gd-card.on');
    assert.match(await page.textContent('.gd-card'), /Playing now[\s\S]*Test Opponent/);
    const d = await page.evaluate(() => window.FGBF_ADAPTER.load(window.FGBF_CONFIG));
    const flag = name => page.evaluate(([n, p, t, s]) => window.FGBF_FLAG(n, p, t, s, {}), [name, pro, d.transfers, d.playerStatus]);
    assert.equal((await flag(out)).kind, 'dropped');
    assert.equal((await flag(back)).label, 'Benched: flu');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    console.log('PASS: game day card and roster news from the backend feed');
  } finally { await browser.close(); srv.close(); }
});

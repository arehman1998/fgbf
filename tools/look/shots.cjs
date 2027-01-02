// Before (current) and after (?look=new) screenshots, side by side, at 360, 768, 1100 and as the installed app.
// Usage: node tools/look/shots.cjs <output folder> [screen,screen,...]
// A screen is a page address (matchup, lineup, ...). "signin" is the signed-out page, "account" the same page signed in.
// Uses the saved feed and invented claims and offers from tests/lib/site.cjs. Fonts and logos are fetched live.
const fs = require('node:fs'), path = require('node:path');
const { chromium, devices } = require('playwright');
const { serve, fakeLeague, signedIn, NOW } = require('../../tests/lib/site.cjs');

const out = process.argv[2];
if (!out) { console.error('Give an output folder.'); process.exit(1); }
const screens = (process.argv[3] || 'matchup,home,lineup,moves,trades,stats,league,signin,account').split(',');
const sizes = [
  ['360', { viewport: { width: 360, height: 780 } }],
  ['768', { viewport: { width: 768, height: 1024 } }],
  ['1100', { viewport: { width: 1100, height: 800 } }],
  // The installed app: a phone with no browser bars, opened at the manifest's start address.
  ['app', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }]
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const site = await serve();
  const browser = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } } : {});
  const problems = [];
  for (const [size, device] of sizes) for (const screen of screens) {
    const pair = [];
    for (const look of ['old', 'new']) {
      const { defaultBrowserType, ...options } = device;
      const context = await browser.newContext({ serviceWorkers: 'block', deviceScaleFactor: 2, ...options });
      await fakeLeague(context, { online: true });
      if (screen !== 'signin') await signedIn(context);
      // Headless Chrome reports alerts as blocked; show the usual not-yet-asked state.
      if (screen === 'alerts') await context.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
      const page = await context.newPage(), hash = screen === 'account' ? 'signin' : screen;
      page.on('pageerror', e => problems.push(`${screen} ${size} ${look}: ${e.message}`));
      await page.clock.install({ time: NOW });
      if (size === 'app') {
        // Turn the look on in the browser first; the installed app then starts without it in the address.
        await page.goto(`${site.url}?look=${look}#${hash}`);
        await page.goto(`${site.url}#${hash}`);
      } else await page.goto(`${site.url}?look=${look}#${hash}`);
      await page.waitForFunction(() => document.body.dataset.view && !document.querySelector('#view .skel') && document.querySelector('#view').childElementCount > 0);
      await page.waitForTimeout(1200);
      // A signed-in owner who lands on the sign-in page is sent on to their matchup, so open the account page after that.
      if (screen === 'account') { await page.evaluate(() => { location.hash = 'signin'; }); await page.waitForSelector('.owner-account [data-owner-out]'); }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) problems.push(`${screen} ${size} ${look}: ${wide}px wider than the screen`);
      // The installed app is shown as one screenful; the others as the whole page.
      pair.push((await page.screenshot({ fullPage: size !== 'app' })).toString('base64'));
      await context.close();
    }
    const board = await browser.newPage({ viewport: { width: 1200, height: 600 } });
    const w = device.viewport.width;
    await board.setViewportSize({ width: w * 2 + 48, height: 600 });
    await board.setContent(`<body style="margin:0;padding:16px;background:#777;display:flex;gap:16px;align-items:flex-start;font:700 14px sans-serif;color:#fff">${
      pair.map((b, i) => `<div style="width:${w}px"><p style="margin:0 0 8px">${i ? 'New look (preview)' : 'Current site'}</p><img style="width:100%;display:block" src="data:image/png;base64,${b}"></div>`).join('')}</body>`);
    await board.screenshot({ path: path.join(out, `${screen.replace(/[^a-z0-9.]+/gi, '-')}-${size}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
    await board.close();
  }
  await browser.close(); site.close();
  console.log(problems.length ? problems.join('\n') : 'No page errors and nothing wider than the screen.');
})().catch(e => { console.error(e); process.exit(1); });

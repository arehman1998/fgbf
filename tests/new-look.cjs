// The new look is a preview behind ?look=new. This checks that the current site is untouched without it, and that
// sign-in, lineup, claims and trades send exactly the same requests with it. Needs Playwright.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serve, fakeLeague, signedIn, NOW } = require('./lib/site.cjs');

async function open(browser, site, { look, hash = '#matchup', session = true, width = 360 }) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 800 } });
  const league = await fakeLeague(context);
  if (session) await signedIn(context);
  const page = await context.newPage(), errors = [], files = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => files.push(r.url()));
  await page.clock.install({ time: NOW });
  await page.goto(site.url + (look ? '?look=' + look : '') + hash);
  await page.waitForSelector('#view section, #view .mp-shell');
  return { context, page, errors, files, ...league };
}
const posted = (sent, action) => sent.find(x => x.action === action);
const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(ok => setTimeout(ok, 50)); } throw Error('timed out'); };

// Every owner action, returning what the page sent.
async function actions(browser, site, look) {
  const out = {};
  const take = (s, action) => { const { entropy, ...body } = posted(s.sent, action); out[action] = body; };

  let s = await open(browser, site, { look, hash: '#signin', session: false });
  await s.page.selectOption('#owner-login select[name=team]', 'ar');
  await s.page.fill('#owner-login input[name=pin]', '123');
  await s.page.click('#owner-login button[type=submit]');
  await until(() => posted(s.sent, 'owner_session_login'));
  await s.page.waitForFunction(() => location.hash === '#matchup');   // signed in: back to where they were going
  take(s, 'owner_session_login');
  assert.deepEqual(s.errors, []); await s.context.close();

  s = await open(browser, site, { look, hash: '#lineup' });
  await s.page.click('[data-lupick="s:0"]');
  await s.page.click('[data-lupick^="b:"]');
  await s.page.click('#lusave button[type=submit]');
  await until(() => posted(s.sent, 'save'));
  take(s, 'save');
  assert.deepEqual(s.errors, []); await s.context.close();

  s = await open(browser, site, { look, hash: '#moves' });
  await s.page.waitForSelector('#mvnew');
  const add = await s.page.$eval('#mvnew select[name=add] option:nth-child(3)', o => o.value);
  await s.page.selectOption('#mvnew select[name=add]', add);
  await s.page.selectOption('#mvnew select[name=drop]', s.roster.ar[3]);
  await s.page.click('#mvnew button[type=submit]');
  await until(() => posted(s.sent, 'moves_claim'));
  take(s, 'moves_claim');
  await s.page.click('[data-mvact=moves_cancel][data-mvid="W-902"]:not([disabled])');
  await until(() => posted(s.sent, 'moves_cancel'));
  take(s, 'moves_cancel');
  assert.deepEqual(s.errors, []); await s.context.close();

  s = await open(browser, site, { look, hash: '#trades' });
  await s.page.click('[data-tract=trade_veto][data-trid="T-902"]');
  await until(() => posted(s.sent, 'trade_veto'));
  take(s, 'trade_veto');
  await s.page.click('[data-tract=trade_decline][data-trid="T-901"]:not([disabled])');
  await until(() => posted(s.sent, 'trade_decline'));
  take(s, 'trade_decline');
  await s.page.selectOption('#trnew select[name=to]', 'huq');
  await s.page.check(`#trnew input[data-trside=give][value="${s.roster.ar[0]}"]`);
  await s.page.check(`#trnew input[data-trside=get][value="${s.roster.huq[0]}"]`);
  await s.page.click('#trnew button[type=submit]');
  await until(() => posted(s.sent, 'trade_propose'));
  take(s, 'trade_propose');
  assert.deepEqual(s.errors, []); await s.context.close();
  return out;
}

(async () => {
  const site = await serve(), browser = await chromium.launch();
  const isNew = page => page.evaluate(() => document.documentElement.classList.contains('look-new'));

  // Without ?look=new the new look is not even downloaded.
  let s = await open(browser, site, {});
  assert.equal(await isNew(s.page), false);
  assert.ok(!s.files.some(u => u.includes('look.css')));
  assert.equal(await s.page.$('#look-strip'), null);
  await s.context.close();

  // On, remembered for the installed app (which starts at ./#matchup), then off again.
  s = await open(browser, site, { look: 'new' });
  assert.equal(await isNew(s.page), true);
  assert.equal(await s.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(11, 11, 15)');
  assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at 360');
  await s.page.goto(site.url + '#matchup'); await s.page.waitForSelector('#look-strip');
  assert.equal(await isNew(s.page), true);
  // The open-tab update check must not mistake the preview file for a new version.
  let loads = 0; s.page.on('load', () => loads++);
  await s.page.clock.fastForward(11 * 60e3); await s.page.waitForTimeout(700);
  assert.equal(loads, 0, 'no reload loop');
  await s.page.click('#look-strip button'); await s.page.waitForURL(/look=old/); await s.page.waitForSelector('#view section, #view .mp-shell');
  assert.equal(await isNew(s.page), false);
  await s.page.goto(site.url + '#matchup'); await s.page.waitForSelector('#view .mp-shell');
  assert.equal(await isNew(s.page), false);
  assert.deepEqual(s.errors, []); await s.context.close();

  // The shell. Current look: four tabs, Sign out on every owner page. New look: a fifth tab (Stats) and Sign out
  // only in the account menu, where it sends the same request.
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#lineup' });
    await s.page.waitForSelector('#lusave');
    assert.equal(await s.page.locator('.bnav a').count(), look ? 5 : 4);
    assert.equal(await s.page.locator('[data-owner-out]').count(), look ? 0 : 1);
    assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'lineup fits at 360');
    for (const hash of ['stats', 'event', 'compare']) {
      await s.page.goto(site.url + '#' + hash); await s.page.waitForFunction(h => document.body.dataset.view === h, hash);
      assert.equal(await s.page.locator('.bnav a[aria-current=page]').getAttribute('data-grp'), look ? 'stats' : 'players');
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash + ' fits at 360');
    }
    await s.page.goto(site.url + '#signin'); await s.page.waitForSelector('.owner-account [data-owner-out]');
    assert.ok(await s.page.locator('header.top').isVisible(), 'signed-in account page keeps the header');
    if (look) {
      assert.match(await s.page.locator('#owner-account-link').getAttribute('aria-label'), /^Account: /);
      assert.deepEqual(await s.page.locator('.acct-menu a').evaluateAll(xs => xs.map(x => x.getAttribute('href'))), ['#matchup', '#lineup', '#look', '#alerts']);
    }
    await s.page.click('.owner-account [data-owner-out]');
    await until(() => posted(s.sent, 'owner_session_logout'));
    const { action, team, session } = posted(s.sent, 'owner_session_logout');
    assert.deepEqual([action, team, session.length], ['owner_session_logout', 'ar', 96]);
    await s.page.waitForSelector('#owner-login');
    assert.equal(await s.page.evaluate(() => localStorage.getItem('fgbf-owner-session-v1')), null);
    assert.deepEqual(s.errors, []); await s.context.close();
  }

  const before = await actions(browser, site, null), after = await actions(browser, site, 'new');
  assert.equal(Object.keys(before).length, 7);
  assert.deepEqual(after, before, 'same requests in both looks');

  await browser.close(); site.close(); console.log('new look: ok');
})().catch(e => { console.error(e); process.exit(1); });

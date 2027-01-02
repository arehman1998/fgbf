// The new look is a preview behind ?look=new. This checks that the current site is untouched without it, and that
// sign-in, lineup, claims and trades send exactly the same requests with it. Needs Playwright.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serve, fakeLeague, signedIn, NOW } = require('./lib/site.cjs');

async function open(browser, site, { look, hash = '#matchup', session = true, width = 360, permission }) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 800 } });
  const league = await fakeLeague(context);
  if (session) await signedIn(context);
  // Headless Chrome reports alerts as blocked; a test can ask for the not-yet-asked state.
  if (permission) await context.addInitScript(p => Object.defineProperty(Notification, 'permission', { get: () => p }), permission);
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

  // Matchup in the new look: same official numbers as the current look, a next-match line only in the new one, and
  // nothing overlapping in a player row at 360.
  const matchup = {};
  for (const look of [null, 'new']) for (const hash of ['#matchup', '#match/min1.1/ar']) {
    s = await open(browser, site, { look, hash });
    await s.page.waitForSelector('.mp-pairs .mp-card');
    matchup[look + hash] = await s.page.evaluate(() => ({
      totals: [...document.querySelectorAll('.mp-side .mtot')].map(x => x.textContent.trim()),
      badge: document.querySelector('.mp-mid .status').textContent.trim(),
      results: [...document.querySelectorAll('.mp-result')].map(x => x.textContent.trim()),
      players: [...document.querySelectorAll('.mp-card')].map(c => [c.querySelector('.nm')?.textContent, c.querySelector('.sc')?.textContent.trim(), c.classList.contains('mp-bench')])
    }));
    assert.equal(await s.page.locator('.mp-when').count(), look && hash === '#matchup' ? 12 : 0);
    if (look) {
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.mp-card')].filter(c => {
        const box = q => c.querySelector(q)?.getBoundingClientRect(), b = box('.mp-player-numbers small'), n = box('.nm'), sc = box('.sc');
        const hit = (x, y) => x && y && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
        // The role tag and pro logo themselves, not the row that holds them (that row is wider than what it shows).
        return [...c.querySelectorAll('.playerRole > *')].some(x => hit(x.getBoundingClientRect(), b)) || hit(n, sc);
      }).map(c => c.querySelector('.nm').textContent)), [], hash + ': no overlap in a player row');
      assert.equal(await s.page.evaluate(() => [...document.querySelectorAll('.mp-bench .nm')].every(x => getComputedStyle(x).fontStyle === 'italic') && [...document.querySelectorAll('.mp-card:not(.mp-bench) .nm')].every(x => getComputedStyle(x).fontStyle === 'normal')), true, 'bench italic, starters upright');
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  for (const hash of ['#matchup', '#match/min1.1/ar']) assert.deepEqual(matchup['new' + hash], matchup['null' + hash], hash + ': same numbers in both looks');
  assert.equal(matchup['new#match/min1.1/ar'].badge, 'Final');

  // Team home in the new look: the same players, numbers and links as the current look; the week card's badge,
  // estimate and lock time are the feed's; bench italic; nothing overlapping at 360; another team has no owner buttons.
  const home = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#home' });
    const row = look ? '.th-row' : '.fx-pc';
    await s.page.waitForSelector(row);
    home[look] = await s.page.evaluate(row => ({
      players: [...document.querySelectorAll(row)].map(c => [c.dataset.player, c.querySelector('.nm').textContent, c.querySelector('.tag').textContent, c.querySelector('.fx-num b').textContent.trim(), c.querySelector('.fx-num small').textContent, !!c.closest('.bench')]),
      quick: [...document.querySelectorAll('.fx-quick a, .th-quick a')].map(a => a.getAttribute('href')),
      teams: [...document.querySelectorAll('.fx-teams a')].map(a => a.getAttribute('href')),
      text: document.querySelector('#view').textContent
    }), row);
    assert.equal(home[look].players.length, 6);
    for (const part of ['74%', 'Dec 24, 8:44 PM ET']) assert.ok(home[look].text.includes(part), part);
    if (look) {
      assert.equal(await s.page.locator('.th-week .status').textContent(), 'Upcoming');
      assert.equal(await s.page.locator('.th-week .mtot').count(), 0, 'no totals before the period starts');
      assert.match(await s.page.locator('.th-est').textContent(), /^Estimate74% win chanceProjected 325\.39$/);
      assert.match(await s.page.locator('.th-lock').textContent(), /^Lineups lock in \dd \d\d:\d\d:\d\dFri, Jan 8, 10:00 AM ET$/);
      assert.equal(await s.page.locator('#lock').isVisible(), false, 'one countdown, in the week card');
      assert.deepEqual(await s.page.locator('.th-acts a').evaluateAll(xs => xs.map(x => x.getAttribute('href'))), ['#lineup', '#ar']);
      assert.equal(await s.page.locator('.th-edit').getAttribute('href'), '#look');
      assert.equal(await s.page.evaluate(() => [...document.querySelectorAll('.th-rows.bench .nm')].every(x => getComputedStyle(x).fontStyle === 'italic') && [...document.querySelectorAll('.th-rows:not(.bench) .nm')].every(x => getComputedStyle(x).fontStyle === 'normal')), true, 'bench italic, starters upright');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.th-row')].filter(c => {
        const r = q => c.querySelector(q).getBoundingClientRect(), n = r('.nm'), sc = r('.fx-num'), m = r('.th-meta');
        return n.right > sc.left + 1 || m.top < sc.bottom - 1 || [...c.querySelectorAll('.th-meta > *')].some(x => x.getBoundingClientRect().right > c.getBoundingClientRect().right);
      }).map(c => c.dataset.player)), [], 'no overlap in a roster row');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view :is(.th-hero,.th-week,.th-quick,.th-rows,.fx-sect,.fx-teams) *, .th-more summary')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px');
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      // A player row still opens the player card.
      await s.page.click('.th-row'); await s.page.waitForSelector('dialog[open]');
      await s.page.goto(site.url + '#roster/huq'); await s.page.waitForSelector('.th-hero');
      assert.equal(await s.page.locator('.th-edit, .th-cta, .th-quick, .th-saved, .th-more').count(), 0, "another team: no owner buttons");
      assert.equal(await s.page.locator('.th-row').count(), 6);
      // PC keeps the three-day strip and puts the league rail on the right.
      await s.page.setViewportSize({ width: 1100, height: 800 });
      assert.equal(await s.page.locator('.th-days').first().isVisible(), true);
      assert.equal(await s.page.locator('.th-next').first().isVisible(), false);
      assert.ok(await s.page.evaluate(() => document.querySelector('#side').getBoundingClientRect().left >= document.querySelector('#view').getBoundingClientRect().right), 'rail on the right at 1100');
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  const same = ({ players, quick, teams }) => ({ players, quick, teams });
  assert.deepEqual(same(home.new), same(home.null), 'Team home: same players, numbers and links in both looks');

  // Lineup in the new look: the same six players, roles and averages in the same slots as the current look; lock time
  // and last save are the owner service's and the feed's; the swap taps behave the same; bench italic; fits at 360.
  const lineup = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#lineup' });
    await s.page.waitForSelector('#lusave');
    const rows = () => s.page.evaluate(() => [...document.querySelectorAll('#lusave [data-lupick]:is(.lupick,.lu-row)')].map(b =>
      [b.dataset.lupick, b.querySelector('.nm').textContent, b.querySelector('.tag').textContent, (b.textContent.match(/\d+\.\d\d/) || [''])[0], b.getAttribute('aria-pressed')]));
    lineup[look] = { start: await rows() };
    assert.equal(lineup[look].start.length, 6);
    await s.page.click('[data-lupick="s:2"]');
    lineup[look].picked = await rows();
    if (look) {
      const text = q => s.page.locator(q).evaluate(x => x.textContent.replace(/\s+/g, ' ').trim());
      assert.match(await text('.lu-status'), /^Minor 1 · Jan 8–10Upcoming Locks in \dd \d\d:\d\d:\d\dFri, Jan 8, 10:00 AM ET Last saved Thu Dec 24, 8:44 PM ET\. If you change nothing, your default four start\.$/);
      assert.equal(await s.page.locator('#lock').isVisible(), false, 'one countdown, in the status card');
      const name = lineup.new.start[2][1];
      assert.equal(await text('.lu-hint'), `${name} selected. Pick the bench player to swap in, or tap ${name} again to cancel.`);
      assert.deepEqual(await s.page.locator('.lu-swap').allTextContents(), [`Swap in for ${name}`, `Swap in for ${name}`]);
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits at 360 mid-swap');
      await s.page.click('.lu-cancel');
      await s.page.waitForSelector('.lu-cancel', { state: 'detached' });
      assert.equal(await s.page.locator('.lu-new [aria-pressed=true], .lu-swap, .lu-cancel').count(), 0, 'Cancel swap clears the selection');
      assert.deepEqual(await rows(), lineup.new.start, 'Cancel swap changes no pick');
      await s.page.click('[data-lupick="s:2"]');
      await s.page.locator('.lu-swap').nth(1).click();
    } else await s.page.locator('[data-lupick^="b:"]').nth(1).click();
    lineup[look].swapped = await rows();
    if (look) {
      assert.match(await s.page.locator('.lu-rows.bench .lu-row').first().textContent(), new RegExp(lineup.new.start[2][1]));
      assert.equal(await s.page.evaluate(() => [...document.querySelectorAll('.lu-rows.bench .nm')].every(x => getComputedStyle(x).fontStyle === 'italic') && [...document.querySelectorAll('.lu-rows:not(.bench) .nm')].every(x => getComputedStyle(x).fontStyle === 'normal')), true, 'bench italic, starters upright');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.lu-row')].filter(c => {
        const r = q => c.querySelector(q).getBoundingClientRect(), n = r('.nm'), sc = r('.lu-num'), box = c.getBoundingClientRect();
        return n.right > sc.left + 1 || [...c.querySelectorAll('.lu-meta > *, .lu-next')].some(x => { const m = x.getBoundingClientRect(); return m.right > sc.left + 1 && m.top < sc.bottom - 1 || m.right > box.right; });
      }).map(c => c.dataset.lupick)), [], 'no overlap in a lineup row');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .lu-new *')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px');
      // The helper: labelled an estimate, full ranking folded away until asked for.
      assert.equal(await s.page.locator('.lu-hh .th-estb').textContent(), 'Estimate');
      assert.equal(await s.page.locator('.lu-help .sitl').isVisible(), false);
      await s.page.click('.lu-help summary');
      assert.equal(await s.page.locator('.lu-help .sitl li:visible').count(), 6);
      assert.match(await s.page.locator('.lu-note').textContent(), /private until the lock.*At most one AM player can start/);
      assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const width of [768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits at ' + width);
      }
      assert.ok(await s.page.evaluate(() => document.querySelector('#side').getBoundingClientRect().left >= document.querySelector('#view').getBoundingClientRect().right), 'rail on the right on PC');
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(lineup.new, lineup.null, 'Lineup: same players, roles, averages and swap result in both looks');
  assert.notDeepEqual(lineup.new.swapped, lineup.new.start);

  // Moves in the new look: same claims, choices, roster and latest moves as the current look; a short list of the best
  // available players; claim buttons at least 44px; fits at every width; waiver order and latest moves on the right on PC.
  const moves = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#moves' });
    await s.page.waitForSelector('#mvnew');
    moves[look] = await s.page.evaluate(look => ({
      options: [...document.querySelectorAll('#mvnew select')].map(x => [...x.options].map(o => [o.textContent, o.disabled])),
      claims: [...document.querySelectorAll('[data-mvact]')].map(b => [b.dataset.mvact, b.dataset.mvid, b.disabled]),
      order: [...document.querySelectorAll('.wvstrip li')].map(li => [li.title, li.textContent.trim(), li.className]),
      latest: document.querySelectorAll(look ? '.mv-tx li' : '#view .txl li').length,
      facts: [...document.querySelectorAll('.wvfacts dd')].map(x => x.textContent)
    }), look);
    if (look) {
      assert.equal(await s.page.locator('.mv-avail li:not(.mv-all)').count(), 5);
      assert.equal(await s.page.locator('.mv-all a').getAttribute('href'), '#players');
      assert.equal(await s.page.locator('.mv-roster li').count(), 6);
      assert.equal(await s.page.locator('#mvnew button[type=submit]').isDisabled(), true);
      assert.match(await s.page.locator('#mvnew .mv-note').textContent(), /to save this claim/);
      await s.page.click('[data-mvrules]');
      assert.equal(await s.page.locator('.wvrules').isVisible(), true);
      for (const width of [360, 768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'moves fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.mv-btns button, .mv-latest .mfchip, #mvnew :is(select,button)')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), [], '44px targets at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.mv-rows li')].filter(li => {
          const box = li.getBoundingClientRect();
          return [...li.querySelectorAll('.nm, .tag, .fx-pro, button')].some(x => x.getBoundingClientRect().right > box.right + 1);
        }).map(li => li.textContent.trim().slice(0, 30))), [], 'nothing spills out of a row at ' + width);
      }
      await s.page.setViewportSize({ width: 1100, height: 800 });
      assert.ok(await s.page.evaluate(() => document.querySelector('.mv-order').getBoundingClientRect().left >= document.querySelector('.mv-body').getBoundingClientRect().right), 'waiver order on the right on PC');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .mv-new *')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px');
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(moves.new, moves.null, 'Moves: same choices, claim buttons, waiver order and facts in both looks');

  // Alerts in the new look: the same alerts, links and order as the current look; an unread count per group; the phone
  // alerts card keeps its button; fits at every width; phone alerts on the left and trades on the right on PC.
  const alerts = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#alerts', permission: 'default' });
    await s.page.waitForFunction(() => /offers/.test(document.querySelector('#view').textContent) && document.querySelector('#push-settings button'));
    alerts[look] = await s.page.evaluate(look => [...document.querySelectorAll(look ? '.al-rows a' : '.alist a')].map(a =>
      // The words, not the markup: a face picture that has loaded gains a class, and that can happen in one look first.
      [a.getAttribute('href'), a.querySelector(look ? '.al-text' : 'span:not(.rdot):not(.go)').textContent]), look);
    assert.ok(alerts[look].length >= 3);
    const button = await s.page.locator('#push-settings button').textContent();
    assert.equal(button, look ? 'Set up phone alerts' : 'Set up notifications');
    if (look) {
      assert.equal(await s.page.locator('[data-push-status]').textContent(), 'Off on this device');
      assert.equal(await s.page.locator('#ptitle').textContent(), 'Alerts');
      assert.match(await s.page.locator('.al-push .ownerbar.who').textContent(), /Signed in as/);
      assert.equal(await s.page.locator('.al-trade .fx-sect h2').textContent(), 'Trades');
      assert.match(await s.page.locator('.al-trade .fx-sect span').textContent(), /^\d+ unread$/, 'marks stay while the screen is open');
      for (const width of [360, 768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'alerts fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.al-rows a, #push-settings button')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), [], '44px targets at ' + width);
      }
      await s.page.setViewportSize({ width: 1100, height: 800 });
      assert.ok(await s.page.evaluate(() => document.querySelector('.al-main').getBoundingClientRect().left >= document.querySelector('.al-push').getBoundingClientRect().right), 'two columns on PC');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .al-new *')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px');
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(alerts.new, alerts.null, 'Alerts: same alerts, links and order in both looks');
  // Blocked alerts: the new look says which setting to change and shows no button that would do nothing.
  s = await open(browser, site, { look: 'new', hash: '#alerts', permission: 'denied' });
  await s.page.waitForSelector('[data-push-note]:not(:empty)');
  assert.match(await s.page.locator('[data-push-note]').textContent(), /blocked/);
  assert.equal(await s.page.locator('#push-settings button').count(), 0);
  await s.context.close();
  // League in the new look: the same standings as the current look, a green win streak, nothing wider than a phone.
  const league = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#league' });
    await s.page.waitForSelector('table.stand');
    league[look] = await s.page.$$eval('table.stand tbody tr', rows => rows.map(r => r.textContent.replace(/\s+/g, ' ').trim()));
    if (look) {
      assert.equal(await s.page.locator('.stand .stk.up').first().evaluate(x => getComputedStyle(x).color), 'rgb(95, 224, 143)');
      for (const hash of ['odds', 'activity', 'power', 'rosters', 'history', 'recap', 'hof', 'draft', 'scoring']) {
        await s.page.goto(site.url + '#' + hash); await s.page.waitForFunction(h => document.body.dataset.view === h, hash);
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash + ' fits at 360');
      }
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(league.new, league.null, 'League: same standings in both looks');

  // Trades in the new look: same offers, votes, choices and recent trades as the current look; the trade under review
  // shows once; rules open on request; the same pair rules for sending; fits at every width; two columns on PC.
  const trades = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#trades' });
    await s.page.waitForSelector('#trnew');
    trades[look] = await s.page.evaluate(() => ({
      buttons: [...document.querySelectorAll('[data-tract]')].map(b => [b.dataset.tract, b.dataset.trid, b.disabled]),
      mine: [...document.querySelectorAll('#trnew input[data-trside]')].map(x => x.value),
      teams: [...document.querySelector('#trnew select').options].map(o => o.value),
      ids: [...new Set([...document.querySelectorAll('#view .trade h3')].map(x => x.textContent))].sort()
    }));
    if (look) {
      assert.equal(await s.page.locator('.trade h3', { hasText: 'T-902' }).count(), 1, 'under review shown once');
      assert.equal(await s.page.locator('[data-veto-bar="T-902"] i.on').count(), 1);
      assert.match(await s.page.locator('.tr-banner').textContent(), /^1 trade under review\..*T-902\..*You can vote below\.$/);
      assert.equal(await s.page.locator('.tr-rules p').isVisible(), false);
      await s.page.click('.tr-rules summary');
      assert.match(await s.page.locator('.tr-rules p').textContent(), /4 vetoes stop it/);
      await s.page.selectOption('#trnew select[name=to]', 'huq');
      await s.page.check(`#trnew input[data-trside=give][value="${s.roster.ar[0]}"]`);
      assert.equal(await s.page.locator('#trnew button[type=submit]').isDisabled(), true);
      assert.match(await s.page.locator('#trnew > .tr-note').textContent(), /^1 for 0: both sides need the same number/);
      await s.page.check(`#trnew input[data-trside=get][value="${s.roster.huq[0]}"]`);
      assert.equal(await s.page.locator('#trnew button[type=submit]').isDisabled(), false);
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#trnew .tag')].filter(x => !x.textContent.trim()).length), 0, 'every player has a text tag');
      for (const width of [360, 768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'trades fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.tr-new :is(.trbtns button, #trnew > button, select, .tr-chips label, summary)')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), [], '44px targets at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.tr-new .trade, .tr-form')].filter(c => {
          const box = c.getBoundingClientRect();
          return [...c.querySelectorAll('.nm, .tag, .fx-pro, button')].some(x => x.getBoundingClientRect().right > box.right + 1);
        }).map(c => c.textContent.trim().slice(0, 30))), [], 'nothing spills out of a card at ' + width);
      }
      assert.equal(await s.page.locator('.league-review').isVisible(), false, 'one line about the review');
      assert.ok(await s.page.evaluate(() => document.querySelector('.tr-vote').getBoundingClientRect().left >= document.querySelector('.tr-in').getBoundingClientRect().right), 'votes beside offers on PC');
      assert.ok(await s.page.evaluate(() => document.querySelector('#side').getBoundingClientRect().left >= document.querySelector('#view').getBoundingClientRect().right), 'rail on the right on PC');
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .tr-new *')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px');
    }
    assert.deepEqual(s.errors, []); await s.context.close();
    // Signed out: the sign-in form, and the public trades.
    s = await open(browser, site, { look, hash: '#trades', session: false });
    await s.page.waitForSelector('#owner-login');
    assert.equal(await s.page.locator('[data-tract], #trnew').count(), 0);
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(trades.new, trades.null, 'Trades: same buttons, choices and trades in both looks');
  // Team logo and name in the new look: same pictures, same save request (an upload too); fits at every width.
  const picks = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#look' });
    await s.page.waitForSelector('#look-form');
    const gallery = await s.page.locator('.look-grid [data-look-logo]').evaluateAll(b => b.map(x => x.dataset.lookLogo));
    await s.page.fill('[data-look-name]', 'Test Squad');
    assert.equal(await s.page.locator('.look-preview strong').textContent(), 'Test Squad');
    await s.page.click('[data-look-logo="g:crown"]');
    assert.equal(await s.page.locator('[data-look-logo="g:crown"]').getAttribute('aria-pressed'), 'true');
    if (look) {
      for (const width of [360, 768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'team logo fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.lk-card :is(button, input:not([type=file]), .lk-upload)')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), [], '44px targets at ' + width);
      }
      assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .lk-new *')].filter(x => !x.matches('.initials, input') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className)), [], 'no text under 12px');
    }
    await s.page.click('#look-form button[type=submit]');
    await until(() => posted(s.sent, 'team_save'));
    const { entropy, ...body } = posted(s.sent, 'team_save');
    await s.page.waitForSelector('.look .lumsg');   // answered, so the file box is enabled again
    await s.page.setInputFiles('[data-look-file]', 'icons/icon-192.png');
    await s.page.waitForSelector('.look .lumsg.ok');
    picks[look] = { gallery, body, upload: await s.page.locator('.look-preview img').getAttribute('src').then(x => x.slice(0, 23)) };
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(picks.new, picks.null, 'Team logo: same pictures, upload and save request in both looks');
  assert.equal(picks.new.gallery.length, 12);
  // Sign-in, signed out: the same form in both looks. The new one keeps the header and tabs, and guests get past it the same way.
  const signin = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#signin', session: false });
    await s.page.waitForSelector('#owner-login');
    signin[look] = await s.page.evaluate(() => [...document.querySelectorAll('#owner-login :is(select,input,button)')].map(x => [x.tagName, x.type, x.name, x.required, x.textContent.trim()]));
    assert.equal(await s.page.locator('header.top').isVisible(), !!look);
    assert.equal(await s.page.locator('.bnav').isVisible(), !!look);
    if (look) {
      assert.equal(await s.page.locator('#ptitle').textContent(), 'Sign in');
      for (const width of [360, 768, 1100]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sign-in fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#owner-login :is(select,input[name=pin],button,.remember-owner)')].filter(x => x.getBoundingClientRect().height < 43.5).map(x => x.tagName)), [], '44px targets at ' + width);
        const [a, b] = await s.page.locator('#owner-login button').evaluateAll(xs => xs.map(x => x.getBoundingClientRect().top));
        assert.equal(a === b, width >= 700, 'buttons side by side from 700px, at ' + width);
      }
    }
    await s.page.click('[data-owner-guest]');
    await s.page.waitForFunction(() => location.hash === '#matchup');
    assert.equal(await s.page.evaluate(() => localStorage.getItem('fgbf-guest-v1')), '1');
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.deepEqual(signin.new, signin.null, 'Sign-in: same fields and buttons in both looks');

  // Player page in the new look: the same name, score, badge, news, averages, splits and game-log scores as the current
  // look; the current site keeps its own layout; fits at every width.
  const player = {};
  for (const look of [null, 'new']) {
    s = await open(browser, site, { look, hash: '#player/Simp' });
    await s.page.waitForSelector('.ppage');
    player[look] = await s.page.evaluate(look => {
      const t = q => [...document.querySelectorAll(q)].map(x => x.textContent.trim());
      return { score: t(look ? '.pn-now>strong' : '.ptot b'), badge: t(look ? '.pn-now .status' : '.ptot .status'), news: t('.pnews li, [aria-labelledby=ppn] .empty'),
        avg: t(look ? '.pn-stats dd' : '.pd-season-grid strong').slice(0, 1), splits: t(look ? '.pn-splits b' : '.ppage .kvs b'), log: t(look ? '.pn-pts>b' : '.glog .glr>b') };
    }, look);
    assert.equal(await s.page.locator('.pn').count(), look ? 1 : 0);
    if (look) {
      assert.equal(await s.page.locator('.pn-bar').count(), 6);
      assert.match(await s.page.locator('.pn-note').first().textContent(), /appear once map stats are in/);
      for (const width of [360, 768, 1100, 1440]) {
        await s.page.setViewportSize({ width, height: 800 });
        assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'player page fits at ' + width);
        assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('#view .pn *')].filter(x => !x.matches('.initials') && x.children.length === 0 && x.textContent.trim() && x.getClientRects().length && parseFloat(getComputedStyle(x).fontSize) < 12).map(x => x.className + ':' + x.textContent.trim().slice(0, 20))), [], 'no text under 12px at ' + width);
      }
      await s.page.setViewportSize({ width: 1100, height: 800 });
      assert.ok(await s.page.evaluate(() => document.querySelector('#side').getBoundingClientRect().left >= document.querySelector('#view').getBoundingClientRect().right), 'rail on the right at 1100');
      assert.equal(await s.page.locator('#side #sdwo').count(), 0, 'no waiver order beside a player');
    }
    assert.deepEqual(s.errors, []); await s.context.close();
  }
  assert.equal(player.new.log.length, 6);
  assert.deepEqual(player.new, player.null, 'Player page: same score, badge, news, averages, splits and log in both looks');

  const before = await actions(browser, site, null), after = await actions(browser, site, 'new');
  assert.equal(Object.keys(before).length, 7);
  assert.deepEqual(after, before, 'same requests in both looks');

  await browser.close(); site.close(); console.log('new look: ok');
})().catch(e => { console.error(e); process.exit(1); });

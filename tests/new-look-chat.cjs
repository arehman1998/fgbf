// New look, Chat: the same rooms, messages and requests as the current look; fits every width with the message box
// on screen; Sign out only in the account menu. Invented messages (tests/lib/site.cjs). Needs Playwright.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serve, fakeLeague, signedIn, NOW } = require('./lib/site.cjs');

(async () => {
  const site = await serve(), browser = await chromium.launch(), seen = {};
  for (const look of [null, 'new']) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 780 } });
    const { sent } = await fakeLeague(context);
    await signedIn(context);
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.install({ time: NOW });
    await page.goto(site.url + (look ? '?look=' + look : '') + '#chat');
    await page.waitForSelector('.chat-msg');
    seen[look] = await page.evaluate(() => ({
      rooms: [...document.querySelectorAll('#chat-rooms a')].map(a => [a.getAttribute('href'), a.textContent]),
      messages: [...document.querySelectorAll('.chat-msg')].map(m => [m.textContent, m.classList.contains('mine')])
    }));
    assert.equal(await page.locator('#view [data-owner-out]').count(), look ? 0 : 1);
    if (look) {
      for (const [width, height] of [[360, 780], [768, 1024], [1100, 800], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => scrollTo(0, 0));
        const bad = await page.evaluate(() => {
          const r = q => document.querySelector(q).getBoundingClientRect(), nav = document.querySelector('.bnav'), out = [];
          const floor = nav && nav.getClientRects().length && nav.getBoundingClientRect().top > innerHeight / 2 ? nav.getBoundingClientRect().top : innerHeight;
          if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
          if (r('#chat-form').bottom > floor + 1) out.push('message box below the fold ' + Math.round(r('#chat-form').bottom - floor));
          for (const a of document.querySelectorAll('#chat-rooms a, #chat-send, #chat-input')) if (a.getBoundingClientRect().height < 43.5) out.push('small target');
          if ([...document.querySelectorAll('#chat-rooms a')].some(a => a.getBoundingClientRect().right > innerWidth)) out.push('room off screen');
          return out;
        });
        assert.deepEqual(bad, [], 'chat at ' + width);
      }
      assert.ok(await page.evaluate(() => document.querySelector('#side').getBoundingClientRect().left >= document.querySelector('#view').getBoundingClientRect().right), 'standings on the right on PC');
      await page.setViewportSize({ width: 360, height: 780 });
      assert.equal(await page.getByRole('button', { name: 'Send' }).count(), 1, 'Send keeps its name as an arrow');
    }
    await page.fill('#chat-input', 'Hello');
    await page.click('#chat-send');
    for (let i = 0; i < 100 && !sent.some(x => x.action === 'chat_send'); i++) await new Promise(ok => setTimeout(ok, 50));
    const { entropy, requestId, ...body } = sent.find(x => x.action === 'chat_send');
    seen[look].send = body;
    await page.click('#chat-rooms a[href="#chat/lij"]');
    await page.waitForSelector('.chat-msg:has-text("Sample direct message.")');
    assert.deepEqual(errors, []); await context.close();
  }
  assert.deepEqual(seen.new, seen.null, 'Chat: same rooms, messages and send request in both looks');
  await browser.close(); site.close(); console.log('new look chat: ok');
})().catch(e => { console.error(e); process.exit(1); });

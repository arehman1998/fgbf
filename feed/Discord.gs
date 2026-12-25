/**
 * FGBF Discord pings (commissioner asked, 2026-12-10). Posts to one Discord channel through a webhook:
 *
 *   1. Lock reminder, about 1 hour before rosters lock. A lock is the first pro match of a scoring
 *      period; later weekends of the same period stay locked, so they get no reminder (same match times the lineup form uses: the site's data/static.json, with
 *      live Breaking Point times when they differ).
 *   2. Heads-up when a starter's pro team has no series left in the current period while other teams
 *      are still playing (eliminated, or not in this period's bracket at all). Each player is flagged
 *      once per period. The lock reminder also repeats any such starters.
 *   3. Pro roster news (2026-12-11): a rostered player (starter or bench) was benched, dropped or moved by their
 *      pro team, per Breaking Point's transfer list or the commissioner's optional "Player Status" tab (Roster.gs).
 *      Each move is posted once; the lock reminder repeats flagged starters.
 *
 * Starters come from the workbook's Lineup Center (the same public view as the site), never from
 * Private Lineups or Lineup Submissions, so nobody's private picks are posted. It reads; it never writes
 * to the workbook. It runs from a time-driven trigger every 5 minutes, installed by setupDiscord().
 *
 * Script properties (Project Settings → Script properties):
 *   DISCORD_WEBHOOK  (required) the channel webhook URL. Keep it here, never in the repo.
 *   DISCORD_MENTION  (optional) "@everyone" (default), "@here", a role id like 123456789012345678, or "none".
 *   DISCORD_USER_AR, DISCORD_USER_CHIN, … (optional) an owner's Discord user id; roster news then also tags that owner.
 * Uses SHEET_ID, fetchBp() (Code.gs), seasonPeriods_()/cachedBp_() (Periods.gs), DEFAULT_STATIC_URL, OWNER_NAMES (Lineups.gs),
 * cachedTransfers_()/readPlayerStatus_()/flagPlayer_() (Roster.gs).
 */

var SITE_URL = 'https://arehman1998.github.io/fgbf/';
var REMIND_MINUTES = 60;          // ping this long before the lock
var CHECK_EVERY_MINUTES = 30;     // how often the series-left check opens the workbook
var WAIVER_FORM_URL = SITE_URL + '#moves';   // the site's Moves tab (Moves.gs) replaced the Google waiver form
var HEADS_UP = false;             // "no series left" heads-up: off for now (commissioner, 2026-12-14)
var FA_PING_HOURS = 12;           // free-agency ping is sent within this many hours after claims close

// ── Run these from the editor ──────────────────────────────────────────────

// Run once: installs the 5-minute trigger (replacing any old one) and posts a quiet test message.
function setupDiscord() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'discordTick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('discordTick').timeBased().everyMinutes(5).create();
  testDiscord();
  console.log('Installed. Next lock: ' + (nextLock_() || 'none found'));
}

// Posts a test message with no ping, so you can see it reaches the right channel.
function testDiscord() {
  post_('FGBF bot connected ✅ Lock reminders, "no series left" heads-ups and pro roster news will post here.', false);
}

// Turns the pings off (removes the trigger).
function stopDiscord() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'discordTick') ScriptApp.deleteTrigger(t); });
  console.log('Discord pings stopped.');
}

// Shows what would be sent right now, without posting.
function previewDiscord() {
  var ctx = context_();
  console.log('Next lock: ' + (nextLock_(ctx) || 'none'));
  console.log('Starters with no series left: ' + JSON.stringify(deadStarters_(ctx)));
  console.log('Pro roster news: ' + JSON.stringify(rosterNews_(ctx)));
}

// ── Trigger ────────────────────────────────────────────────────────────────

// The kept feed copy lasts 6 hours (Code.gs). In a quiet week nothing else rebuilds it, and the next visitor then waits
// about a minute. Rebuild it once it is 3 hours old.
function keepFeedWarm_() {
  if (typeof warmFeed_ !== 'function') return;
  var cache = CacheService.getScriptCache(), at = Number(cache.get('raw:at') || 0);
  if (!cache.get('raw:building') && (!readCache(cache) || Date.now() - at > 3 * 3600000)) warmFeed_(cache);
}

function discordTick() {
  // Steps that don't need the script lock run first, so a busy stats run (about a minute) no longer skips them:
  // keep the tab copies warm, then settle trades and moves under the USER lock (the one site writes use).
  try { warmCaches_(); } catch (e) { console.error(e); }
  try { keepFeedWarm_(); } catch (e) { console.error(e); }
  try { if (typeof backendWatch_ === 'function') backendWatch_(); } catch (e) { console.error(e); }   // Backend.gs: is the new system up?
  var ulock = LockService.getUserLock();
  if (ulock.tryLock(20000)) {
    try {
      var mode = typeof backendMode_ === 'function' ? backendMode_() : '';   // Backend.gs: who runs the league
      if (mode === 'live') backendTick_();   // copy the backend's moves instead of running any here
      if (!mode) try { tradeTick_(); } catch (e) { console.error(e); }   // finish 24-hour reviews, expire old offers (Trades.gs)
      if (!mode) try { if (typeof movesTick_ === 'function') movesTick_(); } catch (e) { console.error(e); }   // run claims, clear waivers (Moves.gs)
    } finally { ulock.releaseLock(); }
  }
  var guard = LockService.getScriptLock();
  if (!guard.tryLock(1000)) return;
  try {
    var props = PropertiesService.getScriptProperties(), now = new Date(), ctx = null;
    var getCtx = function () { return ctx || (ctx = context_()); };

    // 1. Lock reminder
    locks_(getCtx()).forEach(function (l) {
      var sentKey = 'dc:lock:' + l.periodId + ':' + l.at.toISOString();
      if (now < new Date(l.at.getTime() - REMIND_MINUTES * 60000) || now >= l.at || props.getProperty(sentKey)) return;
      var lines = ['⏰ **Rosters lock in about 1 hour**: ' + periodName_(getCtx(), l.periodId) + ', ' + fmt_(l.at) + '.',
                   'First match: ' + (l.first || 'TBD') + '.',
                   'Set your 4 starters: ' + SITE_URL + '#lineup'];
      var dead = HEADS_UP ? deadStarters_(getCtx()) : null;
      if (dead && dead.length) {
        lines.push('', '⚠️ Starters with no series left this period:');
        dead.forEach(function (d) { lines.push('• ' + d.owner + ': ' + d.player + ' (' + d.pro + ')'); });
      }
      var news = (rosterNews_(getCtx()) || []).filter(function (n) { return n.starter; });
      if (news.length) {
        lines.push('', '🚨 Starters benched, dropped or moved by their pro team:');
        news.forEach(function (n) { lines.push('• ' + n.owner + ': ' + n.player + ' (' + n.flag.label + ')'); });
      }
      if (typeof pushQueue_ === 'function') pushQueue_('lock',sentKey,null);
      post_(lines.join('\n'), true, userIds_(news));
      props.setProperty(sentKey, now.toISOString());
    });

    // 1b. Game day phone alert: once per owner per day, when their first starter's series is about to begin.
    try { gameDayPush_(getCtx, props, now); } catch (e) { console.error('game day: ' + e.message); }

    // 2. No-series-left heads-up (at most every CHECK_EVERY_MINUTES)
    var last = Number(props.getProperty('dc:lastCheck') || 0);
    if (now.getTime() - last >= CHECK_EVERY_MINUTES * 60000) {
      props.setProperty('dc:lastCheck', String(now.getTime()));
      var dead2 = HEADS_UP ? (deadStarters_(getCtx()) || []) : [];
      var fresh = dead2.filter(function (d) { return !props.getProperty('dc:out:' + d.periodId + ':' + d.owner + ':' + d.player); });
      if (fresh.length) {
        // Short: one line per owner, and only those owners are pinged (commissioner, 2026-12-14).
        var byOwner = {}, order = [];
        fresh.forEach(function (d) { if (!byOwner[d.owner]) { byOwner[d.owner] = []; order.push(d.owner); } byOwner[d.owner].push(d.player + (d.why === 'eliminated' ? ' (out)' : '')); });
        var msg = ['🚫 **No series left in ' + periodName_(getCtx(), fresh[0].periodId) + '.** Swap these starters: ' + SITE_URL + '#lineup'];
        order.forEach(function (o) { msg.push(o + ': ' + byOwner[o].join(', ')); });
        post_(msg.join('\n'), 'users', userIds_(fresh));
        fresh.forEach(function (d) { props.setProperty('dc:out:' + d.periodId + ':' + d.owner + ':' + d.player, now.toISOString()); });
      }

      // 2a. Waivers (commissioner rule 2026-12-14): claims only for 24 h after the Monday 12:00 a.m. ET handoff, then
      // free agency until the next lock. One post per period when claims close (Tuesday 12:00 a.m. ET).
      try { waiverPing_(getCtx(), props, now); } catch (e) { console.error(e); }

      // 2b. Pro-Am rule: any roster in Lineup Center with more than one AM player (say, after a waiver pickup).
      // Posted once per team per set of AM players, without @everyone; the commissioner fixes it in the sheet.
      try {
        tooManyAm_(getCtx()).forEach(function (x) {
          var k = 'dc:am:' + x.owner + ':' + x.players.slice().sort().join(',');
          if (props.getProperty(k)) return;
          post_('⚠️ **Roster check:** ' + x.owner + ' has ' + x.players.length + ' AM players (' + x.players.join(', ') +
            '). The league allows one AM spot per roster.', false);
          props.setProperty(k, now.toISOString());
        });
      } catch (e) { console.error(e); }

      // 3. Pro roster news: each Breaking Point move / Player Status entry once per rostered player.
      var news2 = rosterNews_(getCtx()) || [];
      var newNews = news2.filter(function (n) { return !props.getProperty('dc:rn:' + n.flag.id + ':' + n.owner + ':' + n.player); });
      if (newNews.length) {
        var nl = ['🚨 **Pro roster news**'];
        newNews.forEach(function (n) {
          nl.push('• ' + n.owner + ': ' + n.player + (n.starter ? ' (starter)' : ' (bench)') + ': ' + n.flag.label +
                  (n.flag.date ? ', ' + n.flag.date : '') + ' · ' + n.flag.source);
        });
        if (newNews.some(function (n) { return n.starter && n.flag.kind !== 'moved'; })) {
          var nx = nextLock_(getCtx());
          nl.push('Starters on this list may not play. Swap them before ' + (nx ? 'the next lock (' + nx + ')' : 'the next lock') + ': ' + SITE_URL + '#lineup');
          nl.push('Already locked? If they play no maps, the auto-sub rule covers it.');
        }
        if (typeof pushQueue_ === 'function') newNews.forEach(function(n){
          pushQueue_('roster',n.flag.id+':'+n.owner+':'+n.player,pushOwners_([n.owner]));
        });
        post_(nl.join('\n'), true, userIds_(newNews));
        newNews.forEach(function (n) { props.setProperty('dc:rn:' + n.flag.id + ':' + n.owner + ':' + n.player, now.toISOString()); });
      }
    }
  } finally { guard.releaseLock(); }
  // Push failures never block the existing Discord, trades, moves or stats paths.
  try { if (typeof pushFlush_ === 'function') pushFlush_(); } catch (e) { console.error('Push queue delivery failed.'); }
  try { if (typeof newAmPrimaryMonitorTick_ === 'function') newAmPrimaryMonitorTick_(); } catch(e) { console.error('CDL qualification monitor paused: '+e.message); }
  try { if (typeof newAmFaceitMonitorTick_ === 'function') newAmFaceitMonitorTick_(); } catch(e) { console.error('FACEIT monitor paused: '+e.message); }
  try { if (typeof newAmDiscoveryTick_ === 'function') newAmDiscoveryTick_(); } catch(e) { console.error('New AM discovery paused: '+e.message); }
}

// ── Data ───────────────────────────────────────────────────────────────────

// Static match list + Breaking Point (cached 20 min). The workbook is opened only when needed.
function context_() {
  var props = PropertiesService.getScriptProperties();
  var st = JSON.parse(UrlFetchApp.fetch(props.getProperty('STATIC_URL') || DEFAULT_STATIC_URL).getContentText());
  var bp = cachedBp_();  // Periods.gs: Breaking Point list, cached 10 minutes
  // Period of each match from Season Setup (event id + date window), not a hand-kept list.
  var periods = [];
  try { periods = seasonPeriods_(); } catch (e) { console.error(e); }
  var bpById = {};
  (bp || []).forEach(function (m) { m.periodId = periodForMatch_(periods, m.ev, m.start); bpById[m.id] = m; });

  // Every known match: {periodId, start, home, away, bpId, done, w, lnx}
  var matches = [], seen = {};
  (st.proSchedule || []).forEach(function (s) {
    var b = s.breakingPointMatch && bpById[s.breakingPointMatch];
    if (s.breakingPointMatch) seen[s.breakingPointMatch] = 1;
    matches.push({ periodId: s.periodId, start: new Date(b && b.start || s.start), home: (b && b.t1) || s.home || null,
                   away: (b && b.t2) || s.away || null, done: !!(b && b.w), w: b && b.w, lnx: b && b.lnx });
  });
  (bp || []).forEach(function (m) {
    if (!m.periodId || seen[m.id]) return;
    matches.push({ periodId: m.periodId, start: new Date(m.start), home: m.t1, away: m.t2, done: !!m.w, w: m.w, lnx: m.lnx });
  });
  var np = st.nextPeriod;
  if (np && np.id && np.firstMatch && !matches.some(function (m) { return m.periodId === np.id; })) {
    matches.push({ periodId: np.id, start: new Date(np.firstMatch), home: null, away: null, done: false });
  }
  matches = matches.filter(function (m) { return m.periodId && !isNaN(m.start); });
  return { st: st, periods: periods, bpOk: bp !== null && bp.length > 0, matches: matches, sheet: null };
}

// One lock per period: its first match. Rosters stay locked until the period ends, so a later weekend of the
// same period (e.g. Kickoff's second weekend) gets no reminder. If the earliest match we know of starts more than
// 3 days after the period's start date (Season Setup), the first weekend is missing from the list, so skip.
function locks_(ctx) {
  var by = {}, periods = {};
  (ctx.periods || []).forEach(function (p) { periods[p.id] = p; });
  Object.keys(ctx.st.periods || {}).forEach(function (k) { if (!periods[k]) periods[k] = ctx.st.periods[k]; });
  ctx.matches.forEach(function (m) { (by[m.periodId] = by[m.periodId] || []).push(m); });
  var out = [];
  Object.keys(by).forEach(function (p) {
    var m = by[p].sort(function (a, b) { return a.start - b.start; })[0];
    var startYmd = (periods[p] || {}).start;
    if (startYmd && Utilities.formatDate(m.start, 'America/New_York', 'yyyy-MM-dd') >
        Utilities.formatDate(new Date(new Date(startYmd + 'T12:00:00Z').getTime() + 3 * 86400000), 'UTC', 'yyyy-MM-dd')) return;
    out.push({ periodId: p, at: m.start, first: m.home && m.away ? m.home + ' vs ' + m.away : null });
  });
  return out.sort(function (a, b) { return a.at - b.at; });
}

function nextLock_(ctx) {
  ctx = ctx || context_();
  var now = new Date(), l = locks_(ctx).filter(function (x) { return x.at > now; })[0];
  return l ? periodName_(ctx, l.periodId) + ', ' + fmt_(l.at) : null;
}

// Lineup Center (A1:O60) and Matchup Center J:K (player → pro team). Read only.
function sheet_(ctx) {
  if (ctx.sheet) return ctx.sheet;
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var lc = ss.getSheetByName('Lineup Center').getRange('A1:O60').getDisplayValues();
  var mc = ss.getSheetByName('Matchup Center').getRange('J2:K200').getDisplayValues();
  var head = String(lc[1][0] || '').split('•');
  var ps = []; try { ps = readPlayerStatus_(ss); } catch (e) { console.error(e); }
  return (ctx.sheet = { lc: lc, mc: mc, ps: ps, periodId: (head[1] || '').trim(), label: (head[0] || '').trim() });
}

function periodName_(ctx, id) {
  try { var s = sheet_(ctx); if (s.periodId === id && s.label) return s.label; } catch (e) {}
  var row = (ctx.periods || []).filter(function (p) { return p.id === id; })[0]; if (row && row.name) return row.name;
  var np = ctx.st.nextPeriod; if (np && np.id === id && np.event) return np.event;
  return id;
}

// Starters (Lineup Center) whose pro team has no series left in the current period.
// Returns null when it can't tell (Breaking Point unreachable), [] when the period has nothing left at all.
function deadStarters_(ctx) {
  if (!ctx.bpOk) return null;
  var s = sheet_(ctx), periodId = s.periodId, now = new Date();
  var per = ctx.matches.filter(function (m) { return m.periodId === periodId; });
  var future = per.filter(function (m) { return !m.done && m.start > new Date(now.getTime() - 4 * 3600000); });
  if (!future.length) return [];                                   // period over: nobody has series left, no alarm
  var openSlots = future.some(function (m) { return !m.home || !m.away; });
  // Before a period's first match, Breaking Point often lists only the opening round, so a team missing from it may
  // still be seeded in later. Only call a team "not playing" once the period has started, or when every series the
  // event will have is already listed (static.json nextPeriod.proSeries).
  var np = ctx.st.nextPeriod || {}, started = per.some(function (m) { return m.start <= now; });
  var fullSlate = np.id === periodId && np.proSeries && per.filter(function (m) { return m.home && m.away; }).length >= np.proSeries;
  var status = function (pro) {
    var mine = per.filter(function (m) { return m.home === pro || m.away === pro; });
    if (future.some(function (m) { return !m.done && (m.home === pro || m.away === pro); })) return null;   // has a series
    var out = mine.some(function (m) { return m.done && !m.lnx && m.w !== (m.home === pro ? 1 : 2); });
    if (!out && mine.length && openSlots) return null;             // still alive, next bracket opponent not set yet
    if (!mine.length && !started && !fullSlate) return null;
    return mine.length ? 'eliminated' : 'not playing this period';
  };

  var res = [];
  starters_(s).forEach(function (x) {
    var why = status(x.pro);                                        // unknown team is already left out: say nothing rather than guess
    if (why) res.push({ periodId: periodId, owner: x.owner, player: x.player, pro: x.pro, why: why });
  });
  return res;
}

// Only a phone alert (no Discord post). The workbook is opened only when a match is close and someone is still unalerted.
var GAMEDAY_LEAD_MINUTES = 15;
function gameDayPush_(getCtx, props, now) {
  if (typeof pushQueue_ !== 'function' || pushSettings_(props).mode !== 'live') return;
  var ctx = getCtx();
  var close = ctx.matches.filter(function (m) {
    return !m.done && m.start.getTime() - now.getTime() <= GAMEDAY_LEAD_MINUTES * 60000 && now.getTime() - m.start.getTime() <= 3600000;
  });
  if (!close.length) return;
  var day = Utilities.formatDate(now, 'America/New_York', 'yyyy-MM-dd'), sent = {};
  try { sent = JSON.parse(props.getProperty('dc:gameday') || '{}'); } catch (e) {}
  if (sent.day !== day) sent = { day: day, owners: [] };
  if (sent.owners.length >= Object.keys(OWNER_NAMES).length) return;
  var s = sheet_(ctx), playing = {};
  close.forEach(function (m) { if (m.periodId === s.periodId) { playing[m.home] = true; playing[m.away] = true; } });
  var owners = pushOwners_(starters_(s).filter(function (x) { return playing[x.pro]; }).map(function (x) { return x.owner; }))
    .filter(function (id) { return sent.owners.indexOf(id) < 0; });
  if (!owners.length || !pushQueue_('gameDay', day + ':' + owners.join(','), owners)) return;
  sent.owners = sent.owners.concat(owners);
  props.setProperty('dc:gameday', JSON.stringify(sent));
}

// Each owner's 4 starters with their pro team, from Lineup Center. A player with no known pro team is left out.
function starters_(s) {
  var alias = function (v) { var t = String(v || '').trim(); return ({ nemensions: 'Nemi', tjhaly: 'Teej', tjhaley: 'Teej', scrappy: 'Scrap', deceives: 'Decieves' })[t.toLowerCase()] || t; };
  var pros = {}, res = [], rows = s.lc;
  s.mc.forEach(function (r) { if (r[0] && r[1]) pros[alias(r[0]).toLowerCase()] = String(r[1]).trim(); });
  for (var i = 0; i < rows.length; i++) {
    [0, 6].forEach(function (c) {
      if (!rows[i][c] || !/\(\s*\d+\s*[–-]\s*\d+/.test(rows[i][c + 2] || '')) return;
      var owner = String(rows[i][c]).trim();
      for (var j = i + 3; j < i + 7 && j < rows.length; j++) {
        var name = alias(rows[j][c + 3]), pro = name && pros[name.toLowerCase()];
        if (pro) res.push({ owner: owner, player: name, pro: pro });
      }
    });
  }
  return res;
}

// Every rostered player (Lineup Center: 4 starters + 2 bench per owner) whom their pro team benched, dropped or
// moved. Returns null when Breaking Point can't be reached and the Player Status tab is empty (can't tell).
function rosterNews_(ctx) {
  if (ctx.news !== undefined) return ctx.news;
  var s = sheet_(ctx), transfers = cachedTransfers_();
  if (transfers === null && !s.ps.length) return (ctx.news = null);
  var alias = function (v) { var t = String(v || '').trim(); return ({ nemensions: 'Nemi', tjhaly: 'Teej', tjhaley: 'Teej', scrappy: 'Scrap', deceives: 'Decieves' })[t.toLowerCase()] || t; };
  var pros = {};
  s.mc.forEach(function (r) { if (r[0] && r[1]) pros[alias(r[0]).toLowerCase()] = String(r[1]).trim(); });
  var res = [], rows = s.lc;
  for (var i = 0; i < rows.length; i++) {
    [0, 6].forEach(function (c) {
      if (!rows[i][c] || !/\(\s*\d+\s*[–-]\s*\d+/.test(rows[i][c + 2] || '')) return;
      var owner = String(rows[i][c]).trim();
      for (var j = i + 3; j < i + 9 && j < rows.length; j++) {
        var raw = String(rows[j][c + 3] || '').trim(); if (!raw) continue;
        var name = alias(raw), pro = pros[name.toLowerCase()] || null;
        // Try the canonical name, then the Lineup Center spelling (Player Status may use either).
        var flag = flagPlayer_(name, pro, transfers || [], s.ps) || (raw !== name ? flagPlayer_(raw, pro, transfers || [], s.ps) : null);
        if (flag) res.push({ owner: owner, player: name, pro: pro, starter: j < i + 7, flag: flag });
      }
    });
  }
  return (ctx.news = res);
}

// Discord user ids for the owners in a list (Script properties DISCORD_USER_<OWNER>), if set.
function userIds_(list) {
  var props = PropertiesService.getScriptProperties(), ids = [];
  (list || []).forEach(function (n) {
    var id = String(props.getProperty('DISCORD_USER_' + String(n.owner).toUpperCase()) || '').replace(/[<@!>]/g, '');
    if (/^\d+$/.test(id) && ids.indexOf(id) < 0) ids.push(id);
  });
  return ids;
}

// Lineup Center rosters (column B/H, the 6 rows under each team's header) with more than one AM player.
function tooManyAm_(ctx) {
  var am = amPlayers_(); if (!am) return [];
  var rows = sheet_(ctx).lc, out = [];
  for (var i = 0; i < rows.length; i++) {
    [0, 6].forEach(function (c) {
      if (!rows[i][c] || !/\(\s*\d+\s*[–-]\s*\d+/.test(rows[i][c + 2] || '')) return;
      var names = [];
      for (var j = i + 3; j < i + 9 && j < rows.length; j++) { var n = String(rows[j][c + 1] || '').trim(); if (n && am[key_(n)]) names.push(n); }
      if (names.length > 1) out.push({ owner: String(rows[i][c]).trim(), players: names });
    });
  }
  return out;
}

// ── Helpers ────────────────────────────────────────────────────────────────

// 12:00 a.m. ET on the Tuesday after a period's last day (yyyy-MM-dd): when waiver claims close.
function claimsClose_(endYmd) {
  var p = String(endYmd).split('-').map(Number), dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  var add = ((2 - dow + 7) % 7) || 7, t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + add, 5));
  return new Date(t.getTime() - Number(Utilities.formatDate(t, 'America/New_York', 'H')) * 3600000);
}

// Free agency ping: once claims close for the period now open in Lineup Center (sheet already handed off).
function waiverPing_(ctx, props, now) {
  var s = sheet_(ctx), ps = ctx.periods || [], i = -1;
  for (var k = 0; k < ps.length; k++) if (ps[k].id === s.periodId) { i = k; break; }
  if (i < 1 || !ps[i - 1].end || String(s.lc[4][0] || '').indexOf('🔒') === 0) return;
  var close = claimsClose_(ps[i - 1].end), key = 'dc:fa:' + s.periodId;
  if (now < close || now.getTime() - close.getTime() > FA_PING_HOURS * 3600000 || props.getProperty(key)) return;
  var nx = nextLock_(ctx);
  if (typeof pushQueue_ === 'function') pushQueue_('fa',key,null);
  post_('✅ **Waiver claims are closed** and run in waiver order. **Free agency is open' + (nx ? ' until ' + nx : ' until the next lock') +
        '**: add unclaimed players with no waiver spot. Players dropped now sit on waivers 24h. ' + WAIVER_FORM_URL, true);
  props.setProperty(key, now.toISOString());
}

function fmt_(d) { return Utilities.formatDate(d, 'America/New_York', "EEE MMM d, h:mm a") + ' ET'; }

function post_(text, ping, userIds) {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('DISCORD_WEBHOOK');
  if (!url) throw new Error('Add the DISCORD_WEBHOOK script property first.');
  var m = String(props.getProperty('DISCORD_MENTION') || '@everyone').trim(), allowed = { parse: [] }, tag = '';
  if (ping && ping !== 'users' && m.toLowerCase() !== 'none') {   // ping 'users': only the listed owners
    if (m === '@everyone' || m === '@here') { tag = m; allowed = { parse: ['everyone'] }; }
    else if (/^\d+$/.test(m.replace(/[<@&>]/g, ''))) { var id = m.replace(/[<@&>]/g, ''); tag = '<@&' + id + '>'; allowed = { roles: [id] }; }
  }
  if (ping && userIds && userIds.length) {
    tag = (tag ? tag + ' ' : '') + userIds.map(function (u) { return '<@' + u + '>'; }).join(' ');
    allowed.users = userIds;
  }
  var content = ((tag ? tag + ' ' : '') + text).slice(0, 1990);
  var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ content: content, allowed_mentions: allowed, username: 'FGBF' }) });
  if (res.getResponseCode() >= 300) throw new Error('Discord said ' + res.getResponseCode() + ': ' + res.getContentText());
}

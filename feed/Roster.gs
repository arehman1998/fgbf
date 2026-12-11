/**
 * Pro roster news (commissioner asked, 2026-12-11): spot fantasy-rostered players whom their pro team has
 * benched, dropped or moved, so owners hear about it before lineups lock.
 *
 * Source 1, automatic: Breaking Point's public player-transfer list (the data behind
 * breakingpoint.gg/cdl/player-transfers). Each move says the new role: Player, Benched, Substitute,
 * Free Agent, Restricted Free Agent. It covers CDL teams well; Pro-Am teams (Gentle Pink, OMiT, …) are not tracked.
 * Source 2, optional: a workbook tab named "Player Status" (Player | Status | Note | Updated), filled by the
 * commissioner. It wins over Breaking Point. Status "Active" clears a Breaking Point flag. If the tab doesn't
 * exist, nothing happens.
 *
 * This file only reads. It never edits rosters or lineups: the sheet and the scorer still decide who starts and
 * who scores (including the auto-sub rule). Used by Code.gs (feed) and Discord.gs (pings).
 *
 * Script property (optional): TRANSFERS_SINCE = yyyy-mm-dd. Moves before this date are ignored (they are already
 * reflected in the drafted rosters). Default 2026-12-01.
 */

var TRANSFERS_SINCE_DEFAULT = '2026-12-01';
// Sheet name (lowercase) → Breaking Point tag (lowercase), where they differ.
var BP_TAGS = { nemi: 'nemensions', nemensions: 'nemensions', teej: 'tjhaly', tjhaly: 'tjhaly', tjhaley: 'tjhaly', owake: 'owakening' };

function transfersSince_() {
  var v = PropertiesService.getScriptProperties().getProperty('TRANSFERS_SINCE');
  return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : TRANSFERS_SINCE_DEFAULT;
}

// Breaking Point moves on or after TRANSFERS_SINCE, newest first, compact. null if Breaking Point can't be reached.
function fetchTransfers() {
  var since = transfersSince_();
  // Ask from two weeks earlier, then keep moves whose date OR the day Breaking Point logged them is on/after "since"
  // (a move can be logged late with an earlier effective date).
  var from = new Date(new Date(since + 'T00:00:00Z').getTime() - 14 * 86400000).toISOString();
  var out = [], cursor = null;
  try {
    for (var page = 0; page < 4; page++) {
      var json = { limit: 50, searchTerm: '', startDate: from, endDate: '' };
      if (cursor) json.cursor = cursor;
      var url = 'https://breakingpoint.gg/api/trpc/playerTransfers.fetchTransfers?batch=1&input=' + encodeURIComponent(JSON.stringify({ '0': { json: json } }));
      var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) return out.length ? out : null;
      var d = JSON.parse(res.getContentText())[0].result.data.json;
      (d.data || []).forEach(function (t) {
        out.push({ id: t.id, tag: (t.player || {}).tag || '', date: t.start_date || '', logged: String(t.created_at || '').slice(0, 10),
          from: (t.teamFrom || {}).name || null, to: (t.teamTo || {}).name || null,
          roleFrom: (t.roleFrom || {}).role || null, roleTo: (t.roleTo || {}).role || null });
      });
      cursor = d.nextCursor; if (!cursor) break;
    }
  } catch (e) { console.error(e); return out.length ? out : null; }
  return out.filter(function (t) { return t.date >= since || t.logged >= since; });
}

// Breaking Point transfers, cached 20 minutes (Discord checks every 30, the feed re-reads every 2).
function cachedTransfers_() {
  var c = CacheService.getScriptCache(), hit = c.get('bp:transfers');
  if (hit) return JSON.parse(hit);
  var t = fetchTransfers();
  if (t) try { c.put('bp:transfers', JSON.stringify(t), 1200); } catch (e) {}
  return t;
}

// The commissioner's "Player Status" tab, if it exists: [[player, status, note, updated], …]. Read only.
function readPlayerStatus_(ss) {
  var sh = ss.getSheetByName('Player Status'); if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 200), 4).getDisplayValues().filter(function (r) { return r[0] && r[1]; });
}

/**
 * Flag one player. Same rules as the site's js/flags.js; keep them in step.
 *   name: the sheet's name for the player; pro: their pro team per Matchup Center (may be null).
 * Returns null (nothing to say) or { kind: benched|dropped|sub|moved|out, label, date, source, id }.
 */
function flagPlayer_(name, pro, transfers, manual) {
  var k = String(name || '').trim().toLowerCase(); if (!k) return null;
  var m = (manual || []).filter(function (r) { return String(r[0]).trim().toLowerCase() === k; })[0];
  if (m) {
    var st = String(m[1]).trim().toLowerCase();
    if (st === 'active') return null;
    var kind = /bench/.test(st) ? 'benched' : /drop|released|free/.test(st) ? 'dropped' : /sub/.test(st) ? 'sub' : 'out';
    var word = { benched: 'Benched', dropped: 'Dropped', sub: 'Substitute', out: String(m[1]).trim() }[kind];
    return { kind: kind, label: word + (m[2] ? ': ' + String(m[2]).trim() : ''), date: String(m[3] || '').trim(), source: 'Commissioner',
             id: 'm:' + k + ':' + st + ':' + String(m[3] || '').trim() };
  }
  var tag = BP_TAGS[k] || k;
  // Newest move for this player: latest effective date, then the one Breaking Point logged last.
  var t = (transfers || []).filter(function (x) { return String(x.tag).toLowerCase() === tag; })
    .sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.id || 0) - (a.id || 0); })[0];
  if (!t) return null;
  var role = String(t.roleTo || '').toLowerCase();
  if (role === 'player') {
    if (!t.to || !pro || t.to === pro) return null;               // signed (back) with the team the sheet already has
    return { kind: 'moved', label: 'Moved to ' + t.to, date: t.date, source: 'Breaking Point', id: 'bp:' + t.id };
  }
  if (role === 'benched') return { kind: 'benched', label: 'Benched by ' + (t.to || t.from || pro || 'their team'), date: t.date, source: 'Breaking Point', id: 'bp:' + t.id };
  if (role === 'substitute') return { kind: 'sub', label: 'Substitute' + (t.to ? ' at ' + t.to : ''), date: t.date, source: 'Breaking Point', id: 'bp:' + t.id };
  return { kind: 'dropped', label: (t.from ? 'Dropped by ' + t.from : 'Dropped') + ' (' + (t.roleTo || 'free agent').toLowerCase() + ')',
           date: t.date, source: 'Breaking Point', id: 'bp:' + t.id };
}

// Logs what would be flagged right now for every rostered player (run from the editor).
function previewRosterNews() {
  var ctx = context_();
  console.log(JSON.stringify(rosterNews_(ctx), null, 1));
}

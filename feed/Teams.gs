/**
 * Team logo and name, chosen by each owner (commissioner approved, 2026-12-24).
 *
 * Display only: scripts, the workbook, scores and Discord keep using the owner
 * names. Every change goes through doPost after the owner PIN / session check
 * (Lineups.gs). Each team is one script property, TEAM_LOOK_<ID>; TEAM_LOOK_REV
 * goes into the public feed so pages know when to fetch ?looks=1 again.
 *
 * logo: '' = the site's default, 'g:<name>' = a gallery picture in logos/gallery/,
 * or a small JPEG/PNG data URL the page has already shrunk.
 *
 * Actions:
 *   team_save   {team, session, name, logo?}   (no logo = keep the current one)
 *   team_reset  {team, session, target}        (own team, or any team for the commissioner)
 */
var TEAM_COMMISSIONER = 'ar';
var TEAM_NAME_MAX = 20;
var TEAM_LOGO_MAX = 8500;   // a script property holds 9 KB

function handleTeam(req) {
  var team = String(req.team || '').toLowerCase();
  var bad = checkOwnerCredential_(team, req);
  if (bad) return { ok: false, error: bad };
  if (req.action !== 'team_save' && req.action !== 'team_reset') return { ok: false, error: 'Unknown team request.' };

  var guard = LockService.getUserLock();
  if (!ownerLock_(guard, req.action)) return { ok: false, error: 'League busy. Nothing was saved. Try again.' };
  try {
    var props = PropertiesService.getScriptProperties();
    if (req.action === 'team_reset') {
      var target = String(req.target || team).toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(OWNER_NAMES, target)) return { ok: false, error: 'Unknown team.' };
      if (target !== team && team !== TEAM_COMMISSIONER) return { ok: false, error: 'Only the commissioner can reset another team.' };
      props.deleteProperty(teamKey_(target));
      return teamSaved_(props, 'Back to the default.');
    }
    var looks = teamLooks_(props), mine = looks[team] || {};
    var name = String(req.name || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').replace(/\s+/g, ' ').trim();
    if (name && (name.length < 2 || name.length > TEAM_NAME_MAX)) return { ok: false, error: 'Use 2 to ' + TEAM_NAME_MAX + ' characters for the name.' };
    var taken = name && Object.keys(OWNER_NAMES).some(function(id) {
      if (id === team) return false;
      var other = [OWNER_NAMES[id], (looks[id] || {}).name || ''];
      return other.some(function(n) { return n.toLowerCase() === name.toLowerCase(); });
    });
    if (taken) return { ok: false, error: 'Another team already uses that name.' };
    var logo = req.logo === undefined ? mine.logo || '' : String(req.logo);
    if (logo && !/^g:[a-z]{1,20}$/.test(logo) && !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/]+={0,2}$/.test(logo))
      return { ok: false, error: 'That picture could not be read. Try another.' };
    if (logo.length > TEAM_LOGO_MAX) return { ok: false, error: 'That picture is too large. Try another.' };
    if (name || logo) props.setProperty(teamKey_(team), JSON.stringify({ name: name, logo: logo }));
    else props.deleteProperty(teamKey_(team));
    return teamSaved_(props, 'Saved.');
  } finally { guard.releaseLock(); }
}

function teamKey_(id) { return 'TEAM_LOOK_' + id.toUpperCase(); }

function teamLooks_(props) {
  var out = {};
  Object.keys(OWNER_NAMES).forEach(function(id) {
    try { var v = JSON.parse(props.getProperty(teamKey_(id)) || 'null'); if (v) out[id] = v; } catch (e) {}
  });
  return out;
}

function teamSaved_(props, msg) {
  var rev = Date.now();
  props.setProperty('TEAM_LOOK_REV', String(rev));
  try { CacheService.getScriptCache().remove('raw:at'); } catch (e) {}   // the next feed request re-reads
  return { ok: true, msg: msg, view: { rev: rev, looks: teamLooks_(props) } };
}

// Public: names and logos only.
function publicTeamLooks_() {
  var props = PropertiesService.getScriptProperties();
  return { ok: true, rev: Number(props.getProperty('TEAM_LOOK_REV') || 0), looks: teamLooks_(props) };
}

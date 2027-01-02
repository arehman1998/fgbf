// Site settings. Change these here, never inside components.
window.FGBF_CONFIG = {
  leagueName: "FGBF 2027",
  // Live feed: the Apps Script web app URL (ends in /exec). It serves only league-facing fields, never the workbook itself.
  // Leave empty to show the frozen snapshot below with a "Snapshot, not live" banner.
  feedUrl: "https://script.google.com/macros/s/AKfycbyY0WFZWy4GlxCSs80XdxJ9luSMgNGgwfz2Lj9YdvX22mrANVcBR8lFtKKfOU32JhRtlw/exec",
  // Owner lineup form: the same Apps Script web app (its doPost, in feed/Lineups.gs). Empty hides the form.
  lineupUrl: "https://script.google.com/macros/s/AKfycbyY0WFZWy4GlxCSs80XdxJ9luSMgNGgwfz2Lj9YdvX22mrANVcBR8lFtKKfOU32JhRtlw/exec",
  snapshotUrl: "data/sample.json",
  // Things the workbook doesn't hold: crest colours, exact match times, period dates.
  staticUrl: "data/static.json",
  // Past seasons (champions, final standings, all-time records, lifetime head-to-head): typed from what the commissioner gives.
  historyUrl: "data/history.json",
  // Owner names used on the Draft tab that differ from the league's owner names (lowercase → team id).
  // "Han" holds Roho's slot: every pick in that column (Mercules, Abezy, Drazah, Envoy, Owake, Gwinn) is on Roho's roster.
  draftOwners: { han: "roho" },
  // How often an open page checks the feed for new scores (seconds). The page also checks whenever it comes back to the
  // screen. The feed answers at once with its kept copy and re-reads the sheet when that copy is over a minute old.
  refreshSeconds: 60,
  // Fantasy team names and owner display names, keyed by team id. Owners without an entry show their short name.
  teamNames: {
    ar: { name: "ClaudAR", ownerName: "Abdul Rehman", logo: "logos/teams/ar.jpg" },
    ilya: { name: "GLAM", ownerName: "Ilya", logo: "logos/teams/ilya.jpg" },
    shah: { logo: "logos/teams/shah.jpg" },
    // Default pictures until the owner picks their own (Team > Edit logo & name, feed/Teams.gs).
    chin: { logo: "logos/gallery/bolt.svg" },
    huq: { logo: "logos/gallery/crown.svg" },
    lij: { logo: "logos/gallery/flame.svg" },
    roho: { logo: "logos/gallery/shield.svg" },
    tan: { logo: "logos/gallery/wing.svg" }
  },
  // Same player under two names in different sheet tabs → the name the scoring tabs use. Lowercase keys.
  playerAliases: { nemensions: "Nemi", tjhaly: "Teej", tjhaley: "Teej", scrappy: "Scrap", deceives: "Decieves" },
  // Sheet player name → Breaking Point tag, where they differ (for pro roster news). Lowercase both sides.
  bpTags: { nemi: "nemensions", nemensions: "nemensions", teej: "tjhaly", tjhaly: "tjhaly", tjhaley: "tjhaly", owake: "owakening" },
  // Period tab id → event name (Season Setup column A). Unlisted ids fall back to the feed's label.
  periodNames: { "min1.1": "Kickoff Pro-Am", "min1.2": "Minor 1" },
  // Opponent codes used in the scoring tabs → pro team (for the team's logo).
  proCodes: { FV: "FaZe Vegas", LAT: "Los Angeles Thieves", TX: "OpTic Texas", C9NY: "Cloud9 New York", M8: "Paris Gentle Mates",
    TOR: "Toronto KOI", HOU: "Houston Empire", M80: "M80 Boston", CAR: "Carolina Royal Ravens", VAN: "Vancouver Surge",
    MIA: "Miami Heretics", RYD: "Riyadh Falcons", HUNT: "Huntsmen", OMTB: "OMiT Brooklyn", GP: "Gentle Pink", M8G: "Gentle Green" },
  // Waiver Claims & Pickups button: true opens the site's Moves tab (feed/Moves.gs), false opens the old Google Form below.
  movesOn: true,
  // League Discord invite link (https://discord.gg/...). Empty hides the Discord button next to Waiver Claims & Pickups.
  discordUrl: "https://discord.gg/mdhmX47kX",
  waiverFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdEJeuL7N28hD7y1DkRXkGt2NRun-xk6cdEVprTL2dB3OFyYg/viewform",
  // Christmas look (snow, lights, red and green). Switches itself off at the end time; set on: false to turn it off sooner.
  christmas: { on: false, until: "2027-01-02T00:00:00-05:00" },
  // How each mode's points are worked out, as written in the scoring tabs' own formulas (read Dec 15, 2026; Hijack changed
  // Dec 13). Shown on the player panel and the How Scoring Works page to explain the sheet's numbers; the site never uses
  // them to work out a score. If the sheet's formulas change, change these to match.
  // k, d, o = points per kill, per death (taken away) and per objective unit; per = what the sheet divides the mode total by;
  // avg = Kickoff's average per map under today's formulas (Dec 13 balance check), for scale only.
  scoring: {
    HP:  { name: "Hardpoint", k: 2, d: 1, o: 0.1, obj: "Hill time", objUnit: "seconds of hill time", objShort: "Hill", per: "map", avg: 28.6 },
    SND: { name: "Search and Destroy", k: 40, d: 10, o: 25, obj: "Plants + defuses", objUnit: "plant or defuse", objShort: "Obj", per: "round", avg: 23.0 },
    HJ:  { name: "Hijack", k: 1.5, d: 0.9, o: 0.1, obj: "Data", objUnit: "data", objShort: "Data", per: "map", avg: 21.0 }
  },
  timeZone: "America/New_York",
  // Role colours match the workbook's Lineup Center: blue = AR/Flex, green = SMG.
  // Installed-app name, short name ("FGBF"), icons and bar colour (#000000) live in manifest.webmanifest and index.html: keep them in step with these.
  colors: { arFlex: "#1e5ec1", smg: "#147c3d", accent: "#ff5a1f" }
};

// Preview of the new backend (js/backend.js): only when the address has ?backend=1. Nobody else sees any change.
// The key is Supabase's public one; the database rules decide what each signed-in owner can see and change.
if (new URLSearchParams(location.search).get("backend") === "1") {
  const url = "https://zjtedgqdhfzacrcpfaap.supabase.co";
  // Add &league=test for the Test league. Each league goes by its fixed id, never its name: names are not unique.
  const site = new URLSearchParams(location.search).get("league") === "test" ? "test" : "main";
  const leagues = { main: "d8140f55-9051-4197-85b6-db48f176c72d", test: "717d031e-3e80-48d9-ab6d-4a291a4fdab8" };
  Object.assign(window.FGBF_CONFIG, {
    backend: { url, key: "sb_publishable_6OwKiHLvd2Ryjw-EnZWl1g_mb1pgDGw", site, league: leagues[site] },
    feedUrl: url + "/functions/v1/feed" + (site === "test" ? "/test" : ""), lineupUrl: "https://backend.invalid/owner",
    // The trade analyzer's estimate is still worked out by the league script, from its copy of the rosters. FGBF only.
    tradeUrl: site === "main" ? window.FGBF_CONFIG.feedUrl : ""
  });
}

// New look preview (css/look.css): ?look=new turns it on for this browser, ?look=old turns it off again. It is
// remembered so the installed app can show it too. Without it nothing on the site changes.
(() => {
  const asked = new URLSearchParams(location.search).get("look");
  let saved = null;
  try {
    if (asked === "new") localStorage.setItem("fgbf-look", "new");
    if (asked === "old") localStorage.removeItem("fgbf-look");
    saved = localStorage.getItem("fgbf-look");
  } catch (e) {}   // storage blocked: the address alone decides
  if (asked === "old" || (asked !== "new" && saved !== "new")) return;
  document.documentElement.classList.add("look-new");
  const css = document.createElement("link");
  // Not "?v=": the open-tab update check in app.js compares those with index.html, which doesn't list this file.
  css.rel = "stylesheet"; css.href = "css/look.css?look=20";
  document.head.appendChild(css);
  const strip = document.createElement("div"), off = document.createElement("button");
  strip.id = "look-strip"; strip.textContent = "New look preview";
  off.type = "button"; off.textContent = "Back to the current look";
  off.addEventListener("click", () => { const u = new URL(location.href); u.searchParams.set("look", "old"); location.replace(u); });
  strip.appendChild(off);
  document.body.prepend(strip);
})();

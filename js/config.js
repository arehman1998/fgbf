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
  // How often an open page checks the feed for new scores (seconds). The feed itself re-reads the sheet at most once a minute.
  refreshSeconds: 120,
  // Fantasy team names and owner display names, keyed by team id. Owners without an entry show their short name.
  teamNames: { ar: { name: "ClaudAR", ownerName: "Abdul Rehman", logo: "logos/teams/ar.jpg" } },
  // Same player under two names in different sheet tabs → the name the scoring tabs use. Lowercase keys.
  playerAliases: { nemensions: "Nemi", tjhaly: "Teej", tjhaley: "Teej", scrappy: "Scrap", deceives: "Decieves" },
  waiverFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdEJeuL7N28hD7y1DkRXkGt2NRun-xk6cdEVprTL2dB3OFyYg/viewform",
  timeZone: "America/New_York",
  // Role colours match the workbook's Lineup Center: blue = AR/Flex, green = SMG.
  colors: { arFlex: "#1e5ec1", smg: "#147c3d", accent: "#ff5a1f" }
};

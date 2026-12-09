// Site settings. Change these here, never inside components.
window.FGBF_CONFIG = {
  leagueName: "FGBF 2027",
  // Sample now. Later: a published read-only feed (Apps Script JSON or published sheet), never the main workbook.
  feedUrl: "data/sample.json",
  // true while feedUrl is a frozen snapshot: shows a "Snapshot, not live" banner. Set false once the live feed is on.
  snapshot: true,
  waiverFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdEJeuL7N28hD7y1DkRXkGt2NRun-xk6cdEVprTL2dB3OFyYg/viewform",
  timeZone: "America/New_York",
  // Role colours match the workbook's Lineup Center: blue = AR/Flex, green = SMG.
  colors: { arFlex: "#1e5ec1", smg: "#147c3d", accent: "#ff5a1f" }
};

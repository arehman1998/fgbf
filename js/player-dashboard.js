// Read-only player analytics. Official fantasy scores remain in the sheet/feed.
// A K/D is a ratio of summed kills and deaths, not the mean of map/period ratios.
(function (root) {
  "use strict";
  const finite = Number.isFinite;
  const modeKey = mode => ({CTRL:"CTL",HJK:"HJ",HIJACK:"HJ","S&D":"SND"})[String(mode || "").toUpperCase()] || String(mode || "").toUpperCase();
  const empty = () => ({ maps:0, kills:0, deaths:0, paired:0, objectives:0, objectiveMaps:0, mapPoints:0, scoredMaps:0, rounds:0, roundKills:0, roundDeaths:0, roundMaps:0 });
  function addMap(out, map, mode) {
    if (!Array.isArray(map) || (!finite(map[1]) && !finite(map[2]))) return;
    out.maps++;
    if (finite(map[1]) && finite(map[2])) {
      out.kills += map[1]; out.deaths += map[2]; out.paired++;
      if (mode === "SND" && finite(map[5]) && map[5] > 0) {
        out.rounds += map[5]; out.roundKills += map[1]; out.roundDeaths += map[2]; out.roundMaps++;
      }
    }
    if (finite(map[4])) { out.mapPoints += map[4]; out.scoredMaps++; }
    if (finite(map[3])) { out.objectives += map[3]; out.objectiveMaps++; }
  }
  function summarize(entries) {
    const total = empty(), by = new Map(), seen = new Set();
    for (const {id, breakdown} of entries || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      for (const mode of breakdown?.modes || []) {
        const key = modeKey(mode.mode);
        if (!key) continue;
        if (!by.has(key)) by.set(key, empty());
        for (const map of mode.maps || []) {
          addMap(by.get(key), map, key);
          addMap(total, map, key);
        }
      }
    }
    const finish = v => ({...v, kd: v.paired && v.deaths > 0 ? v.kills/v.deaths : null,
      killsAvg:v.paired ? v.kills/v.paired : null, deathsAvg:v.paired ? v.deaths/v.paired : null,
      objAvg:v.objectiveMaps ? v.objectives/v.objectiveMaps : null,
      pointsAvg:v.scoredMaps ? v.mapPoints/v.scoredMaps : null,
      killsPerRound:v.rounds ? v.roundKills/v.rounds : null, deathsPerRound:v.rounds ? v.roundDeaths/v.rounds : null});
    const order = ["HP","SND","HJ","CTL"];
    return {overall:finish(total), modes:[...by].filter(([,v])=>v.maps).sort(([a],[b])=>(order.indexOf(a)<0?99:order.indexOf(a))-(order.indexOf(b)<0?99:order.indexOf(b))).map(([mode,v])=>({mode,...finish(v)}))};
  }
  function seriesSummary(series) {
    const rows = (series || []).filter(r => r.periodId && finite(r.score));
    const avg = a => a.length ? a.reduce((sum,r)=>sum+r.score,0)/a.length : null;
    return { count:rows.length, avg:avg(rows), last5:avg(rows.slice(-5)),
      best:rows.length ? rows.reduce((a,b)=>b.score>a.score?b:a) : null };
  }
  function rank(value, values) {
    const scored = values.filter(finite);
    return finite(value) && scored.length ? {position:1+scored.filter(v=>v>value).length, count:scored.length} : null;
  }
  root.FGBF_PLAYER_DASHBOARD = {summarize,seriesSummary,rank};
})(typeof window !== "undefined" ? window : globalThis);

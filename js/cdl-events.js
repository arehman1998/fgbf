// CDL points standings and finished series for the Event scoreboard.
window.FGBF_CDL = (() => {
  const source = "https://callofdutyleague.com/en-us/standings";
  const teamKey = name => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const day = 24 * 60 * 60 * 1000;
  const retry = 15 * 60 * 1000;
  const cached = new Map();
  const seed = [
    ["FaZe Vegas",1,30], ["Paris Gentle Mates",2,25], ["Toronto KOI",3,20], ["OpTic Texas",4,15],
    ["Houston Empire",5,10], ["M80 Boston",6,10], ["Los Angeles Thieves",7,5], ["Vancouver Surge",8,5],
    ["Riyadh Falcons",9,0], ["Cloud9 New York",10,0], ["Miami Heretics",17,0], ["Carolina Royal Ravens",19,0]
  ]; // Official regular-season standings, checked December 16, 2026.

  // Finished Breaking Point event 1245, retained after the 60-match live window rolls over.
  const kickoff = [
    ["358238","2026-12-04T19:00:00+00:00","Houston Empire","Miami Heretics",3,2,1],
    ["358237","2026-12-04T19:00:00+00:00","Huntsmen","Paris Gentle Mates",1,3,2],
    ["358239","2026-12-04T20:30:00+00:00","Gentle Pink","Toronto KOI",0,3,2],
    ["358240","2026-12-04T20:30:00+00:00","M80 Boston","Cloud9 New York",1,3,2],
    ["358242","2026-12-04T22:00:00+00:00","Vancouver Surge","Riyadh Falcons",0,3,2],
    ["358241","2026-12-04T22:00:00+00:00","OMiT Brooklyn","OpTic Texas",0,3,2],
    ["358243","2026-12-04T23:30:00+00:00","Gentle Green","FaZe Vegas",1,3,2],
    ["358244","2026-12-04T23:30:00+00:00","Carolina Royal Ravens","Los Angeles Thieves",0,3,2],
    ["358246","2026-12-05T19:00:00+00:00","Huntsmen","Miami Heretics",3,1,1],
    ["358245","2026-12-05T19:00:00+00:00","Paris Gentle Mates","Houston Empire",1,3,2],
    ["358248","2026-12-05T20:30:00+00:00","Gentle Pink","M80 Boston",0,3,2],
    ["358247","2026-12-05T20:30:00+00:00","Toronto KOI","Cloud9 New York",3,1,1],
    ["358250","2026-12-05T22:00:00+00:00","OMiT Brooklyn","Vancouver Surge",2,3,2],
    ["358249","2026-12-05T22:00:00+00:00","OpTic Texas","Riyadh Falcons",3,1,1],
    ["358252","2026-12-05T23:30:00+00:00","Gentle Green","Carolina Royal Ravens",3,2,1],
    ["358251","2026-12-05T23:30:00+00:00","FaZe Vegas","Los Angeles Thieves",3,2,1],
    ["358253","2026-12-06T19:00:00+00:00","Paris Gentle Mates","Huntsmen",3,0,1],
    ["358254","2026-12-06T20:30:00+00:00","Cloud9 New York","M80 Boston",2,3,2],
    ["358255","2026-12-06T22:00:00+00:00","Riyadh Falcons","Vancouver Surge",2,3,2],
    ["358256","2026-12-06T23:30:00+00:00","Los Angeles Thieves","Gentle Green",3,0,1],
    ["358257","2026-12-11T19:00:00+00:00","Toronto KOI","Paris Gentle Mates",3,0,1],
    ["358258","2026-12-11T20:30:00+00:00","FaZe Vegas","Vancouver Surge",3,0,1],
    ["358259","2026-12-11T22:00:00+00:00","Houston Empire","M80 Boston",0,3,2],
    ["358260","2026-12-11T23:30:00+00:00","OpTic Texas","Los Angeles Thieves",3,1,1],
    ["358261","2026-12-12T01:00:00+00:00","Houston Empire","Vancouver Surge",3,1,1],
    ["358262","2026-12-12T19:00:00+00:00","Paris Gentle Mates","Los Angeles Thieves",3,1,1],
    ["358263","2026-12-12T20:30:00+00:00","M80 Boston","FaZe Vegas",0,3,2],
    ["358264","2026-12-12T22:00:00+00:00","Toronto KOI","OpTic Texas",3,2,1],
    ["358265","2026-12-12T23:30:00+00:00","M80 Boston","Paris Gentle Mates",0,3,2],
    ["358266","2026-12-13T01:00:00+00:00","OpTic Texas","Houston Empire",3,1,1],
    ["358268","2026-12-13T19:00:00+00:00","Paris Gentle Mates","OpTic Texas",3,1,1],
    ["358267","2026-12-13T20:30:00+00:00","FaZe Vegas","Toronto KOI",3,1,1],
    ["358269","2026-12-13T22:00:00+00:00","Toronto KOI","Paris Gentle Mates",2,3,2],
    ["358270","2026-12-14T00:30:00+00:00","FaZe Vegas","Paris Gentle Mates",4,1,1]
  ].map(([id,start,t1,t2,s1,s2,w]) => ({id,start,t1,t2,s1,s2,w,periodId:"min1.1"}));

  function standingsRows(html, season) {
    const payload = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
    const blocks = JSON.parse(payload).props.pageProps.blocks;
    const seasons = blocks.flatMap(block => block.cdlContainerBlockList?.items || []);
    const regular = seasons.find(item => item.key === String(season))?.blocks
      ?.flatMap(block => block.tabs?.tabs || []).find(tab => tab.title === "Regular Season");
    const rows = regular?.blocks?.find(block => block.cdlProStandings)?.cdlProStandings.standings;
    if (!rows?.length) throw new Error("Official CDL standings unavailable");
    const result = rows.map(({teamCard,standing}) => [teamCard?.name,standing?.rank,standing?.cdlPoints]);
    if (!validRows(result)) throw new Error("Incomplete CDL standings");
    return result;
  }

  function validRows(rows) {
    return Array.isArray(rows) && rows.length >= 12 && new Set(rows.map(r => teamKey(r?.[0]))).size === rows.length &&
      rows.every(row => Array.isArray(row) && typeof row[0] === "string" && row[0].trim() && Number.isInteger(row[1]) && Number.isFinite(row[2]));
  }

  function snapshot(season) {
    const key = `fgbf-cdl-standings-${season}`;
    if (!cached.has(key)) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
      cached.set(key, {key, checkedAt: validRows(saved?.rows) ? saved.checkedAt : 0,
        rows: validRows(saved?.rows) ? saved.rows : String(season) === "2027" ? seed : [], nextAttempt: 0});
    }
    return cached.get(key);
  }

  const standings = season => new Map(snapshot(season).rows.map(([name,rank,points]) => [teamKey(name), {rank,points}]));

  async function refresh(season, onChange) {
    const state = snapshot(season);
    const now = Date.now();
    if (now < state.nextAttempt || now - state.checkedAt < day) return;
    state.nextAttempt = now + retry;
    try {
      const response = await fetch(source, {cache:"no-cache", signal:AbortSignal.timeout(8000)});
      if (!response.ok) return;
      const rows = standingsRows(await response.text(), season);
      const changed = JSON.stringify(rows) !== JSON.stringify(state.rows);
      state.rows = rows;
      state.checkedAt = Date.now();
      try { localStorage.setItem(state.key, JSON.stringify({rows, checkedAt:state.checkedAt})); } catch {}
      if (changed) onChange();
    } catch {} // Keep the last complete standings and retry while the scoreboard is open.
  }

  function compareTeams(a, b, table) {
    const left = table.get(teamKey(a)), right = table.get(teamKey(b));
    if (left && right) return right.points - left.points || left.rank - right.rank;
    if (left || right) return left ? -1 : 1;
    return a && b ? a.localeCompare(b) : Number(!a) - Number(!b);
  }

  function resultsFor(data, periodId) {
    const live = (data.eventResults || data.bp || []).filter(m => m.periodId === periodId && (m.w === 1 || m.w === 2));
    const archive = periodId === "min1.1" ? kickoff : [];
    return [...new Map([...archive, ...live].map(match => [String(match.id), match])).values()]
      .sort((a,b) => Date.parse(a.start) - Date.parse(b.start));
  }

  function eventTeam(player, current, end, transfers, canonName) {
    if (!end) return current;
    const date = t => String(t.date || t.logged || "").slice(0,10);
    const next = (transfers || []).filter(t => t.from && date(t) > end && String(canonName(t.tag) || "").toLowerCase() === player)
      .sort((a,b) => date(a).localeCompare(date(b)))[0];
    return next?.from || current;
  }

  function playerSeries(saved, breakdown, club, results, oppName) {
    const maps = new Map();
    for (const mode of breakdown?.modes || []) for (const map of mode.maps || []) {
      const opp = oppName(map[0]);
      if (opp && map[6] != null) maps.set(map[6], {opp});
    }
    const archived = [...maps].sort(([a],[b]) => (a === "Final" ? Infinity : a) - (b === "Final" ? Infinity : b)).map(([,series]) => series);
    const series = saved?.length >= archived.length ? saved : archived;
    const played = (series || []).map(x => ({...x, opp:oppName(x.opp) || x.opp}));
    const own = teamKey(club);
    const byOpponent = new Map();
    for (const match of results) {
      const side = teamKey(match.t1) === own ? 1 : teamKey(match.t2) === own ? 2 : 0;
      if (!own || !side) continue;
      const opp = teamKey(side === 1 ? match.t2 : match.t1);
      if (!byOpponent.has(opp)) byOpponent.set(opp, []);
      const score = side === 1 ? `${match.s1}–${match.s2}` : `${match.s2}–${match.s1}`;
      byOpponent.get(opp).push({won:match.w === side, score});
    }
    const counts = new Map(), seen = new Map();
    for (const x of played) { const key = teamKey(x.opp); counts.set(key, (counts.get(key) || 0) + 1); }
    return played.map(x => {
      const key = teamKey(x.opp), matches = byOpponent.get(key) || [], occurrence = seen.get(key) || 0;
      seen.set(key, occurrence + 1);
      // When a player missed a rematch, the sheet alone cannot tell which result was theirs.
      return {series:x, result:matches.length === counts.get(key) ? matches[occurrence] : null};
    });
  }

  return {standings, refresh, compareTeams, teamKey, resultsFor, eventTeam, playerSeries};
})();

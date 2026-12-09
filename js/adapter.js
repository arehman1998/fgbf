// The only module that knows where data comes from. Returns one normalized object or throws.
window.FGBF_ADAPTER = (() => {
  const num = v => typeof v === "number" && isFinite(v);
  const ROLES = ["AR/Flex", "SMG", null]; // null = role not set in the sheet (shown as such, never guessed)
  const STATUS = ["provisional", "final"];

  function validate(d) {
    const errs = [];
    if (!d || typeof d !== "object") throw new Error("Feed is not an object");
    if (!d.period || !d.period.id) errs.push("period.id");
    if (!d.updatedAt || isNaN(Date.parse(d.updatedAt))) errs.push("updatedAt");
    if (!Array.isArray(d.teams) || d.teams.length !== 8) errs.push("teams (8)");
    (d.teams || []).forEach((t, i) => {
      if (!t.id || !t.owner) errs.push(`teams[${i}].id/owner`);
      if (!t.record || !num(t.record.w) || !num(t.record.l)) errs.push(`teams[${i}].record`);
    });
    (d.matchups || []).forEach((m, i) => {
      if (!STATUS.includes(m.status)) errs.push(`matchups[${i}].status`);
      if (!num(m.home?.total) || !num(m.away?.total)) errs.push(`matchups[${i}].total`);
    });
    (d.lineups || []).forEach((l, i) => [...(l.starters || []), ...(l.bench || [])].forEach((p, j) => {
      if (!ROLES.includes(p.role ?? null)) errs.push(`lineups[${i}].player[${j}].role`);
      if (p.score != null && !num(p.score)) errs.push(`lineups[${i}].player[${j}].score`);
    }));
    return errs;
  }

  async function load(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const d = await res.json();
    const errs = validate(d);
    if (errs.length) { const e = new Error("Missing fields: " + errs.join(", ")); e.updatedAt = d && d.updatedAt; throw e; }
    return {
      season: d.season, period: d.period, nextPeriod: d.nextPeriod || null, updatedAt: d.updatedAt, source: d.source || "",
      teams: d.teams.slice(), // keep Standings 2.0 order
      matchups: d.matchups || [], lineups: d.lineups || [],
      proSchedule: d.proSchedule || [], schedule: d.schedule || []
    };
  }
  return { load };
})();

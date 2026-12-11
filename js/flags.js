// Pro roster news: flags a rostered player whom their pro team benched, dropped or moved.
// Same rules as feed/Roster.gs flagPlayer_ (keep them in step). It only labels what Breaking Point's transfer list or
// the commissioner's "Player Status" tab already says; it never moves anyone in a lineup or changes a score.
//   name: player name; pro: their pro team per the sheet; transfers: compact Breaking Point moves (newest first);
//   manual: Player Status rows [player, status, note, updated]; tags: sheet name → Breaking Point tag (lowercase).
// Returns null or { kind: "benched" | "dropped" | "sub" | "moved" | "out", label, date, source }.
window.FGBF_FLAG = (name, pro, transfers, manual, tags) => {
  const k = String(name || "").trim().toLowerCase(); if (!k) return null;
  const m = (manual || []).find(r => r && r[1] && String(r[0]).trim().toLowerCase() === k);
  if (m) {
    const st = String(m[1]).trim().toLowerCase();
    if (st === "active") return null;
    const kind = /bench/.test(st) ? "benched" : /drop|released|free/.test(st) ? "dropped" : /sub/.test(st) ? "sub" : "out";
    const word = { benched: "Benched", dropped: "Dropped", sub: "Substitute", out: String(m[1]).trim() }[kind];
    return { kind, label: word + (m[2] ? ": " + String(m[2]).trim() : ""), date: String(m[3] || "").trim(), source: "Commissioner" };
  }
  const tag = (tags || {})[k] || k;
  const t = (transfers || []).filter(x => String(x.tag || "").toLowerCase() === tag)
    .sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.id || 0) - (a.id || 0))[0];
  if (!t) return null;
  const role = String(t.roleTo || "").toLowerCase(), src = "Breaking Point";
  if (role === "player") return !t.to || !pro || t.to === pro ? null : { kind: "moved", label: "Moved to " + t.to, date: t.date, source: src };
  if (role === "benched") return { kind: "benched", label: "Benched by " + (t.to || t.from || pro || "their team"), date: t.date, source: src };
  if (role === "substitute") return { kind: "sub", label: "Substitute" + (t.to ? " at " + t.to : ""), date: t.date, source: src };
  return { kind: "dropped", label: (t.from ? "Dropped by " + t.from : "Dropped") + " (" + String(t.roleTo || "free agent").toLowerCase() + ")", date: t.date, source: src };
};

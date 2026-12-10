# FGBF live feed (Apps Script)

> The same web app also runs the owner lineup form (`Lineups.gs`, see the bottom of this page). That is the site's only write path.

A read-only web app that turns the league workbook into the JSON the site reads.
It runs under your Google account, needs only **view** access to the workbook,
never writes to it (except the lineup form below, which fills one tab), and has no triggers or schedules. It reads the sheet when
someone opens the site (at most once a minute, thanks to a cache), so the site
shows whatever the sheet says within about 1–2 minutes.

## One-time setup (about 5 minutes)

1. Go to <https://script.google.com> → **New project**. Name it "FGBF public feed".
2. Replace the contents of `Code.gs` with [`Code.gs`](Code.gs) from this folder.
   Then **Project Settings** (gear) → tick **Show "appsscript.json"** → open it in the editor and
   replace it with [`appsscript.json`](appsscript.json).
3. **Project Settings** → **Script properties** → **Add script property**:
   `SHEET_ID` = the workbook id (the long code in the workbook's URL between `/d/` and `/edit`).
4. **Deploy** → **New deployment** → type **Web app** → Execute as **Me**, Who has access **Anyone** → **Deploy**.
   Approve the permissions prompt. Google requires the full Sheets permission for `openById`, the feed only reads; only the lineup form writes, to the Lineup Submissions tab. Copy the **Web app URL** (ends in `/exec`).
5. Open that URL in a browser. You should see JSON with `"live": true` and the current period.
6. Put the URL in `js/config.js` as `feedUrl` (or send it to Claude). The "Snapshot, not live" banner goes away on its own.

## What it reads

| Tab | Used for |
|---|---|
| Lineup Center | period name, lock, starters/bench, live player scores, roles (cols L/N) |
| Standings 2.0 | standings order, records, playoff status, weekly matchups, Provisional/Final, results |
| List2.0 U:V | player roles where the Lineup Center leaves them blank |
| Matchup Center J:K | player → pro team (logo file `logos/pro/<team-slug>.png`) |
| FGBF Status | confirmed upcoming series (series left) and the next approved period |

It never opens Commissioner Waivers, Private Lineups, Season Setup, Roster Log or Copy of average2.0,
and it outputs no emails or waiver data. Win/loss comes only from Standings 2.0's Result column.

## Updating later

Editing `Code.gs` doesn't change the live URL until you **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**.
Exact match times still come from `data/static.json` (Breaking Point). Series the sheet confirms that aren't
in that file show their date with "Time TBA".

## Owner lineup form (`Lineups.gs`)

Owners pick their 4 starters on the site's **Lineup** tab. The form posts to this same web app,
which checks the owner's PIN, refuses changes while lineups are locked, checks the picks
(4 different players from that owner's eligible roster), then writes them to
`Lineup!C7:C10` ("Your change") in that owner's own *Private Lineup* file, plus a
"Last saved from the website" note in A5. It also copies the lineup to that owner's row in the
workbook's **Lineup Submissions** tab (Owner | Starter 1–4 | Saved (ET)), which the scorer reads.
That is the only place it writes in the workbook. Anyone who can view the workbook can see that tab.

**Locked when:** Lineup Center A5 starts with 🔒, or it is between a period's first pro match
and the Monday 12:00 a.m. ET after its last match (times from the site's `data/static.json`),
or that lock info can't be read (it fails closed).

**Setup:**
1. In the Apps Script project, **+ → Script**, name it `Lineups`, paste [`Lineups.gs`](Lineups.gs).
2. Replace `appsscript.json` with the new one (adds permission to fetch the site's `static.json`).
3. Select `makePins` in the function menu → **Run** → approve the new permission. Open **Execution log**:
   it lists one 3‑digit PIN per owner (also saved as `PIN_AR`, `PIN_CHIN`, … in Script properties).
   Send each owner only their own PIN. Running `makePins` again replaces every PIN; to change just one, edit its property by hand.
4. **Deploy → Manage deployments → Edit → Version: New version → Deploy.** The URL stays the same.

Five wrong PINs pause that team's form for 6 hours (3-digit PINs need the longer pause).

## Since schema 2 (Dec 10, 2026)
The script only sends raw, league-facing sheet ranges. All mapping lives in the site's `js/feedmap.js`, so site and feed changes ship with a normal site deploy. Redeploy the script only if the list of tabs/ranges it reads has to change.

## S&D plants and defuses (`SnD.gs`)
Breaking Point records every player's plants and defuses per S&D map. They sit in the match page's embedded data
(`__NEXT_DATA__` → `games[].player_stats[].plant_count / defuse_count`), not in the visible text, which is why a chat
assistant reading the page can't find them. Checked against the hand-entered min1.1 Obj column on Dec 10, 2026:
38 of 40 players matched exactly; the only difference was one HOU vs MIA map (sheet Teej 2 / Spart 1, Breaking Point Teej 0 / Spart 2).

`SnD.gs` writes **one tab only**, `SnD Objectives` (Period, Series ET, BP match, Map #, Team, Opponent, Player, BP tag,
K, D, Plants, Defuses, Obj, Rounds, Checked ET). It never edits a scoring tab. K, D and Rounds are there so each row
can be matched to the right map block in the scoring tab.

**Setup (tab approved and created Dec 10, 2026):**
1. **+ → Script**, name it `SnD`, paste [`SnD.gs`](SnD.gs). No new permissions are needed.
2. Run `previewSnD` and read the Execution log (writes nothing).
3. Run `refreshSnD` once, then `setupSnD` to refresh every 15 minutes (approved by the commissioner, Dec 10, 2026).
4. For each new event, add its Breaking Point event id to `SND_EVENT_PERIODS`; add new name mismatches to `SND_ALIASES`.

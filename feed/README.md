# FGBF live feed (Apps Script)

A read-only web app that turns the league workbook into the JSON the site reads.
It runs under your Google account, needs only **view** access to the workbook,
never writes to it, and has no triggers or schedules. It reads the sheet when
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
   Approve the permissions prompt. Google requires the full Sheets permission for `openById`, even though the script only reads; it never writes. Copy the **Web app URL** (ends in `/exec`).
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

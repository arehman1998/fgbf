# FGBF 2027: technical handoff for ChatGPT

Last updated: **December 24, 2026** (app cleanup: Home tab, tap-to-swap lineup, player search; phone alerts are live). Keep this file current: see [section 15](#15-keeping-this-handoff-current).

This file is the single starting point for an assistant (ChatGPT or another AI) that helps the commissioner with
FGBF 2027, the eight-owner Call of Duty League fantasy league. Read it fully before you touch the workbook, the
Apps Script project, the website or Discord. **Section 14 lists the rules you must follow so you don't break the
automations that already run the season.**

What this file never contains: passwords, API tokens, owner PINs, Discord webhook URLs or other secrets. Section 2.4
says where each one is stored. Where something couldn't be checked from the repository or the project notes, it is
marked **Unknown** rather than guessed.

---

## Contents

1. [The big picture](#1-the-big-picture)
2. [Google Apps Script project](#2-google-apps-script-project)
3. [Website architecture and source files](#3-website-architecture-and-source-files)
4. [Google Sheets structure and sources of truth](#4-google-sheets-structure-and-sources-of-truth)
5. [Scoring workflow](#5-scoring-workflow)
6. [Lineup workflow](#6-lineup-workflow)
7. [Waivers and free agency workflow](#7-waivers-and-free-agency-workflow)
8. [Trade workflow](#8-trade-workflow)
9. [Discord bot, notifications and scheduled tasks](#9-discord-bot-notifications-and-scheduled-tasks)
10. [League rules and commissioner-approved changes](#10-league-rules-and-commissioner-approved-changes)
11. [What changed since the original FGBF Season Playbook](#11-what-changed-since-the-original-fgbf-season-playbook)
12. [Known bugs, unfinished features and technical debt](#12-known-bugs-unfinished-features-and-technical-debt)
13. [Local development, testing, deployment and rollback](#13-local-development-testing-deployment-and-rollback)
14. [Rules for ChatGPT: don't interfere with the automations](#14-rules-for-chatgpt-dont-interfere-with-the-automations)
15. [Keeping this handoff current](#15-keeping-this-handoff-current)

---

## 1. The big picture

```
Breaking Point (breakingpoint.gg)          Google Sheets workbook "FGBF 2027"
 public match / map / transfer data  ──►    scoring tabs, Standings 2.0, rosters, …
                │                              ▲  formulas do ALL the scoring math
                │                              │  (scripts type raw stats only)
                ▼                              │
     Apps Script project "FGBF public feed" ───┘
       • time triggers: refreshStats (15 min), discordTick (5 min), refreshSnD (15 min)
       • web app /exec:  doGet = read-only JSON feed  │  doPost = PIN-checked lineup / trade / moves forms
                │                         │
                ▼                         ▼
   Website (GitHub Pages, static)     Discord channel (webhook)
   https://arehman1998.github.io/fgbf/
```

- **The workbook is the official record.** Scores, totals, W–L, Provisional/Final status and standings come from sheet
  formulas. The site and the scripts never decide a result by comparing numbers themselves.
- **Apps Script is the only automated writer.** Since December 11, 2026, no AI types scores. Scripts copy raw
  Breaking Point stats into the scoring tabs, lock lineups, audit and finalize each week, run waivers and post to Discord.
- **The website is a static, mostly read-only view.** Its only write paths are three PIN-protected owner forms (lineup,
  trades, moves), all handled by the Apps Script `doPost`. No logins, no admin screens.
- **ChatGPT's current role:** read-only helper, on request (explain numbers, review data, help the commissioner). It no
  longer scores, and its old hourly scorer task was deleted on December 11, 2026.

People and places:

| What | Where |
|---|---|
| Commissioner / repo owner | Abdul Rehman (GitHub `arehman1998`), owner code **AR**, team "ClaudAR" |
| Owners (8) | AR, Chin, Huq, Ilya, Lij, Roho, Shah, Tan (team ids: lowercase owner code) |
| Repository | <https://github.com/arehman1998/fgbf> (branch `main` = the live site root) |
| Live site | <https://arehman1998.github.io/fgbf/> |
| Workbook | "FGBF 2027", id `16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps` (owned by the league's sheet owner; the commissioner edits it) |
| Discord | League server (Ilya's), invite <https://discord.gg/mdhmX47kX> |
| Stats source | Breaking Point: <https://breakingpoint.gg> (backup: codleague.com) |
| Old waiver form (retired) | <https://docs.google.com/forms/d/e/1FAIpQLSdEJeuL7N28hD7y1DkRXkGt2NRun-xk6cdEVprTL2dB3OFyYg/viewform> |

---

## 2. Google Apps Script project

### 2.1 The project

There is **one** Apps Script project. It is standalone: it is **not** under the workbook's Extensions menu.

| Item | Value |
|---|---|
| Name | **FGBF public feed** |
| Script id | `1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD` |
| Editor | <https://script.google.com/home/projects/1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD/edit> |
| Executions log | <https://script.google.com/home/projects/1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD/executions> |
| Runs as | The commissioner's Google account (Execute as: Me) |
| Time zone | `America/New_York` (from `appsscript.json`) |
| Scopes | spreadsheets, drive.readonly, script.external_request, script.scriptapp |

Other Apps Script projects (for example a script bound to the workbook, the old waiver form or the Private Lineup
files): **Unknown.** None is known from the repository or the project notes. Check the workbook's Extensions → Apps
Script before assuming there are none.

### 2.2 Web app deployment

| Item | Value |
|---|---|
| Type | Web app, Execute as **Me**, Who has access **Anyone** (`ANYONE_ANONYMOUS`) |
| URL (`/exec`) | `https://script.google.com/macros/s/AKfycbyY0WFZWy4GlxCSs80XdxJ9luSMgNGgwfz2Lj9YdvX22mrANVcBR8lFtKKfOU32JhRtlw/exec` |
| Used by | `js/config.js` → `feedUrl` (GET feed) and `lineupUrl` (POST forms). Same URL. |
| Current version number | Version 37 verified active Dec 16, 2026. |

Redeploying always keeps the same URL: **Deploy → Manage deployments → pencil (Edit) → Version: New version → Deploy.**
Never create a *new* deployment: that makes a new URL and the site would stop getting data.

Endpoints:

- `GET /exec` → feed JSON from the kept copy (instant).
- `GET /exec?fresh=1` → rebuilds the feed if the kept copy is older than `FRESH_SECONDS` (300 s).
- `GET /exec?trade=1&a=<team>&b=<team>&give=Name,Name&get=Name,Name` → trade analyzer (read-only estimate).
- `POST /exec` → `doPost` in `Lineups.gs` routes lineup, trade and moves actions (each needs the owner's PIN).

### 2.3 Files in the project ↔ files in GitHub

Every `.gs` file in the editor is a copy of the file with the same name in [`feed/`](feed/). **GitHub `main` is the
source of truth.** To install a change, open the file on GitHub (`https://github.com/arehman1998/fgbf/blob/main/feed/<File>.gs`),
copy it over the editor file of the same name, save, and (if it affects the web app) redeploy a new version.

| Editor file | GitHub file | What it does | Writes to the workbook? |
|---|---|---|---|
| `Code` | [`feed/Code.gs`](feed/Code.gs) | `doGet` feed: reads fixed league-facing ranges, returns raw JSON (`buildRaw`), keeps a 6-hour cached copy (`warmFeed_`), Breaking Point matches (`fetchBp`), trade analyzer route | No |
| `Lineups` | [`feed/Lineups.gs`](feed/Lineups.gs) | `doPost` router; owner lineup form; PIN check (`checkPin_`), lock check, `makePins`, cache warming (`warmCaches_`) | Owner's Private Lineup `Lineup!C7:C10` + A5 note; `Lineup Submissions` row |
| `Trades` | [`feed/Trades.gs`](feed/Trades.gs) | Trade offers, accept, decline, cancel, anonymous veto, 24 h review, `tradeTick_`, trade analyzer (`analyzeTrade_`) | `Trade Proposals` only (never moves players) |
| `Moves` | [`feed/Moves.gs`](feed/Moves.gs) | Waiver claims and free-agent adds, claim run in rolling waiver order (`movesTick_`), `previewMoves`. Design: [`feed/MOVES.md`](feed/MOVES.md) | `Waiver Claims` (hidden), `Rosters 2.0`, `Rosters` (+ R/U lists), Private Lineup B7:D12, `Lineup Submissions`, `Transactions`, Standings 2.0 "Waiver" column, `Rosters 2.0` N19:N26 |
| `Stats` | [`feed/Stats.gs`](feed/Stats.gs) | `refreshStats` (15-min trigger hub): types Breaking Point K / D / third stat / map count or rounds / opponent code / logo into scoring tabs; clears unplayed map slots; series dividers; stray-logo cleanup; correction alerts; then runs LineupLock, AverageFill, Audit and warms the feed | Scoring tabs (raw cells only, never formulas), `Stats Fill` report tab |
| `LineupLock` | [`feed/LineupLock.gs`](feed/LineupLock.gs) | At a period's first match: copies each owner's saved lineup into the scoring tab lineup area (R1:Z12); no save = last period's starters | Scoring tab lineup names + score refs; Standings 2.0 S = Provisional; Lineup Center A5 "🔒 LOCKED" |
| `Audit` | [`feed/Audit.gs`](feed/Audit.gs) | After a period's window ends: checks, auto-sub, marks Final, re-ranks, Season Setup status, repoints Lineup Center, Discord results, grades; `finishWeekNow()` | Standings 2.0 S (Final), Season Setup H, Lineup Center formulas/A5, scoring tab lineup cells (auto-sub) |
| `Standings` | [`feed/Standings.gs`](feed/Standings.gs) | `rankLeague_` / `rankLeagueNow`: reorders Standings 2.0 A2:A9 (name, fill, note) + typed Waiver to match the sheet's Rank column | Standings 2.0 A2:A9, Waiver col, Streak colours |
| `AverageFill` | [`feed/AverageFill.gs`](feed/AverageFill.gs) | Adds average2.0 series columns, per-player formulas, label row colours (win/loss), opponent logos, Win/Loss (H:I) lists | `average2.0` (empty cells only) |
| `SnD` | [`feed/SnD.gs`](feed/SnD.gs) | `refreshSnD`: S&D plants/defuses report from Breaking Point match pages | `SnD Objectives` only |
| `Periods` | [`feed/Periods.gs`](feed/Periods.gs) | Reads Season Setup A2:H24 → period list (id, name, BP event id, dates, tab, status); maps a match to a period by event id **and** date; `previewPeriods` | No |
| `Roster` | [`feed/Roster.gs`](feed/Roster.gs) | Pro roster news: Breaking Point transfers + `Player Status` tab override; `previewRosterNews` | No |
| `Discord` | [`feed/Discord.gs`](feed/Discord.gs) | `discordTick` (5-min trigger hub): lock reminders, roster news, trade/move ticks, FA-open ping, AM roster check, cache warming; `post_` helper | No (reads only) |
| `Estimates` | [`feed/Estimates.gs`](feed/Estimates.gs) | Matchup projections, power rankings, playoff odds (`raw.estimates`); `refreshEstimatesNow` | No (Script Properties only) |
| `AllPlay` | [`feed/AllPlay.gs`](feed/AllPlay.gs) | All-play records and schedule luck (`raw.allPlay`), not official | No |
| `Grades` | [`feed/Grades.gs`](feed/Grades.gs) | Weekly manager grades "for fun" (`raw.grades`); `regradeWeek`, `previewGrades` | No (Script Properties only) |
| `appsscript.json` | [`feed/appsscript.json`](feed/appsscript.json) | Manifest: time zone, scopes, web app settings | – |

Install status: **Unknown whether every recent PR is installed.** The commissioner pastes most script changes himself.
Not confirmed in the project notes: `Estimates.gs` + `Code.gs` (PR #97), `AllPlay.gs` + `Code.gs` (PR #103),
`Grades.gs` + `Audit.gs` + `Code.gs` (PR #105), the Draft read in `Code.gs` (PR #93), and the Moves speed fixes
(PRs #77–79, #81–83). Before debugging a script, compare each editor file with `main` on GitHub.

### 2.4 Script Properties and where secrets live

All secrets live in **Apps Script → Project Settings (gear) → Script properties**. They are never in the repository
and must never be pasted into chat, docs, Discord or GitHub.

| Property | Purpose | Secret? |
|---|---|---|
| `SHEET_ID` | Workbook id the scripts open | No, but keep it there |
| `PIN_AR`, `PIN_CHIN`, `PIN_HUQ`, `PIN_ILYA`, `PIN_LIJ`, `PIN_ROHO`, `PIN_SHAH`, `PIN_TAN` | Owner 3-digit PINs for lineup/trade/moves forms. Created by `makePins()` (running it again **replaces all eight**) | **Yes** |
| `DISCORD_WEBHOOK` | Discord channel webhook URL | **Yes** |
| `DISCORD_MENTION` | Optional: `@everyone` (default), `@here`, a role id or `none` | No |
| `DISCORD_USER_<OWNER>` | Optional Discord user ids to tag owners | Private |
| `STATIC_URL` | Optional; defaults to the site's `data/static.json` | No |
| `TRANSFERS_SINCE` | Optional; ignore BP transfers before this date (default 2026-12-01) | No |
| State keys written by scripts | `finalDone:<tab>`, `auditHeld:<tab>`, `lineupsDone:<tab>`, `claimsRun:<period>`, `veto:T-###` (who voted, private), `est:proj:<period>`, `est:weekly`, `grades:<tab>`, `dividers:<tab>`, `dc:*` (Discord sent markers) | `veto:*` is private |

Other private data and where it lives:

- **Private Lineup file ids** (one Google Sheet per owner, "FGBF 2027 — <owner> Private Lineup"): in `LINEUP_FILES` in `feed/Lineups.gs`. The files are private to each owner.
- **"FGBF 2027 — Commissioner Waivers"** (old form responses): private, never opened by the site or scripts.
- PIN attempt counters and short-lived tab snapshots: Apps Script CacheService (`snap:*`, `raw:*`), not visible in the editor.

Warning: never click **Save script properties** on a settings page that was open before someone else changed a
property. A stale form can drop properties (including the webhook and PINs).

### 2.5 Triggers

All triggers are time-driven, in the same project, owned by the commissioner's account. Consumer accounts get **90
minutes of trigger runtime per day**, which is why there is no 1-minute trigger.

| Handler | Every | Created by | Stop with | What runs inside |
|---|---|---|---|---|
| `refreshStats` | 15 min | `setupStats()` | `stopStats()` | LineupLock → Stats fill → correction alerts → AverageFill → Audit (+ Standings re-rank, Grades) → feed warm |
| `discordTick` | 5 min | `setupDiscord()` | `stopDiscord()` | Cache warm → trade reviews/expiry → moves tick (claim run, waivers → FA) → lock reminder → roster news → FA ping → AM roster check (every 30 min) |
| `refreshSnD` | 15 min | `setupSnD()` | delete in Triggers page | S&D Objectives report; daily 5 a.m. ET 10-day recheck |

The exact live trigger list is **Unknown** from here (the repository can't see it). Check the editor's **Triggers**
(alarm clock) page. Expect exactly one of each handler above. A `setup*` function deletes its old trigger before
creating a new one, so re-running it is safe; creating triggers any other way can make duplicates.

Manual helper functions (run from the editor's function menu): `previewPeriods`, `previewStats`, `previewSnD`,
`previewDiscord`, `testDiscord`, `previewRosterNews`, `previewMoves`, `previewGrades`, `formClaimsDone`,
`finishWeekNow`, `rankLeagueNow`, `refreshEstimatesNow`, `regradeWeek('<tab>')`, `makePins` (dangerous: replaces all PINs).

---

## 3. Website architecture and source files

A static site on **GitHub Pages**, served from the root of `main` (no build step, no workflow file; `.nojekyll` turns
off Jekyll). Plain HTML, CSS and JavaScript, no framework, no tracking, no third-party libraries. Mobile first
(tested at 360 px), installable as a PWA.

### 3.1 Data flow

1. `js/adapter.js` starts the feed and static requests before the renderer loads. Only a recent live copy under three hours old may display while loading. `data/sample.json` is for explicit offline previews only. Failed first loads retry after five seconds.
2. It fetches the feed (`feedUrl`) twice: a plain GET (instant kept copy), then `?fresh=1` in the background.
3. `js/feedmap.js` turns the raw sheet ranges into one normalized object (teams, matchups, lineups, schedule, …).
   Since feed schema 2 (Dec 10), **all mapping lives on the site**, so most site changes need no script redeploy.
4. `data/static.json` adds what the workbook doesn't hold (crest colours, period dates, BP match fallback, transfers fallback, draft copy).
5. `js/app.js` renders every page from that object. It re-polls every 60 s and when the page comes back to the screen.
6. If the feed fails or a field is missing, the page shows "Scores temporarily unavailable" with the last-updated time.

### 3.2 Source files

| File | Purpose |
|---|---|
| [`index.html`](index.html) | Shell page; loads CSS/JS with a `?v=<timestamp>` cache-buster |
| [`css/site.css`](css/site.css) | All styles (dark theme, role colours, Christmas look) |
| [`js/config.js`](js/config.js) | Every setting: feed URL, form URL, league name, team names/logos, player aliases, BP tags, period names, pro-team codes, `movesOn`, Discord link, waiver form fallback, Christmas switch, scoring formula text (explanation only), colours |
| [`js/adapter.js`](js/adapter.js) | Loads and validates data, local cache, live swap-in, series-left from BP |
| [`js/feedmap.js`](js/feedmap.js) | Raw feed → normalized object (the "sheet column → field" mapping) |
| [`js/flags.js`](js/flags.js) | Player flags (benched/dropped/out, didn't qualify, eliminated); same rules as `feed/Roster.gs` |
| [`js/app.js`](js/app.js) | All pages and components; status vocabulary helpers `pstate()` / `pscoreParts()` / `totalTxt()` |
| [`sw.js`](sw.js) | Service worker: network-first for same-origin files, never touches the feed; `VERSION` must be bumped with `?v=` |
| [`manifest.webmanifest`](manifest.webmanifest), [`icons/`](icons/) | PWA name, icons, colours |
| [`data/sample.json`](data/sample.json) | Frozen snapshot used when there is no feed |
| [`data/static.json`](data/static.json) | Crest colours, periods, `proSchedule`, `bp` fallback, `eventPeriods`, `transfers`, `draft` |
| [`data/history.json`](data/history.json) | 2020 DraftBuff championship only plus 2021, 2023, 2024 and 2025 seasons (standings, every game, playoffs, title games, top weeks) |
| [`logos/pro/`](logos/pro/) | 16 pro-team logos (from Season Setup A29:B44 URLs, saved as files) |
| [`logos/teams/`](logos/teams/) | Fantasy team logos (AR, Ilya, Shah) |
| [`tools/bp_refresh.py`](tools/bp_refresh.py) | Refreshes `static.json` BP match + transfer fallback (run by hand) |
| [`feed/`](feed/) | Apps Script source (section 2.3), [`feed/README.md`](feed/README.md) setup notes, [`feed/MOVES.md`](feed/MOVES.md) waiver design |

### 3.3 Pages (hash routes)

Player portraits use Breaking Point's player directory with logo fallback. Player cards graph scored series. Home shows the next three opponents and personal moves. Home and Schedule show CDL series from the existing feed. Live labels require feed status and update on normal polling. Matchup score changes respect reduced motion. Standings show projected playoff pairings until 4.3 and Major 4 pairings arrive. Trophies count archived titles including 2020. Matchup scoring help is expandable. Stats filters start collapsed below 900px. The five main links sit at the bottom on phones and at the top from 760px. The title links Home. League uses one section selector including Power Rankings and Playoff Odds. Matchup uses a team selector showing each opponent. Dark is the default. Holiday backgrounds and decorations turn on automatically during configured holidays over the dark base. Preserve this default for future holidays. Respect the footer opt-out. Christmas ends January 2, 2027 at 12 AM ET. Lij is the fourth 2024 playoff qualifier (4.4 semifinal vs AR).

- **Home** `#home`: My Team dashboard (owner picked once, `localStorage` `fgbf-myteam`), matchups, lock countdown, alerts.
- **Matchup** `#<teamid>`: Sleeper-style head-to-head, starters and bench, live totals, Provisional/Final badge, estimates box.
- **Players**: `#rosters`, `#stats`, `#schedule`, `#compare/A/B`.
- **League**: `#league` (official standings), `#power`, `#odds`, `#recap`, `#allplay`, `#hof`, `#history`, `#scoring`.
- **Manage**: `#lineup`, `#trades`, `#moves` (PIN forms).
- Also `#alerts` (bell). Header has a context-aware main button (Submit Waiver Claims / Browse Free Agents / Set My Lineup / View Live Matchup / View Weekly Results).

Display rules the site follows: AR/Flex names blue and SMG names green plus a text tag; bench names italic and set
apart; live scores to two decimals, visually apart from official records; W–L (third number only with a finalized
tie); "decided on unrounded score" note when rounded totals match; all times in ET; estimates in dashed "Estimate"
boxes; owner-facing text avoids sheet jargon (technical notes live in the footer "About the data").

---

## 4. Google Sheets structure and sources of truth

### 4.1 Workbook "FGBF 2027" tabs

| Tab | What it holds | Written by | Source of truth for |
|---|---|---|---|
| **Season Setup** | A2:H24 one row per period: name, BP event id, start, end (ET), tab, grid, challengers, Status (Draft/Ready/Active/Complete). A29:B44 pro-team names + logo URLs | Audit (status), commissioner | Periods, lock windows, logos |
| **Scoring tabs** (23: `min1.1`, `min1.2`, `1.1` … `EWC 2027`) | Per-period stats and formulas. Team blocks every 22 rows from row 26: HP header 27 (players 28–31), SnD header 34 (35–38), HJ header 41 (42–45). Map block k: points col M+5k (blocks 15–23 overflow in DB:ET). Lineup area R1:Z12. Summary B2:L23 | Stats.gs (raw cells), LineupLock/Audit (lineup area) | **Every score** |
| **Standings 2.0** | Top table A2:L9 + U (Waiver), V (Clinch #), W (Rank), G (Move), J (Playoff status); weekly results M:T (week, owner, opp, points Q, opp points R, Publication S, Result T); Schedule section ~rows 68–75 | Audit (S), Standings.gs (row order), Moves (Waiver), formulas | **Records, results, Provisional/Final, rank, waiver order** |
| **Lineup Center** | Live view: A2 current tab, A5 lock note, A6 claims note, 8 roster blocks (rows 1–4 starters, 5–6 bench) | Formulas (mirror scoring tab), Audit repoints, LineupLock A5 | Public lineups |
| **Lineup Submissions** | Owner, Starter 1–4, Saved (ET); one row per owner | Lineups.gs, Moves.gs | Saved picks before lock |
| **Rosters 2.0** | Typed rosters (owner blocks B/F/J/N, rows 2–7 and 11–16), waiver order N19:N26 | Moves.gs, commissioner (trades) | R = FA pool, U = 24h waivers |
| **Rosters** | Retired, leave locked | None | Never use for moves |
| **Free Agents & Waivers** | Legacy formula reads retired Rosters. Ignore for moves. Use List2.0 and Rosters 2.0 only | Formulas | – |
| **List2.0** | Player list: A:I sorted view, B:C season average, K:S typed source, U:V roles (AR/Flex, SMG), X Pro/AM | Formulas; roles/Pro-AM typed | **Player roles, Pro/AM, season averages** |
| **average2.0** | Per-series points per player (cols M:CG), Win/Loss H:I, label/logo rows | AverageFill.gs | Series history |
| **Matchup Center** | Player → pro team (J:K), matchup forecast formula | Formulas | Pro team per player |
| **FGBF Status** | Upcoming slate (dates only), status notes | Commissioner | – |
| **Transactions** | Date ET, Owner, Type, Added, Dropped, Note | Moves.gs, commissioner (trades) | Public move log |
| **Trade Proposals** | ID, Proposed, From, To, From gives, To gives, Status, Accepted, Review ends, Vetoes, Note, Updated | Trades.gs, commissioner (Processed) | Trades |
| **Waiver Claims** (hidden, private) | Claim rows (see `feed/MOVES.md`) | Moves.gs | Pending/finished claims |
| **Player Status** | Player, Status (Benched/Dropped/Substitute/Out/Active), Note, Updated | Commissioner | Roster news override |
| **SnD Objectives** | S&D plants/defuses per player per map from BP | SnD.gs | Report only |
| **Stats Fill** | Last stats run report and issues | Stats.gs | Report only |
| **'1-8 2027'** | Week-1 points (rows 26–33), weekly rank table A40:Y47 (D40 one spill formula) | Formulas | – |
| **Draft** | Draft board (rows 26–32 read by the feed) | – | History page draft recap |
| **Weekly Recap**, **Roster Log**, **Commissioner Desk** | Recap, pro-roster verification log, commissioner notes | Commissioner | Not public (Roster Log / Commissioner Desk / Season Setup private by project rule except the ranges listed in Code.gs) |

Separate files: 8 **Private Lineup** files (tab `Lineup`: A7:A10 starters, B defaults, C "Your change", D7:D12 eligible
roster; B and D are typed values) and **Commissioner Waivers** (private, retired form responses). The old tab name
"Copy of average2.0" in the playbook doesn't exist; the maintained tab is `average2.0`.

Past seasons (read-only, owner Ilya's Drive): FGBF 2024 `1km1pPaB4PIdaVdY80nSBl-neH5R_Vqd6H1xy6IoSp4U`,
FGBF 2025 `1QQyM3pixKUl1jU80vN7H3M7QQKJ295KzWUlHZMg2ooY`, FGBF 2026 `11zesuDVgC2lrDOCqnYlpPyxJoMhYkHyuylqnlsL5xmU`
(its Standings tab is an empty template). 2021 and 2023 were imported from Standings and the 19 scoring tabs per season. For 2021, Han = Roho. For 2023, GLAM = Ilya. Use Standings for team results and m5 for both finals.

### 4.2 Protected ranges

- **All 23 scoring tabs are protected** (since Dec 11, 2026); editors = the commissioner and the workbook owner. Scripts run as the commissioner, so they still write.
- **Private Lineup files**: whole sheet protected ("Kickoff locked"), commissioner only; owners are Readers. The site form writes through the script.
- Any other protections: **Unknown.** Check Data → Protect sheets and ranges before editing.

### 4.3 Things that depend on exact layout (don't move them)

- The feed and scripts find many columns **by header text** ("Move", "Rank", "Waiver", "Points For", "Points Against", "Streak", "Playoff status", "Pro/AM"). Renaming a header breaks them.
- Season Setup must keep rows 2–24 = periods (columns A–H) and rows 29–44 = pro logos.
- Scoring-tab block geometry (section 4.1) is hard-coded in `Stats.gs`, `AverageFill.gs`, `LineupLock.gs`, `Audit.gs` and `feedmap.js`.
- Standings 2.0 row order is managed by `Standings.gs`; everything in A:L and V is a formula keyed on column A.

---

## 5. Scoring workflow

1. **Stats in.** Every 15 minutes `refreshStats` reads Breaking Point matches for open periods (mapped by event id and
   date via `Periods.gs`) and types each finished map's raw numbers into the scoring tab: K, D and the third stat
   (HP hill time, S&D plants + defuses, Hijack data), plus map count / S&D rounds, opponent code and logo. It fills a
   map only once it has a winner, never overwrites a formula, clears raw cells in slots a finished best-of-5 never
   played, and logs issues to **Stats Fill**. BP corrections after Final are applied and posted to Discord (no ping).
2. **Formulas score.** The scoring tab formulas compute each mode's points and the player's total; the lineup area sums
   4 starters; Standings 2.0 Q reads each owner's weekly total; T computes the Result.
3. **Lock** (period's first match): LineupLock copies saved lineups into the lineup area and sets Provisional.
4. **Audit** (after the Monday 12:00 a.m. ET following the period's last match): all BP matches finished, no pending
   stats or issues, 8 lineups with 4 linked starters. On failure it holds, posts one Discord note and retries. On
   success: auto-sub, mark Final (Standings 2.0 S), re-rank, Season Setup Complete/next Active, repoint Lineup Center,
   Discord results, roster warnings and manager grades. Power rankings and playoff odds are redone on the next feed build after a new Final week.
5. `finishWeekNow()` finalizes early by hand when the commissioner says "finish the week" (verify against BP first).

Mode formulas (per map; player = HP + SnD + HJ, each mode averaged per map, S&D per round):

| Mode | Formula | Kickoff avg/map |
|---|---|---|
| Hardpoint (BP mode 1) | 2·K − D + hill_time/10 | 28.6 |
| Search & Destroy (mode 2) | (40·K − 10·D + 25·(plants + defuses)) ÷ rounds | 23.0 |
| Hijack (mode 7) | 1.5·K − 0.9·D + 0.1·data (since Dec 13, 2026, all 23 tabs incl. Kickoff) | 21.0 |

The text of these formulas is also in `js/config.js` → `scoring` for explanations only. If a sheet formula changes, update that config too.

---

## 6. Lineup workflow

- Owners set 4 starters on the site's **Lineup** tab with their PIN. `Lineups.gs` checks PIN (5 wrong → 6 h pause),
  lock, 4 different players from the owner's eligible roster, and at most one AM starter.
- It writes the owner's Private Lineup `C7:C10` + A5 note and the owner's **Lineup Submissions** row. The public feed
  shows only each owner's save time, never the picks.
- **Locked** when Lineup Center A5 starts with 🔒, or from the period's first BP match (12:00 a.m. ET on the start date
  until a time is posted) to the Monday 12:00 a.m. ET after the period's end, or when the lock can't be read (fails closed).
- At lock, `LineupLock.gs` copies picks into the scoring tab. No saved lineup → last period's starters. A pick no
  longer on the roster falls back to last period's starter in that slot (reported).
- Official starters live **only** in the period's scoring tab lineup area. Lineup Center just mirrors it.
- Auto-sub at audit (section 10).

---

## 7. Waivers and free agency workflow

Dec 15 roster fix supersedes older cache notes. Moves.gs loads a fresh context on PIN open. Lineups.gs reads eligibility from Rosters 2.0 on open and again under the save lock. Only selections come from the owner file. Missing starters require explicit selection. Site discards stale forms on roster changes. Deploy both files together to the existing web app. Rollback version 33. Never replay AR or Huq pickups.

**Dec 15 speed revision, pending deployment.** AR already acquired Spart for Skyz at 1:46 AM ET. Transactions and Rosters 2.0 confirmed the pickup with Skyz in U and priority 5. Commissioner reported Discord arrival despite a browser error. Do not replay. Use previewPickupSpeed for read-only timing, not previewFreeAgentSetup which expects the old roster. Record live commit time from the next legitimate pickup. The browser asks moves_receipt for the signed-in team's request ID if the response lags. A receipt confirms the atomic workbook commit only. Discord and private sync finish separately. No new triggers. Deploy the existing web app as a new version and merge the matching site change through PR. Roll back to the prior deployed version, restore checked backup if needed and revert web assets via PR. Never reverse a roster move as part of a code rollback.

Commissioner correction Dec 15: Rosters 2.0 is the sole roster. Never sync to Rosters or change its protections. Moves derives candidates from List2.0 and Rosters 2.0 R/U. Code.gs uses Rosters 2.0 U. This supersedes legacy routing in MOVES.md. The installer with --push saves after verification, without deploying.

**December 15 free agency patch, pending deployment.** AR's split B16 was restored to Skyz. Spart was available at verification. No completed pickup, timer or announcement. Do not replay a move. For instant adds only, Moves.gs uses the Sheets v4 advanced service (appsscript.json) for one atomic workbook batch including expiry and transaction. Enable Sheets API if using a standard Cloud project. Private file sync and Discord delivery are separate, with warnings in the success response. The ping uses the existing league mention setting. Check Transactions before retrying any timeout. Waiver runs retain their prior code.

On Windows run tools/stage-free-agent.cjs with Node outside the project. It clones a backup, checks source hashes and stages only. Review and push from stage immediately if unchanged. Use previewPickupSpeed for current checks. Update the existing deployment to a new version. Verify Rosters 2.0, Transactions, waiver expiry, lineup, unchanged priority and Discord after an authorized pickup. Roll back the existing deployment to its previous version and restore the backup only after checking for intervening edits. A code rollback does not undo a transaction.

Since Dec 14, 2026 the site's **Moves** tab (`Moves.gs`) replaced the Google Form. Full design: [`feed/MOVES.md`](feed/MOVES.md).

| Phase | When | What owners can do |
|---|---|---|
| Locked | Period's first match → handoff | Nothing |
| Claims | Handoff (Mon 12:00 a.m. ET once Final) for 24 h | Private ranked add/drop claims (up to 10), reorder, cancel |
| Claim run | End of window (normally Tue 12:00 a.m. ET), first `discordTick` after | Script runs claims in rolling waiver order and applies them |
| Free agency | After the run → next lock | Instant first-come add + drop, no waiver spot used |

- Every add needs a drop (rosters stay at 6). Max one AM after any move.
- Rolling order: a claim winner drops to #8; in one run the first winner ends 8th, the next 7th, and so on. Order lives in Standings 2.0 "Waiver" (mirrored in Rosters 2.0 N19:N26).
- Dropped players sit on waivers 24 h (Rosters 2.0 U), then become free agents; if a lock comes first they stay on waivers into the next claims window.
- Late stats push the handoff, so the claims window starts at the real handoff.
- Results go to Transactions and one Discord message (only winners pinged). An FA-open ping is sent once per period.
- Commissioner still should switch off "Accepting responses" on the old Google Form (not confirmed done).

---

## 8. Trade workflow

Dec 15. PR #116 was deployed as version 34. The subsequent Trades.gs fix requires a new version of that same deployment. Both trade columns use one fresh Rosters 2.0 read per request. Proposal, acceptance and review recheck ownership. The analyzer uses Rosters 2.0 membership and List2.0 B:C averages. Deploy Trades.gs first, then the matching website. No new triggers or transaction replay.

- Site **Trades** tab with PIN (`Trades.gs`). Players only, equal counts, no role limits, AM only for AM (max one AM per roster).
- Only while rosters are unlocked; offers close 24 h before the next lock. No trades for a team marked Eliminated
  (Standings 2.0 Playoff status) and none from the 4.3 (playoffs) lock on.
- Accept → 24 h league review. 4 of the 6 uninvolved owners can veto; anonymous (only the count is shown; voters in
  Script properties `veto:T-###`). No commissioner veto. Accepting cancels other open offers involving the same players.
- Statuses: Proposed (private to the two owners) → Declined / Cancelled / Expired / Under review → Vetoed / **Processed**.
- **No manual step:** when the review ends without 4 vetoes, `Trades.gs` moves the players and logs it itself, then sets
  Status to Processed (Approved is a legacy status; never replay old rows). Traded players play for their new team from the next period.
- Trade analyzer: best 4 of 6 by List2.0 season average before/after, shown as "estimate, not a score".

---

## 9. Discord bot, notifications and scheduled tasks

There is no Discord bot account: `Discord.gs` posts through a **channel webhook** (`DISCORD_WEBHOOK` in Script
properties) in the league server. Default mention `@everyone` (`DISCORD_MENTION`); owner tags need `DISCORD_USER_<OWNER>`.

| Message | Sent by | When |
|---|---|---|
| ⏰ Rosters lock in about 1 hour (+ flagged starters) | Discord.gs | 60 min before a period's **first** match only (later weekends of the same period get none) |
| Pro roster news (benched/dropped/moved) | Discord.gs + Roster.gs | Once per move |
| Trade under review / vetoed / approved | Trades.gs via tick | On change |
| Waiver claim results (winners pinged) | Moves.gs via tick | After the claim run |
| Free agency is open | Discord.gs (`dc:fa:<period>`) | After claims close, within 12 h |
| Roster check (more than one AM or none) | Discord.gs / Audit.gs | Every 30 min check / at audit, no @everyone |
| Week results, audit hold notes, auto-sub notes | Audit.gs | At audit |
| Stat correction after Final | Stats.gs | When BP changes a Final number (no ping) |
| Lineup copy problems | LineupLock.gs | At lock |

Turned off: the "no series left" heads-up (`HEADS_UP = false`, commissioner Dec 14, 2026); shown on the site only.
Commissioner preferences: short messages, ping only affected owners.

Scheduled tasks outside Apps Script:

- The old **ChatGPT hourly "FGBF Fantasy Scorer" task: deleted** (Dec 11, 2026). Do not recreate it.
- A Claude reminder "Review FGBF playoff rules" is set for Fri May 28, 2027, 10:00 a.m. ET.
- No GitHub Actions or cron jobs exist in the repository.

---

## 10. League rules and commissioner-approved changes

Season and periods

- Scoring periods come from Season Setup rows; only non-Draft rows are used. One BP event can cover several periods
  (1247 = 1.1–1.4, 1254 = 3.1–3.4, 1256 = 4.1–4.3). Kickoff (event 1245) = `min1.1`, Dec 4–13, 2026, both weekends together.
- Regular season = weeks 1–19 (min1.1 … 4.2), 7-week round robin. Playoffs: 4.3 = semifinals (seed 1 v 4, 2 v 3);
  Major 4 = final; Champs and EWC 2027 = records only. Prizes: 1st $250, 2nd $70. EWC 2027 dates/eligibility still unconfirmed (Draft row).
- Handoff: next period opens at or after Monday 12:00 a.m. ET once the audit passes; late stats delay it.

Rosters and lineups

- 6 players: 4 starters, 2 bench (bench doesn't count). 5 Pro spots + 1 AM (Pro-Am) spot; never more than one AM incl.
  bench; a dropped AM can only be replaced by an AM. AM teams: Huntsmen, OMiT Brooklyn, Gentle Pink, Gentle Green (List2.0 X).
- Lineup slots aren't role-based. Roles (AR/Flex, SMG) come from List2.0 U:V, never inferred.
- Rosters lock at the start of the period's first match.
- No saved lineup → last period's starters.
- **Auto-sub:** a starter with no maps in the period is replaced by the higher-scoring bench player who played; owner
  told on Discord. If neither bench player played, the slot scores 0 ("for now").
- AM player whose team isn't in the period's matches → "Didn't qualify" (shown after the period's first match).

Results and standings

- Regular-season results use unrounded totals. Exact tie → each team gets half a win (shown W–L–T).
- Playoff exact tie → higher seed wins ("for now").
- **Rank:** win % (tie = half) → Final Points For (unrounded) → head-to-head. Final results only (Standings 2.0 W). Top 4 make the playoffs.
- PF/PA include Provisional weeks; W–L, Streak, Move and playoff status are Final-only.
- BP corrections after Final **do** change the result.
- Standings 2.0 over/under threshold is 340 (raised with the Hijack change).

Transactions: section 7 (waivers/FA) and section 8 (trades).

Pending decisions (not approved yet as of Dec 15, 2026): manager-grade method (PR #105 merged, method awaiting OK),
live matchup progress method (PR #106 open), lineup opportunity note method, playoff rules review near season end.

---

## 11. What changed since the original FGBF Season Playbook

The original playbook (pasted Dec 9, 2026) was written for ChatGPT as the hourly scorer. Superseded items:

| Playbook said | Now |
|---|---|
| ChatGPT hourly task checks BP and writes scores | **Deleted.** `Stats.gs` types raw stats every 15 min; formulas score. ChatGPT is read-only, on request (Dec 11) |
| S&D plants/defuses entered by hand and preserved | Taken automatically from BP (`Stats.gs`; report in `SnD Objectives`) (Dec 10–11) |
| ChatGPT audits and hands off the period | `Audit.gs` marks Final on its own, holds + flags only on failure (Dec 11) |
| ChatGPT maintains "Copy of average2.0" | Tab is `average2.0`, kept by `AverageFill.gs` (Dec 11) |
| Lineups from private files typed by scorer | Site lineup form → Lineup Submissions → `LineupLock.gs` at lock (Dec 10–11) |
| Waivers via Google Form, processed by hand | Site Moves tab, script runs claims in rolling order (Dec 14) |
| No trade system | Site trades with anonymous 4-of-6 veto (Dec 11) |
| Hijack 1.25K − 0.8D + 0.1·data | 1.5K − 0.9D + 0.1·data, all 23 tabs (Dec 13) |
| Rank: wins → PF → H2H | Win % (tie = half) → Final PF → H2H (Dec 13) |
| 7 series per team in a tab | 12 series (overflow blocks DB:ET) (Dec 13) |
| Period/event ids kept by hand | Read from Season Setup A2:H24 (Dec 10) |
| (not covered) | Pro/AM rule, auto-sub, tie = half win, corrections apply, Discord pings, roster news, estimates, all-play, grades, history/Hall of Fame |

---

## 12. Known bugs, unfinished features and technical debt

Unfinished / open

- **Future-period upkeep (needed before Minor 1, Jan 8, 2027):** no script yet adds new teams/players to List2.0, scoring
  tabs (new qualified teams, spare rows) and average2.0 for later periods. Tabs 1.1…EWC were pre-built with Kickoff's 16
  teams. Watch this when Minor 1's bracket is posted.
- average2.0 series columns M:CG may run out over the full season.
- '1-8 2027' column C (Kickoff ranks) is still typed values.
- Open PRs: #102 (calm Christmas look), #106 (live matchup progress, method awaiting approval).
- Manager grades method not yet approved; lineup opportunity note (feed-side start/sit) proposed, not built; the
  site-side `startSit()` ranking in `app.js` is forecast logic that should move to the feed.
- Fantasy team names/logos exist only for AR (ClaudAR), Ilya (GLAM) and Shah (logo only).
- Roles unknown for a few players (IconZ, Nate, Manny, Ruper, Prodahh).
- Hall of Fame: champions of 2024/2025 inferred from playoff finals (needs commissioner confirmation); 2021 AR and 2023 Ilya verified from finals. The commissioner confirmed Ilya’s 2020 DraftBuff title. Keep titleOnly seasons out of match totals and percentages.
- Old Google waiver form still accepting responses (unconfirmed).

Known issues / limits

- Feed rebuild opens the whole workbook (45–60 s); writes wait 5–10 s for recalc. Mitigated with a 6 h kept copy,
  5-minute fresh rebuilds and cached tab snapshots. A separate small sheet for trades/claims was declined "for now".
- Apps Script trigger quota 90 min/day; no faster triggers possible.
- `data/static.json` BP times and transfers are a static fallback; refresh with `tools/bp_refresh.py`.
- Player name aliases (Nemensions/Nemi, TJHaly/Teej, Scrappy/Scrap, Deceives/Decieves) must be added in **both**
  `js/config.js` `playerAliases` and the scripts' alias maps (`Stats.gs`, `SnD.gs`, `Estimates.gs`, `Roster.gs` BP_TAGS).
- `feed/Roster.gs` and `js/flags.js` duplicate the flag rules; keep them in step.
- `feed/README.md` "What it reads" table is out of date (the header comment of `Code.gs` is current).
- Editor quirk: `setValue` on a non-active Monaco model only saves after a real keystroke.
- Every owner's lineup save time is public (by design, PR #92).

### PostgreSQL migration plans

No PostgreSQL (or other database) work exists. The commissioner floated moving off Sheets "in future" (Dec 11, 2026).
Advice on record: **not mid-season**; consider it for the 2027–28 offseason. It would require scoring in code instead of
sheet formulas, a commissioner admin screen (which would change the current read-only, no-login rule), and a data
migration. Schema, hosting and timeline: **Unknown / not planned yet.** Until then, Apps Script stays the sole writer
of the scoring tabs.

---

## 13. Local development, testing, deployment and rollback

### Local development

```bash
git clone https://github.com/arehman1998/fgbf.git && cd fgbf
python3 -m http.server 8000      # then open http://localhost:8000/
```

- The site reads the live feed by default (`feedUrl` in `js/config.js`). To work offline, set `feedUrl: ""` locally
  (shows `data/sample.json` with a "Snapshot, not live" banner). Don't commit that change.
- Test at **360 px** wide (browser dev tools device mode) and on desktop.
- No build step, no package manager, run `node tests/free-agent.cjs` for mocked free-agent coverage.
- Apps Script can't run locally; use the editor's `preview*` functions (they log and write nothing).

### Testing checklist (before merging)

- `node --check js/*.js` for syntax; load every page at 360 px with no console errors.
- No private fields in the feed or site (emails, PINs, claims, Private Lineup picks, Commissioner Desk, Proposed trades).
- All times in ET; every score shows a status (Upcoming / Live / Provisional / Final …); AR/Flex blue, SMG green, bench italic.
- Scripts: run the relevant `preview*` function, then check the Executions log and the Stats Fill tab.

### Deploying the site

1. Branch → pull request → merge to `main`. GitHub Pages republishes `main` within a few minutes.
2. On every deploy bump the `?v=` timestamp in `index.html` **and** `VERSION` in `sw.js` (Pages caches ~10 min).
3. Check: open the site, confirm "Last updated" moves and the new change shows.

### Deploying scripts

1. Merge the PR. List exactly which `feed/*.gs` files changed.
2. Open the editor, paste each changed file from GitHub `main` over the editor file of the same name (new file: **+ → Script** with the same name), Save.
3. If the web app is affected (`Code`, `Lineups`, `Trades`, `Moves`, or anything they call): **Deploy → Manage deployments → pencil → New version → Deploy** (same `/exec`).
   Trigger-only code (Stats, Audit, Discord ticks) runs the saved code without redeploying, but redeploying is harmless.
4. Check: open `/exec` (JSON with `"live": true`), run the relevant `preview*`, read the Executions log.

### Rollback

- **Site:** revert the merge on GitHub (`git revert -m 1 <merge sha>` → PR → merge). Pages republishes.
- **Web app:** Deploy → Manage deployments → pencil → Version: pick the previous version → Deploy (same URL).
- **Trigger code:** paste the previous file version from GitHub history (`https://github.com/arehman1998/fgbf/blob/<old sha>/feed/<File>.gs`) and Save. To stop a runaway job, run `stopStats()` / `stopDiscord()` or delete the trigger.
- **Workbook:** File → Version history (restore a named version or copy back a range). Undo a formula change with the same find/replace in reverse (e.g. the Hijack change).

---

## 14. Rules for ChatGPT: don't interfere with the automations

1. **Never write scores or raw stats.** Don't type K/D/objectives/map counts into scoring tabs; `Stats.gs` owns them and a hand entry double-counts.
2. **Never edit formulas** in scoring tabs, Standings 2.0, Lineup Center, List2.0, average2.0 or '1-8 2027' unless the commissioner asks for that exact change.
3. **Never recreate the hourly scorer** or any scheduled ChatGPT task that writes to the workbook.
4. **Don't decide results.** W/L/T, Provisional/Final and rank come from Standings 2.0. Don't mark a week Final by hand; if asked, use `finishWeekNow()` after checking BP.
5. **Don't rename or move tabs, headers or blocks** (section 4.3). Don't reorder Standings 2.0 rows by hand (`rankLeagueNow()` does it).
6. **Don't edit Season Setup rows 2–24 or 29–44** except to add/fix a period or logo the commissioner approves (scripts read them).
7. **Don't touch rosters during a Moves claim run**, and don't process waivers by hand: Moves.gs does it. Trades are applied by Trades.gs, never by hand (section 8).
8. **Don't open or quote private data:** Commissioner Waivers, Private Lineup picks, Waiver Claims, Script properties, `veto:*` voters, owner emails, PINs, webhook URL.
9. **Don't create, delete or duplicate triggers**, and don't run `makePins` (it replaces every PIN). Use the `setup*` / `stop*` functions only when asked.
10. **Don't create a new web app deployment** (new URL breaks the site); always "New version" on the existing one.
11. **Don't click "Save script properties" on a stale settings page.**
12. **Don't post to Discord** or change `DISCORD_MENTION` without the commissioner's ask.
13. **Don't change the GitHub repo outside a branch + PR**, and don't put secrets in it.
14. **Ask before any irreversible change** (bulk deletes, protection changes, roster edits, formula find/replace).
15. **The scoring-period rules, tie rules and roster rules in section 10 are final unless the commissioner changes them.** Never invent scoring rules, tiebreakers, roster rules, team names or logos.
16. If something looks wrong, **report it** (with the tab, cell and BP match id) instead of fixing it silently.

---

### Transaction reliability · Version 37

Lineups.gs, Trades.gs and Moves.gs were deployed together on the existing web app deployment. Lineups.gs defines ownerLock_ for all three. No trigger, scoring, property or URL changes. Compare owner lock waits with doPost duration in Executions. A 1.5 second lock timeout rejects before writing. It does not bound total latency.

Moves opens batch the claims, standings, rosters and player pool. Warm trade opens batch live offers and rosters. Vote totals refresh every five seconds during visible reviews. The browser waits for a receipt and never retries an ambiguous write automatically. Existing pickup receipts and scheduled Discord retries remain in use. Run all tests/*.cjs with Node. Production timing, trigger runs and Discord delivery need live verification.

### Shared owner login · December 16

Website and installed app only. Keep Apps Script Version 37. Sign in from any owner screen. The first successful response unlocks that screen and starts two parallel read-only requests. The PIN stays in page memory and each request still uses the existing server checks. Sign out before sharing a device. Reloading the page clears the session. After 30 minutes the session expires once any active write finishes. Returning to a screen after 45 seconds rechecks its data unless a draft or error needs attention. Use Refresh to retry a failed preload.

Check the browser console for FGBF open timings by screen. The first open can still take several seconds. Verify on desktop and mobile after deployment. No new scripts, triggers or URLs.

### Player team logos · December 16

The shared roleBadge helper places a separate pro team logo before the role. Use playerName when the row also has roleBadge, or playerLabel for inline names without roles. Name-only labels use current team data even in historical text. Missing team assignments leave the spot empty. Run node tests/player-crests.cjs to check local team assets and the four dashboard starters. Website only, no script deployment.

### Optional OneSignal push notifications · December 16

**Installed and live (checked December 24, 2026: `?pushConfig=1` returns available, not test-only).** Sending still depends on PUSH_MODE and both OneSignal properties. Real delivery to a phone has not been re-verified.  See [Push setup](feed/PUSH.md). The separate worker scope /fgbf/push/onesignal/ preserves the offline worker. Owners explicitly enroll each device with their normal PIN; only subscription IDs and verified owner IDs are stored in private Script properties. No PIN, offer, claim or player details go to OneSignal. Generic messages are queued from confirmed existing events and drained by discordTick after its existing work and locks. No new triggers or sheet changes. Test mode restricts enrollment and test delivery to AR. Set PUSH_MODE=off to disable sending immediately. Live phone delivery is not verified until the commissioner confirms the test.

### Persistent account sign-in (pending deployment)

Existing PINs remain the owner credential. The website and installed PWA offer a sign-in page, guest access and an Account link; the existing homepage is unchanged. A successful PIN login creates an owner-bound session (30 minutes or 14 days with explicit Remember this device). The browser stores only the remembered token, never the PIN. The server stores up to six token digests per owner in private Script properties; each credential is tied to the current PIN, is checked on every action and expires independently. Logout revokes that token; if offline, local sign-out warns that server revocation could not be confirmed. Guest access is still read-only. Alerts remain explicit opt-in; sign out does not automatically disable device notifications.

Install updated Lineups.gs, Trades.gs and Moves.gs together and deploy a new version on the existing URL BEFORE merging the matching website PR. The backend remains compatible with existing PIN clients, and session routes require the new code. Do not create triggers, modify scores or change PINs. Test with an authorized owner: login, remembered reload, tab navigation, guest, logout and owner isolation, push setup, and expired session handling. Roll back the website first, then the existing backend version; remove session properties only if specifically authorized.

### Manual period readiness preflight · December 16

Added `feed/Readiness.gs` and `tests/period-readiness.cjs`. Run `previewMinor1Readiness()` for min1.2 or `previewNextPeriodReadiness()` for the next active/ready period. Reports missing/inconsistent player rows, duplicate blocks, List2.0/average2.0 coverage, scheduled team mappings/logo names, and current scoring/average series capacity. Uses existing schedule and Matchup Center mappings, so incomplete brackets and unverified future rosters are explicitly preliminary, not a readiness pass. No writes, notifications, triggers, score logic changes, or automatic template expansion. Current workbook read: Minor 1 has 16 prebuilt blocks (48 mode headers); average2.0 is capped at M:CG (73 series columns). Live Apps Script preview remains to be run after commissioner installs the new standalone file. No web-app redeployment needed. Ten mocked readiness cases and syntax checks passed locally. Any structural roster/formula/column change requires separate commissioner approval and a verified bracket.

### Player performance dashboard · December 17

Player clicks from Stats, Event and Matchup share period score, series/map history, weighted season K/D, official season series average, event/season rank, recent form and per-mode kills, deaths, objective and rate cards. Stats selection carries the selected period; general player profiles offer a period selector. The new js/player-dashboard.js module aggregates recorded map data; no scoring writes or formula changes. Historical final periods load serially only while a player dashboard is visible through the existing scoringPeriod endpoint and in-memory archive cache. Incomplete coverage is labeled, failed archive loads can be retried, and ranks use scored players/series on record. No Apps Script redeployment, notifications, triggers or backend changes. Run tests/player-dashboard.cjs and the existing frontend suite before merging; confirm desktop/mobile layout after publication.

## 15. Keeping this handoff current

- **Every significant PR must update this file in the same PR**: new or changed script files, triggers, Script
  properties, workbook tabs/columns, rules, workflows, deployment steps, or known issues. Update the "Last updated"
  line at the top.
- Add rule changes to section 10 with the date the commissioner approved them, and to section 11 if they replace a playbook rule.
- When a PR is merged and its scripts are installed, remove it from the "Install status" note in section 2.3 and bump the known web app version in 2.2.
- When an open item in section 12 is done, delete it (or move it to section 11).
- Never add secrets; add the **name** of the Script property instead.


## Commissioner usage approval preference (Dec 17, 2026)

At the start of each new chat, before generating the requested work, state the expected credit/usage cost and ask for approval. If exact credits are unavailable, say so rather than inventing a number; provide a qualitative estimate and the lowest-usage useful approach. A clear "continue" or "do it now" authorizes the stated work. Avoid repeating completed tests, checkpoint long work, and provide a short handoff before the context/usage grows unnecessarily. This preference is intended for all projects and future chats; it is recorded here for FGBF continuity, not a change to account-wide ChatGPT settings.

## Issue 146 status (Dec 18, 2026, draft PR 149)

AM intake is now per team: a qualified AM team is installed and its new players registered as soon as BP lists it in the target event on two polls 10+ minutes apart and its BP team page shows four stable player IDs, without waiting for all four berths (commissioner chose BP-only on Dec 18; the CDL bracket is not a supported public source). Details, placement rules and test status: `feed/NEW_AM.md` (section "Per-team intake", Dec 18). Reviewed manifest fallback accepts 1–4 teams. Native mixed-workbook installer test PASSED Dec 18 (run #4, after fixing the "Complete" period status and template-row bugs it found). Dec 23: future Pro-Am tabs (Minor 2, Major 2, Minor 3) verified identical to min1.2; native isolated AM claim award/recovery PASSED (20/20). Still open: desktop/installed-PWA owner regression against an isolated backend. All feature flags remain off; not merged or deployed.

## App cleanup · December 24, 2026

- Bottom nav: Matchup (still the launch page), **Home** (`#home`, `#myteam` is an alias), Players, League, Manage. Event moved to Players > Event (`#event` links still work).
- No automatic sign-in redirect; visitors see scores first. Sign-in is asked only to make changes.
- The big header button shows only for waiver claims, the last 48 hours before a lock, or a live matchup; otherwise a small Waivers link.
- Lineup: tap a starter and a bench player to swap (replaces the dropdowns). Same `save` action and checks.
- Stats has a player search. The public move list no longer shows the Transactions "Note" column (it is still in the feed, so keep private text out of it).
- `discordTick` now rebuilds the feed copy once it is 3 hours old (`keepFeedWarm_` in `Discord.gs`), so quiet weeks don't leave a cold, slow first load. Needs `Discord.gs` pasted into the editor.

# FGBF 2027: technical handoff

Last updated: **December 24, 2026**. Checked that day against the code on `main`, the live feed and the workbook formulas.
Items marked *(notes)* come from project notes and were not re-checked in the live script editor.
An assistant without commissioner approval to change things (ChatGPT) is read-only: review, drafting and test checklists.

Read this before touching the workbook, the Apps Script project, the website or Discord. **Section 14 is the list of
rules that keep the running season safe.** This file holds current facts only; older decisions and diary entries are in
this file's GitHub history. It never contains PINs, tokens, webhook URLs or other secrets.

1 [Big picture](#1-big-picture) · 2 [Apps Script](#2-apps-script) · 3 [Website](#3-website) · 4 [Workbook](#4-workbook) ·
5 [Scoring](#5-scoring) · 6 [Lineups](#6-lineups) · 7 [Waivers and free agency](#7-waivers-and-free-agency) · 8 [Trades](#8-trades) ·
9 [Notifications](#9-notifications) · 10 [League rules](#10-league-rules) · 11 [Playbook changes](#11-playbook-changes) ·
12 [Open items and limits](#12-open-items-and-limits) · 13 [Test, deploy, roll back](#13-test-deploy-roll-back) ·
14 [Safety rules](#14-safety-rules) · 15 [Keeping this current](#15-keeping-this-current) · 16 [New backend and switch plan](#16-new-backend-and-switch-plan)

---

## 1. Big picture

```
Breaking Point ──► Apps Script "FGBF public feed" ──► Workbook "FGBF 2027" (formulas do all scoring)
                        │  time triggers + web app /exec ◄── reads finished values
                        ├──► Website (GitHub Pages): JSON feed; PIN-checked owner forms post back
                        └──► Discord webhook, optional OneSignal phone alerts
```

- **The workbook is the official record.** Scores, totals, W–L, Provisional/Final and standings come from its formulas.
- **Apps Script is the only automated writer.** It types raw stats, never scores. No AI scores anything.
- **The website only displays results.** Its only writes are owner forms (lineup, trades, moves, alert sign-up, chat).
- **An AI assistant's role** is to explain, review and build through pull requests. It doesn't score, process moves or deploy.

| What | Where |
|---|---|
| Commissioner, repo owner | Abdul Rehman (GitHub `arehman1998`), owner AR, team "ClaudAR" |
| Owners | AR, Chin, Huq, Ilya, Lij, Roho, Shah, Tan (team id = lowercase) |
| Repository | <https://github.com/arehman1998/fgbf>; `main` is the live site |
| Site | <https://arehman1998.github.io/fgbf/> |
| Workbook id | `16wbxrZbeQEJnjivgmYhmzOSRuZexzwawpEf-R5X0Wps` |
| Stats source | <https://breakingpoint.gg> (BP) |
| Discord | <https://discord.gg/mdhmX47kX> |

## 2. Apps Script

One standalone project, **FGBF public feed** (not under the workbook's Extensions menu). It runs as the commissioner, in
`America/New_York`, with the Sheets v4 advanced service on.

- [Editor](https://script.google.com/home/projects/1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD/edit) ·
  [Executions log](https://script.google.com/home/projects/1ybmyyZ7FkRbBnXk6Ov7_9AKwyCXwuQO_5hjPLXEMTOu1ZFK11z6UWbnD/executions)
- The web app URL is `feedUrl` in [`js/config.js`](js/config.js). Access: Anyone. Version 54 was deployed December 25, 10:21 PM ET (backend switch: a workbook roster listing a player twice stops it; off while `BACKEND_MODE` is empty).
- GitHub `main` is the source of truth. On December 24 all 25 saved script files matched it.
- Since December 24 the commissioner has Claude merge its own tested pull requests and paste scripts, until he says otherwise.
- `TurnOnNewAm.gs`, a one-time switch helper, is installed live but is not in this repository *(notes)*.

### 2.1 Web app requests

| Request | Returns |
|---|---|
| `GET /exec` | Feed JSON from the kept copy (kept up to 6 hours) |
| `?fresh=1` | Rebuilds the feed if the copy is over 5 minutes old |
| `?scoringPeriod=<tab>` | A Final period's scoring archive |
| `?looks=1` | Owner-chosen team names and logos (`Teams.gs`) |
| `?trade=1&a=&b=&give=&get=` | Trade analyzer estimate |
| `?voteTotals=1`, `?pushConfig=1` | Veto counts; public alert settings |
| `POST` | Sign-in, lineup, trades, moves and alert sign-up; each checks a PIN or session |

### 2.2 Files

| File in [`feed/`](feed/) | Job | Writes to |
|---|---|---|
| `Code` | Builds the public feed from fixed ranges; BP match list | – |
| `Periods` | Reads Season Setup; maps a match to a period by event id **and** date | – |
| `Stats` | `refreshStats` hub; types K, D, third stat, map count, opponent, logo | Scoring tabs (raw cells), Stats Fill |
| `LineupLock` | Copies saved lineups at the first match | Scoring tab R1:Z12, Standings 2.0 S, Lineup Center A5 |
| `Audit` | Weekly checks, auto-sub, Final, handoff; `finishWeekNow()` | Standings 2.0 S, Season Setup H, Lineup Center, lineup area |
| `Standings` | Reorders teams to match the Rank column | Standings 2.0 A2:A9, Waiver |
| `AverageFill` | Adds each series to season averages | average2.0 (empty cells); `fixStageAverages()` ran December 24 |
| `SnD` | Plants and defuses report | SnD Objectives |
| `FastRead` | Batched Sheets API reads for the feed rebuild (about 8 s instead of 65 s); `Code.gs` falls back to reading cell by cell. `compareFeedReads` checks both give the same feed | Read only |
| `Lineups` | POST router, PINs, sessions, lineup form | Private Lineup files, Lineup Submissions |
| `Trades` | Offers, vetoes, processing, analyzer | Trade Proposals, rosters, Transactions |
| `Moves` | Claims, free agency, claim run. Design: [`MOVES.md`](feed/MOVES.md) | Waiver Claims, Rosters 2.0, Private Lineup files, Lineup Submissions, Transactions, waiver order |
| `Discord` | `discordTick` hub; reminders and posts | – |
| `Push` | Optional phone alerts. Setup: [`PUSH.md`](feed/PUSH.md) | Script properties |
| `Roster` | Benched, dropped or moved pro players | – |
| `Estimates`, `AllPlay`, `Grades` | Unofficial projections, all-play and weekly grades | Script properties |
| `Readiness` | `previewNextPeriodReadiness()`: read-only check of the next period's tabs | – |
| `NewAm`, `NewAmDiscovery`, `NewAmQualification`, `NewAmRegistration`, `NewAmStructure` | Automatic AM team setup and 48-hour claim windows. Log: [`NEW_AM.md`](feed/NEW_AM.md) | Scoring tabs, average2.0, List2.0, Matchup Center, Season Setup logos, Waiver Claims |
| `Backend` | The switch to the new backend: stops owner changes here, then copies the backend's rosters, moves, waiver order and locked starters into the workbook. Also watches the backend for outages in every mode. **Off** (section 16) | Rosters 2.0, Private Lineup files, Lineup Submissions, Transactions, waiver order; only when live |
| `NewAmFaceit`, `NewAmStaging` | Optional monitor (off); isolated test helpers | Test workbooks only |

### 2.3 Triggers

| Handler | Every | Create / stop | Order of work |
|---|---|---|---|
| `refreshStats` | 15 min | `setupStats` / `stopStats` | Lineup lock → stats → correction alerts → averages → audit → feed rebuild |
| `discordTick` | 5 min | `setupDiscord` / `stopDiscord` | Keep feed warm → trades → moves → lock reminder → news and roster checks → phone alerts → AM discovery. With `BACKEND_MODE` live, the backend copy replaces trades and moves |
| `refreshSnD` | 15 min | `setupSnD` / Triggers page | S&D report |

Expect exactly one of each. The account has 90 minutes of trigger time a day, so don't add faster ones.

### 2.4 Script properties

Secrets live only in **Project Settings → Script properties**. The project has more than 50 properties, so the settings
page can't add new ones; set them from code *(notes)*. Never press Save on a settings page that was open before another change.

- **Secret:** `PIN_<OWNER>`, `DISCORD_WEBHOOK`, `ONESIGNAL_REST_API_KEY`, `FACEIT_API_KEY`, session digests, `veto:*` voters.
- **Settings:** `SHEET_ID`, `STATIC_URL`, `DISCORD_MENTION`, `DISCORD_USER_<OWNER>`, `TRANSFERS_SINCE`, `PUSH_MODE` (off, test, live), `ONESIGNAL_APP_ID`.
- **AM switches:** `NEW_AM_DISCOVERY_ENABLED` and `NEW_AM_STRUCTURE_ENABLED` are **on** since December 23 *(notes)*. The FACEIT and primary monitors are off.
- **Backend switch:** `BACKEND_MODE` (empty = the workbook runs the league, `closed`, `live`), `BACKEND_COPY` (last copy), optional `BACKEND_FEED_URL`. Change the mode only with the steps in `Backend.gs`.
- **Script state, don't edit:** `finalDone:*`, `auditHeld:*`, `lineupsDone:*`, `claimsRun:*`, `est:*`, `grades:*`, `dc:*`, `newAm:*`.

## 3. Website

Static HTML, CSS and JavaScript on GitHub Pages. No build step, framework or tracking. Phone first (360 px), installable.
The OneSignal library is used only for optional alerts.

| File | Job |
|---|---|
| [`js/config.js`](js/config.js) | Feed URL, names, logos, aliases, scoring text, colours |
| [`js/adapter.js`](js/adapter.js) | Loads, validates and merges data; works out the next period |
| [`js/feedmap.js`](js/feedmap.js) | Sheet ranges → one normalized object |
| [`js/chat.js`](js/chat.js) | League chat and direct messages (`#chat`); script side is `feed/Chat.gs` |
| [`js/app.js`](js/app.js) | Pages; reuse `pstate()`, `pscoreParts()` and `totalTxt()` for any score |
| [`js/cdl-events.js`](js/cdl-events.js), [`js/player-dashboard.js`](js/player-dashboard.js) | Event results and CDL standings; player cards |
| [`js/flags.js`](js/flags.js) | Player flags; same rules as `Roster.gs` |
| [`js/push.js`](js/push.js), [`push/onesignal/`](push/onesignal/) | Alert sign-up; its worker is separate from `sw.js` |
| [`data/static.json`](data/static.json) | Crest colours, Kickoff schedule, BP fallback, draft copy |
| [`data/history.json`](data/history.json) | 2020 title and the 2021, 2023, 2024 and 2025 seasons |
| [`data/sample.json`](data/sample.json) | Offline preview only |

**Data flow.** The page asks for the kept feed, then `?fresh=1`, and checks again every 60 seconds. If the feed fails it
keeps a recent copy or shows "Scores temporarily unavailable" with the last-updated time.

**Next period and lock.** These come from Season Setup dates and BP match times. The active period is "next" until its
first match; then the following one is. With no BP match posted, the site shows the date and "time TBA".

**Player page** (`#player/<name>`, `playerPage()` in `app.js`): news (Player Status note, Breaking Point moves, league adds,
drops and processed trades), season averages and the game log. Linked from the player pop-up. Feed fields only; no script change.

**Pages** (FGBF look, 2026-12-24; styles in [`css/redesign.css`](css/redesign.css), loaded after `site.css`). Bottom tabs:
Matchup (launch page), Team (Roster, Lineup, Moves, Trades; `#roster/<id>` shows another team), Players (Search/Leaders =
`#stats`, Free agents = `#players`, Schedule, Trade; Event and Compare sit under Leaders) and League (Standings, Playoffs =
`#odds` with the playoff picture and bracket, Activity = `#activity`, History; Power rankings (with all-play on the same
page) and All rosters sit under Standings; recap and hall of fame under History; the draft board opens from Draft recap;
How scoring works is linked from the footer). Long explanations are folded behind "How this works". The "+" on a free agent only opens the Moves add form with that player
picked. The Christmas theme is off (`config.js` `christmas.on`).

**PC and browser** (Abdul picked layout "A", 2026-12-24). At 1100px and wider, [`css/desktop.css`](css/desktop.css) swaps
the bottom tabs for a left menu (`#dnav` in `index.html`), shows all four matchups above the head-to-head
(`matchupStrip`), shows All scores as a two-by-two grid of all matchups (`scoreGrid`) with every pro player grouped by pro team below
it (`proGrid`: teams by series record in that event, then CDL standings), adds each player's match days to the matchup cards, and keeps a right rail (`sideView`). Below 1100px
nothing changes; desktop-only elements carry the class `d-only`.
On Lineup, Moves and Trades the rail is hidden and the page splits into two columns (`.dcols`/`.dc` wrappers in `js/app.js`, `display:contents`
on phones). On Chat the conversations are a list down the left, beside the messages.

**Chat** (2026-12-24). League tab > Chat, or the speech-bubble button. One league room and a direct thread per pair of
owners, behind the PIN sign-in. Messages live in a private spreadsheet, "FGBF Chat (private)", created by `Chat.gs` on
the first message (`CHAT_SHEET_ID`, `CHAT_SEQ` script properties), never in the league workbook or the public feed.
The commissioner can read them, direct ones included, and can delete a row to remove a message. The site checks every
12 seconds with Chat open and every 90 seconds elsewhere.
A new message also sends a phone alert at once to the other enrolled owners (no text or names; at most one per
conversation every 5 minutes for the league room, 1 minute for direct messages). Do not quote direct messages to anyone.

**Team logo and name** (2026-12-24). Team > Roster > "Edit logo & name" (`#look`), behind the PIN sign-in. Owners
pick a gallery picture (`logos/gallery/`), upload one (shrunk in the browser to a small square JPEG) or keep the default
set in `config.js` `teamNames`. `feed/Teams.gs` stores each choice in a `TEAM_LOOK_<ID>` script property; the feed carries
`teamRev`, and pages fetch `?looks=1` when it changes. Display only: scripts, the workbook and Discord keep owner names.
The commissioner (`ar`) can reset any team from the same page.

**Sign-in.** Visitors browse freely. A PIN is needed only to make changes. "Remember this device" lasts 14 days, otherwise
30 minutes. The browser keeps a session token, never the PIN.

**Display rules.** AR/Flex names blue, SMG green, always with a text tag; bench names italic and apart; live scores to two
decimals and visually separate from records; W–L, with a third number only after a finalized tie; "decided on unrounded
score" when rounded totals match; all times ET; estimates labelled; no sheet jargon in owner-facing text.

**New backend feed (December 24, not in use):** `js/adapter.js` also accepts the feed served by the private backend,
which arrives already mapped, with period rows and matches under `side`. `feedUrl` still points at Apps Script.
Adding `?backend=1` to the site address previews the new backend (`js/backend.js`): its feed, Google sign-in, lineups,
moves, trades, chat, team names and logos, and phone alerts (browser Web Push through `push/backend/sw.js`, not OneSignal).
Saves there are practice and never reach the workbook. Add `&league=test` to use the Test league, where moves are on.
Each league goes by the fixed id in `js/config.js`, never its name, and has its own feed address (`/feed`, `/feed/test`)
and its own saved copies in the browser. A lineup save names the period the page was showing and is refused if another one
is open. A claim, pickup, trade or vote carries a request id; the backend keeps its answer, so a repeat is done once.
At the switch every owner turns alerts on again.

**New look (preview, approved January 1, 2027).** Adding `?look=new` shows the redesign in progress on that browser and
`?look=old` turns it off; nobody else sees a change. It is built one screen per pull request in `css/look.css`, every rule
under `html.look-new`, with no change to requests, scoring, waivers, sign-in or permissions (`tests/new-look.cjs`
compares what the page sends in both looks). Built so far: colours and badges; the shell (five phone tabs with
Stats, which holds Player stats, Event and Compare; Sign out only in the account menu that opens from the header picture); Matchup (one card of
player rows, bench in a dashed box, estimates under a dashed Estimate label, season averages shown without the sheet's
colour bands until games start, a next-match line per player on phones); Team home (`homeNew` in `js/app.js`: team card with an Edit button, a this-week card with the period badge, the feed's
estimate and the lock countdown, which replaces the header countdown on this screen only, four shortcuts, starters in one card and the bench in a dashed box,
the three-day strip on PC and a next-match line on phones, the league rail on the right from 1100px); Lineup (`lineupNew` in `js/app.js`: a "Signed in as" bar with Refresh, a status card with the period, its badge, the owner service's lock time as a countdown and the feed's last save, which replaces the header countdown on this screen too, starters in one card and the bench in a dashed box with a next-match line each, a "Swap in for" button on each bench player once a starter is tapped, Cancel swap, and the start/sit helper in a dashed Estimate box with the full ranking folded away; same swap taps and the same `save` request; helper beside the lineup from 1400px, league rail on the right from 1100px); Moves (`movesNew` in `js/app.js`: the same waiver card with the period named, the waiver order with an orange line under yours, your claims with 44px up, down and Cancel claim buttons, the same add/drop form with the reason under a disabled button, a short list of the five best available players by season average that links to Free agents, your roster with season averages, and latest moves as plain rows with the same filters; same `moves_*` requests; on PC the waiver order and latest moves run down the right from 1100px and the two columns start at 1400px); Trades (`tradesNew` in `js/app.js`: one line saying what is under review, offers to answer, votes with a four-part veto bar, the same offer form with players as tappable chips, recent trades and the rules behind "Trade rules"; same `trade_*` requests; two columns on tablet and from 1400px, league rail on the right from 1100px); Team logo and name (`lookView`: one card with the picture and name preview, a four-column picture grid, the browser file box replaced by an "Upload your own picture" button, Use the default picture and Save; same `team_save` and `team_reset` requests; league rail on the right from 1100px, no header countdown); Sign-in (look only: the signed-out screen keeps the header and tabs, one card with the same team, PIN, remember and guest controls, the two buttons side by side from 700px; `css/signin.css` applies to the current look only); Alerts (`alertsNew` in `js/app.js`: the screen is titled Alerts without the Team tabs, a Phone alerts card worded by `js/push.js` that shows no set-up button when the browser has blocked alerts, one card each for trades, waivers and lineup with an unread count that stays until you leave the screen, and on PC two columns with the league rail on the right; same alerts and the same alert sign-up requests).
League screens (`look.css` only, no markup change): Standings, Playoffs, Activity, History and the pages under them (Power rankings, All rosters, How scoring works, Recap, Hall of Fame, Draft board); outlined page chips, cards with divided rows, round crests, estimates and manager grades in neutral dashed boxes, gold playoff markers, green win streaks, season averages and estimates without the sheet's colour bands; Chat (`js/chat.js`: a "Signed in as" bar, rooms in a four-across grid on phones and down the left on PC, plain message rows with an orange line on yours, message box inside the card, standings on the right from 1100px; Sign out only in the account menu; same `chat_*` requests); Player page (`playerNew` in `js/app.js`: a player card with Watch and Compare, the current period with the next match and its badge, news, four season numbers over a bar chart of the last eight series, splits, a game log with win/loss orbs and above/below average; map-stat totals and mode cards appear only once map stats exist; no per-map win/loss because the feed has none; on PC the league rail shows standings and recent moves, not waiver order).
When `css/look.css` changes, move the number in its `?look=` address in `js/config.js` forward. `tools/look/shots.cjs <folder>` makes before and after screenshots. Making
it the default needs the commissioner's yes. Roll back: revert the pull request and move `?v=` on `js/config.js` and
`VERSION` in `sw.js` forward.

## 4. Workbook

### 4.1 Tabs in use

| Tab | Holds |
|---|---|
| Season Setup | A2:H24 periods (name, BP event, dates, tab, status); I online or LAN; A29:B44 team logos, new ones added below |
| 23 scoring tabs, `min1.1` … `EWC 2027` | Raw stats, score formulas and the official lineup area |
| Standings 2.0 | A:L, V, W standings; M:T weekly results; U waiver order; schedule from row 11 |
| Lineup Center | Public view of the active tab; A5 lock note |
| Rosters 2.0 | **The only roster.** Owner blocks B, F, J, N; R free agents; U waivers; N19:N26 waiver order |
| List2.0 | A:I sorted list; K:S season and stage averages; U:X roles and Pro/AM |
| average2.0 | Points per series, M:GR; win/loss, stage, online and LAN averages |
| Matchup Center | J:K player → pro team; matchup forecast |
| Lineup Submissions, Transactions, Trade Proposals, Player Status | Saved lineups, moves, trades, manual player news |
| Stats Fill, SnD Objectives | Script reports |
| Waiver Claims (hidden) | **Private** claims and AM claim windows |
| 1-8 2027, Draft | Week 1 points and weekly ranks; draft board |

**Old tabs.** Rosters is retired. Free Agents & Waivers still reads it, so ignore both. FGBF Status stopped updating
December 6. Weekly Recap's roster archive stops after Kickoff. Standings, Rankings, w and Copy of min1.1 look unused.
Keep `2.0`: Rosters 2.0 reads two cells from it.

**Private.** Never publish Commissioner Desk, Roster Log, Waiver Claims, the eight Private Lineup files or Commissioner Waivers.

### 4.2 Layout the scripts depend on

- **Scoring tabs:** team blocks every 22 rows from row 26. HP header 27 (players 28–31), S&D 34 (35–38), Hijack 41 (42–45).
- **Map blocks:** points in column M + 5k; blocks 15–23 continue in DB:ET; the best-of-7 final uses CJ:CY.
- **Lineup area:** R1:Z12. Names and score links here are the official starters.
- **average2.0:** a label row, then an "Avg" row, then players. Labels must stay **text**: a number 1.1 doesn't match Season Setup's "1.1".
- **Headers found by name:** Move, Rank, Waiver, Points For, Points Against, Streak, Playoff status, Pro/AM.
- Scoring tabs and Private Lineup files are protected. Scripts write as the commissioner.

## 5. Scoring

1. `Stats.gs` types raw numbers once a map has a winner. It never overwrites formulas. Problems go to Stats Fill.
2. Formulas score each mode; a player's score is HP + S&D + Hijack. Four starters make the team total.
3. At the first match, `LineupLock.gs` copies lineups and marks the week Provisional.
4. After Monday 12:00 a.m. ET, `Audit.gs` checks matches, stats and lineups. If they pass, it applies auto-subs, marks
   Final, re-ranks and opens the next period. If not, it holds, posts once and retries.
5. BP corrections after Final still change the result and are posted to Discord.

| Mode | Formula |
|---|---|
| Hardpoint | (2·K − D + hill time ÷ 10) ÷ maps |
| Search & Destroy | (40·K − 10·D + 25·(plants + defuses)) ÷ rounds |
| Hijack | (1.5·K − 0.9·D + 0.1·data) ÷ maps |

`js/config.js` → `scoring` repeats these for explanation only. Change it if the sheet formulas change.

## 6. Lineups

- Four different players from the owner's roster, at most one AM. Five wrong PINs pause that team for 6 hours (guesses are counted one at a time, so sending many at once doesn't get past it).
- A save goes to the owner's Private Lineup file and Lineup Submissions. The site shows only the save time.
- **Tap to swap** (2026-12-24): "Swap players" on your own current matchup uses the same sign-in, private picks, save and
  lock as the Lineup page. Nothing is sent until Save lineup. Test: `tests/matchup-swap.cjs`.
- Locked from the period's first match until handoff. If the lock can't be read, saving is refused.
- No saved lineup means last period's starters. A starter no longer on the roster is replaced and reported.

## 7. Waivers and free agency

| Phase | When | Owners can |
|---|---|---|
| Locked | First match → handoff | Nothing |
| Claims | 24 hours from handoff, normally Monday | Rank up to 10 private add/drop claims |
| Claim run | Normally Tuesday 12:00 a.m. ET | – |
| Free agency | After the run → next lock | Add and drop at once, first come first served |

- Every add needs a drop. An AM can be replaced only by an AM (approved December 24). `Moves.gs` checks this when a claim is
  entered, again at the claim run, and on every free agent add.
- Rolling order: a winner moves to the back. In one run the first winner ends 8th, the next 7th.
- A player dropped in free agency is on waivers for 24 hours.
- New AM players get their own 48-hour claim window, closing at least 6 hours before the first match.
- Check Transactions before retrying a move that timed out. Never replay a completed move.

## 8. Trades

- Players only, equal counts, AM only for AM, no role limits. Offers close 24 hours before a lock.
- No trades for an eliminated team, and none after the 4.3 lock.
- After acceptance, a 24-hour review. Four of the six other owners can veto, anonymously. No commissioner veto.
- With fewer than four vetoes `Trades.gs` moves the players and logs it. Traded players count from the next period.

## 9. Notifications

- **Discord:** lock reminder one hour before a period's first match, pro roster news, trades, claim results, free agency
  opening, roster warnings, weekly results, audit holds and corrections. Keep posts short and ping only affected owners.
- **Phone alerts:** live since December, opt-in per device, with generic text only. Real delivery wasn't re-checked on
  December 24. Setting `PUSH_MODE` to `off` stops them.
- **Game day:** `discordTick` sends one phone alert per owner per day, about 15 minutes before the first series with one
  of their starters (Lineup Center). No Discord post. The site's Matchup page shows the series being played or next.
- The "no series left" Discord post is off; the site shows it instead.

## 10. League rules

- **Season:** weeks 1–19 (`min1.1` to `4.2`) are the regular season. 4.3 is the semifinals (1 v 4, 2 v 3) and Major 4 the
  final. Champs and EWC count for records only. EWC dates are unconfirmed. Prizes: $250 and $70.
- **Periods:** one BP event can cover several periods, such as 1247 for 1.1 to 1.4. Kickoff covered both December weekends.
- **Rosters:** six players, five Pro and one AM. Four start; the bench doesn't count.
- **Roles:** from List2.0 U:V. Never infer one. Iconz, Nate, Manny, Ruper and Prodahh have none.
- **Auto-sub:** a starter with no maps is replaced by the higher-scoring bench player who played, or scores 0 if neither did (for now).
- **AM team not in the event:** the player shows "Didn't qualify".
- **Ties:** decided on unrounded totals. A regular-season tie is half a win each. In the playoffs the higher seed wins (for now).
- **Rank:** win percentage, then Final points for, then head-to-head. The top four make the playoffs.
- Points for and against include Provisional weeks. Records, streaks and rank use Final weeks only.

## 11. Playbook changes

The Season Playbook of December 9, 2026 is background only. Where it differs, this file wins:

| Playbook | Now |
|---|---|
| ChatGPT scores hourly and hands off periods | Scripts and formulas do both |
| S&D plants and defuses typed by hand | Read from BP |
| Google Form waivers | Site Moves page |
| "Copy of average2.0" | `average2.0` |
| Hijack 1.25K − 0.8D | 1.5K − 0.9D + 0.1·data |

## 12. Open items and limits

- **average2.0 room (widened December 24):** series columns M:GR (188 series); new AM blocks can use rows 129–500. Scripts read the same 200 columns and 500 rows. The old-season formulas that sat in BU:CF were cleared.
- **AM setup is unproven with a real team.** Minor 1 (January 8) is its first live use. Watch Executions when BP lists the teams.
- **AM teams without a full BP roster:** on December 24, BP listed no roster for three of the four Kickoff AM teams. Such a team is
  skipped and retried, keeps its own scoring block, and doesn't hold back the others. If it never fills in, the commissioner reviews it.
- **Game-week rehearsal:** `tools/rehearsal/Rehearsal.gs` runs lock, live scores, a held week and Final with fake matches on a **copy** of the
  workbook, from the staging script project. Point `REH_COPY` at a new copy each time. Never run it in the live project.
- **New AM logos in List2.0:** the logo formula lists 16 fixed teams, so a new team shows its name.
- **Name aliases** (Nemi, Teej, Scrap, Decieves, Owake) are repeated in `config.js`, `feedmap.js`, `Estimates`, `Roster`, `SnD`, `Trades` and some sheet formulas. Update them all.
- **Clinch and elimination** formulas don't fully count other teams' ties.
- **Decided December 24:** manager grades stay, no start/sit suggestion, 3-digit PINs stay this season. 2024 champion AR and
  2025 champion Ilya are confirmed; the old Google waiver form is closed.
- **January 5, noon ET:** check the AM team rosters on BP before Minor 1 locks (January 8, 10:00 AM ET).
- **Database:** a move to the new backend this season is planned (section 16). Nothing switches without the commissioner's go.

## 13. Test, deploy, roll back

```bash
python3 -m http.server 8000                  # local preview of the live feed
for t in tests/*.cjs; do node "$t"; done      # all tests (GitHub also runs these on every pull request: .github/workflows/tests.yml)
```

- **Before merging:** tests pass, pages load at 360 px without errors, no private fields, every score has a status, times in ET.
- **Site:** bump `?v=` in `index.html` and `VERSION` in `sw.js`, then merge. Pages updates in a few minutes. Open tabs reload
  themselves when you come back to them and a `?v=` changed (never over something not yet sent), so always bump it.
- **Scripts:** list only the changed files with links. Whoever installs them pastes each one and saves (section 2). For web app code:
  **Deploy → Manage deployments → pencil → New version → Deploy.** Trigger-only code (`Stats`, `AverageFill`, `Audit`,
  `LineupLock`, `SnD`, `Discord`) runs once saved.
- **Script check:** `/exec` returns JSON, the matching `preview*` function looks right, and Executions shows no errors.
- **Roll back:** revert the pull request; pick the previous web app version; paste the older script from GitHub history;
  or use the workbook's version history. A code rollback never undoes a roster move.

## 14. Safety rules

1. Never type scores or raw stats. `Stats.gs` owns them, and hand entries double-count.
2. Never edit workbook formulas, tabs, headers or row order unless the commissioner asks for that exact change.
3. Never decide a result or mark a week Final. If asked to finish a week, check BP, then use `finishWeekNow()`.
4. Never process waivers, trades or roster moves by hand, and never replay one.
5. Never open or quote private data (section 4.1), PINs, properties, voters or emails.
6. Never add, copy or delete triggers unless asked. Never run `makePins()`; it replaces every PIN.
7. Never create a new web app deployment. Use a new version of the existing one, or the site loses its feed.
8. Never post to Discord or change its settings without being asked.
9. Change the repository only through a branch and pull request. Never commit secrets.
10. Never invent scoring rules, tiebreakers, roster rules, team names or logos.
11. Ask before anything that can't be undone. If something looks wrong, report the tab, cell and match id.

## 15. Keeping this current

- Every pull request that changes scripts, triggers, properties, tabs, rules or deployment updates this file too.
- **Edit the section that is now wrong.** Don't add dated diary entries at the end; GitHub keeps the history.
- Put new rules in section 10 with the approval date, and delete finished items from section 12.
- Commissioner preferences: keep usage low, run one thread at a time, state the expected cost before large work, and
  don't repeat tests that already passed on the same code.

## 16. New backend and switch plan

A separate private repository (`fgbf-backend`, Supabase) built beside the live league; its README holds the detail.
State on December 24, 2026:

- **Live, practice only:** score import (every minute during matches, checked against the sheet every 15), lineups, records,
  standings and auto-subs, chat and Web Push alerts. Waivers and trades run in a Test league and are off for FGBF until the switch.
- **Proven:** Kickoff scores, results and table match the sheet. Auto-subs, ties and playoffs only with made-up games.
- **Sign-in:** Google, with a single-use invite per owner, at <https://fgbf-league.pages.dev>. Target: everyone joined by January 3.
- **Feed:** season stats and the map breakdown come from the database; estimates, grades and all-play are passed through
  from the sheet's public feed.
- **Sheet copy:** the database side is live; it follows the sheet's rosters, moves, waiver order, looks and locked starters
  every 15 minutes. New AM claim windows (48 hours, 6-hour clearance) are in the database too.
- **Way back:** written and rehearsed on a throwaway database and a stand-in workbook, both directions and from half a switch, and on December 25 and 26 on a copy of
  the real workbook (`tools/rehearsal/SwitchRehearsal.gs`, staging project only). Steps and evidence: `ROLLBACK.md` in
  `fgbf-backend`. Script side: `Backend.gs`, **installed in the live project December 25**, with small gates in `Lineups`,
  `Discord`, `Push`, `LineupLock` and `Code`.
- **Switch (needs the commissioner's go):** keep this website and point `feedUrl` at the backend; keep the sheet current as the
  fallback. `backendClose` on Sunday, January 10, while rosters are locked; the backend opens on Monday, January 11, once Minor 1
  is Final on both sides (never before 12:00 a.m. ET). If any check fails, or it isn't open by 12:00 p.m. ET, stay on the sheet.
- **Checks:** all player and team totals, lock time, auto-subs, results and standings match; scores arrive sooner; the commissioner
  has signed in and saved a lineup (other owners don't hold the switch up, decided December 25: until they join, their last
  starters repeat and they can't claim or trade, and their PIN stops working); moves pass in the Test league; a real phone gets an alert; private data stays private;
  a new AM player can be added and scored; switching back has been tried once.
- **Bar (picked by the commissioner December 24):** Minor 1 alone, but every match, map, player, lineup, auto-sub and result
  must agree. Any miss postpones the switch.
- **QA (until the switch):** Claude is lead developer; ChatGPT ("Polka") is independent QA and never changes code. In
  `fgbf-backend`: `QA_FINDINGS.md` (each finding, its commit, evidence and status), `MIGRATION_CHECKLIST.md` (go or no-go),
  `TEST_RESULTS.md` and `ROLLBACK.md`.
- **Audit fixes, live on the backend December 24:** a period can't be Final while any match, map or stat line on Breaking
  Point's list is missing; the sheet comparison covers every map, series, starter, roster and result both ways (Kickoff: 370 of
  370); lock, result and move alerts stay with the sheet's side until the switch, so nobody is told twice.
- **Second audit (December 25, NO-GO), fixes:** the comparison covers every player on every single map and names auto-subs; Final
  waits until every match was read again after the week ended; `backendGoLive` needs the backend to say it is open;
  `backendReopen` refuses while the backend is open or has moves the workbook lacks; `backendRollback` also works from `closed`.
  `Code.gs` now adds `lineup` (R1:Z12, the Final starters after auto-subs) to the archive of a Final period only. Until that file is
  installed, the backend reports Minor 1's auto-subs as "not compared", so it goes in before January 10. `backendGoLive`, and
  `backendRollback` from `closed`, replay the backend's new moves and refuse any roster, waiver order or waivers list difference those moves don't explain.
- **Re-audit (December 25, evening, F-12 to F-15), fixes:** a result, record, rank or statistic missing on either side is a difference
  (a blank cell agrees only with a real zero from Breaking Point, as `Stats.gs` writes it); `backendReopen` stays closed when the backend can't be compared; both feeds carry
  `builtAt`, and `Backend.gs` refuses a backend answer older than 10 minutes, so a backup is never an old copy.
- **Outage alert (needs `Backend` and `Discord` installed):** `backendWatch_`, called by `discordTick`, reads the backend's `/health`
  every 5 minutes in every mode. After about 30 minutes without a recent check it posts once to Discord, and once when it is back.
  State: script property `BACKEND_WATCH`. The backend can't report its own database or scheduler being down.
- **Commissioner alert, live on the backend December 25** (`watch` job, every 5 minutes): one phone alert when the sheet
  comparison differs or stops, the import fails or stops, or a finished week is held from Final, each after a grace time.
  It reaches the commissioner only, and only once alerts are turned on for their phone on the new backend's site.
- **Game day and pro roster news alerts, on the backend since December 25:** same rules as here, silent for FGBF until the switch
  and always for the Test league. At the switch `BACKEND_PUSH` in `Backend.gs` stops this script's phone alerts for both; Discord
  posts stay here. The backend's feed carries transfers and the Player Status tab under `side`, so player flags work there.
- **Breaking Point** written consent has been requested and is required before any public launch.

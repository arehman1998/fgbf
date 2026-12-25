# FGBF live feed (Apps Script)

> The same web app also runs the owner lineup form (`Lineups.gs`, see the bottom of this page). That is the site's only write path.

A read-only web app that turns the league workbook into the JSON the site reads.
It runs under your Google account, needs only **view** access to the workbook,
never writes to it (except the lineup form below, which fills one tab). It keeps its last read of the sheet
(up to 6 hours) and hands that copy out instantly. The site then asks with `?fresh=1`, which re-reads the sheet
when the kept copy is over a minute old, and swaps in the result. `refreshStats` (Stats.gs) also re-reads it right
after it writes new scores, so the next visitor gets them without waiting.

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

## Discord pings (`Discord.gs`)

Posts to one Discord channel through a webhook, from a trigger that runs every 5 minutes:

- **Lock reminder** about 1 hour before rosters lock (the first pro match of each period; a later weekend of the same period, like Kickoff's second, gets none),
  with a link to the site's Lineup tab. Times: `data/static.json`, updated by live Breaking Point times.
- **"No series left" heads-up** when a starter's pro team is eliminated or not in the current period's
  bracket while other teams still play. Each player is flagged once per period; the lock reminder repeats them.

Starters come from **Lineup Center** (already public on the site), never from Private Lineups or
Lineup Submissions. It doesn't write to the workbook. The webhook URL stays in Script properties, never in this repo.

**Setup:**
1. In Discord, a server admin (anyone with *Manage Webhooks*) opens the channel → ⚙️ **Edit Channel** →
   **Integrations** → **Webhooks** → **New Webhook** → **Copy Webhook URL**.
2. Apps Script: **+ → Script**, name it `Discord`, paste [`Discord.gs`](Discord.gs). Replace `appsscript.json` with the
   new one (adds permission to create the trigger). Save.
3. **Project Settings → Script properties → Add script property**: `DISCORD_WEBHOOK` = the URL from step 1.
   Optional `DISCORD_MENTION`: `@everyone` (default), `@here`, a role id, or `none`.
4. Pick `setupDiscord` in the function menu → **Run** → approve. A test message (no ping) appears in the channel.

No redeploy needed: triggers run the saved code. `previewDiscord` logs what would be sent; `stopDiscord` turns it off.
Periods come from the workbook's **Season Setup** rows 2–24 (`Periods.gs`): event id + date window, so a new event needs no code change. Run `previewPeriods` to see every period's lock window.

## Periods (`Periods.gs`, Dec 10, 2026)

Every script reads the fantasy periods from **Season Setup** A2:H24 (name, Breaking Point event id, start/end dates ET, tab, status; Draft rows ignored). A Breaking Point match belongs to the row whose event id matches *and* whose dates include the match's ET date, because one event can cover several periods (1247 = 1.1–1.4). Nobody keeps event ids in code any more.

- **Lineup lock** (`Lineups.gs`): locked from a period's first Breaking Point match (12:00 a.m. ET on its start date until a time is posted) to the Monday 12:00 a.m. ET after its end date or last match. Can't read Season Setup → locked.
- **S&D tab** (`SnD.gs`): finished matches whose maps are all Ready are kept from the tab, not downloaded again (about 2 requests per run instead of one per match). Live and new matches are fetched every 15 minutes, and the last 10 days are re-checked once a day at 5 a.m. ET; a changed Ready value is noted in the **Changed** column. Rows are never dropped because Breaking Point was unreachable.
- **Discord** and the **site** (feed `seasonPeriods`) use the same mapping.

## Trades (`Trades.gs`, Dec 11, 2026)

Owners make, accept, decline and cancel trade offers on the site's **Trades** tab, and veto other owners' accepted trades, with the same PIN as the lineup form. `Trades.gs` checks every rule and writes only the workbook's **Trade Proposals** tab (approved by the commissioner, 2026-12-11). It never moves players.

Rules it enforces: players only, the same number each way; only while rosters are unlocked, and offers close 24 hours before the next lock so the review can finish; a 24-hour league review after acceptance, where 4 of the 6 other owners can veto (anonymous: only the count is written; who voted is kept in Script properties `veto:T-###` to stop double votes); no trades for a team whose Standings 2.0 "Playoff status" says eliminated; none from the 4.3 (playoffs) lock on.

Statuses: Proposed (private to the two owners, never in the feed) → Declined / Cancelled / Expired / Under review → Vetoed / Approved. The 5-minute Discord trigger finishes reviews and expires old offers. Discord gets a ping when a trade goes to review and a message when it's vetoed or approved.

**Commissioner's step:** when a trade says Approved, move the players on the rosters (and Private Lineup eligible lists), add a "Trade" row to Transactions, and set the trade's Status to **Processed**.

Install: add `Trades.gs` to the Apps Script project, paste the new `Lineups.gs`, `Code.gs` and `Discord.gs`, Save, then Deploy → Manage deployments → pencil → New version (same /exec URL). No new properties or triggers.

## Trade analyzer (`Trades.gs` + `Code.gs`, Dec 14, 2026)

`GET <feed>/exec?trade=1&a=<team>&b=<team>&give=Name,Name&get=Name,Name` returns each team's best 4 of 6 by the
sheet's 2.0 Avg before and after the trade (commissioner chose this method). Read-only and public: it uses the feed's
kept copy of Lineup Center (already public), never PINs, offers, claims or Private Lineups, and writes nothing. The site
shows the numbers as an estimate, never a score.

## Moves: waiver claims and free agents (`Moves.gs`, Dec 14, 2026)

Replaces the Google waiver form (commissioner approved, 2026-12-14). Full design and rules: [MOVES.md](MOVES.md).
Owners use the site's **Moves** tab with their lineup PIN. During the 24-hour claims window after a period goes Final
they enter private, ranked add/drop claims. When it closes, the 5-minute trigger runs them in rolling waiver order,
swaps the players on the rosters, logs Transactions, updates the waiver order and posts one Discord message. After
that, free agents are added instantly until the next lock. Dropped players sit on the Waivers list (Rosters U) for 24 hours.

Writes: hidden **Waiver Claims** tab (created on first use), the dropped player's cell in Rosters 2.0 and Rosters,
Rosters R/U lists, the owner's Private Lineup B7:D12, Lineup Submissions, Transactions, waiver order.

Kickoff's claims window (Mon Dec 14 → Tue Dec 15 12:00 a.m. ET) runs here too. Claims already sent on the old form
are copied into the Waiver Claims tab with no drop; the owner picks the drop on the Moves tab before the run, or that
claim is skipped. `formClaimsDone()` is only for a window that started before `MOVES_SINCE`. `previewMoves()` logs the phase, the
waiver order and what the claim run would do, without writing.

## Pro roster news (`Roster.gs`, Dec 11, 2026)

Flags fantasy-rostered players whom their pro team benched, dropped or moved:

- **Automatic:** Breaking Point's public player-transfer list (behind breakingpoint.gg/cdl/player-transfers). Each move has a new role:
  Player, Benched, Substitute, Free Agent, Restricted Free Agent. Covers CDL teams; Pro-Am teams (Gentle Pink, OMiT, …) aren't tracked there.
  Moves before `TRANSFERS_SINCE` (Script property, default `2026-12-01`) are ignored.
- **Commissioner override:** workbook tab **Player Status** (Player | Status | Note | Updated (ET)). Status Benched / Dropped / Substitute / Out
  flags the player; **Active** clears a Breaking Point flag. Delete the row when it no longer applies.

What happens: the feed adds `transfers` and `playerStatus`; the site shows a red ⚠ tag on the player (Matchup, Rosters, Home, Lineup form,
player sheet) and the start/sit helper sets them aside. Discord posts each new move once ("Pro roster news"), and the lock reminder repeats
flagged starters. Optional Script properties `DISCORD_USER_AR`, `DISCORD_USER_CHIN`, … (Discord user ids) also tag that owner.
Nothing moves a player in a lineup: the sheet stays the official lineup, and the auto-sub rule covers a starter who plays no maps.

**Setup:** in Apps Script, **+ → Script**, name it `Roster`, paste [`Roster.gs`](Roster.gs); replace `Code.gs` and `Discord.gs` with the new
versions; Save; **Deploy → Manage deployments → Edit → Version: New version → Deploy**. Run `previewRosterNews` to see what would be flagged.

## Pro-Am rule (Dec 11, 2026)

Every roster has 5 Pro spots and 1 AM spot, so no roster holds more than one AM player. AM players are marked "AM" in List2.0's **Pro/AM** column (X, next to Role); "Pro" for everyone else. Edit that column when a player's status changes.

- Trades (`Trades.gs`): an AM can only be traded for an AM, and neither roster may end up with more than one AM. Checked when an offer is made, when it's accepted, and again when the review ends.
- Lineups (`Lineups.gs`): a lineup with two AM starters is refused.
- Moves (`Moves.gs`): a waiver claim or free agent add that would leave two AM players, or fill the AM spot with a Pro, is refused. `Discord.gs` still checks Lineup Center every 30 minutes and posts a roster-check message (no @everyone) if any roster has more than one AM.
- The feed reads List2.0 U:Z (header row too), so the site can tag AM players.

## Estimates: projections, power rankings, playoff odds (`Estimates.gs`, Dec 14, 2026)

Forecasts only, never results. `Code.gs` calls `estimates_()` on every feed build and sends the finished numbers as
`raw.estimates`; the site only shows them, in dashed "Estimate" boxes kept apart from official records. Nothing is
written to the workbook. It reads one extra range, List2.0 B:C (player | season average), the same lookup the sheet's
Matchup Center forecast uses.

- **Matchup projection:** sum of the 4 starters' season averages; win chance 1 / (1 + e^(−difference/35)), kept
  between 5% and 95% (the sheet's own formula); margin = the difference. Frozen at lock (Script property `est:proj:<period>`).
- **Power rankings and playoff odds:** redone once each time a new week goes Final (Script property `est:weekly`,
  which also keeps last week's for the arrows). Method notes are at the top of `Estimates.gs`.
- Run `refreshEstimatesNow` to redo this week's power rankings and odds by hand (for example after a hand-marked Final).

Install: **+ → Script**, name it `Estimates`, paste [`Estimates.gs`](Estimates.gs); replace `Code.gs` with the new one;
Save; Deploy → Manage deployments → pencil → New version (same /exec URL). No new properties or triggers.

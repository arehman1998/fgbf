# Issue #146 — draft; not ready for production

## Implemented

- Individual 48-hour waiver policy, six-hour pre-first-match cap when the
  deadline overlaps the next event, and next-regular-window deferral during
  event lock. Existing rolling waiver priority and one-AM restriction reused.
- Authenticated claims and sanitized public availability on the shared website
  and installed PWA Moves screen, including ET deadlines/countdowns. Cached
  owner views expire at individual deadlines. No owner claims in the public feed.
- Discord announcement and all-subscribed-owner OneSignal queue, separate
  acknowledgments. Ambiguous Discord delivery is marked uncertain instead of
  auto-rebroadcasting; HTTP 429 is retryable. Provider acceptance is not device
  delivery. No live notifications sent.
- Strict paginated Breaking Point event match adapter using the existing scorer's
  match data format; requires full completed box scores and stable player IDs.
  Fails closed on partial history, missing IDs, incomplete maps and aliases.
- Prepared-layout atomic registration: checks scoring sections, average formula,
  List2.0 AM classification and helper formulas, Matchup Center, Season Setup
  logo mapping, all owner rosters and existing claims. Writes only pool and
  private registration ledger in one Sheets batch; no score or formula writes.
  Optional 15-minute discovery inside existing Discord scheduler, after existing
  duties, with bounded requests and cached completed maps; disabled by default.

## Source verification and remaining release blockers (Dec 17, 2026)

Official CDL is approved as a supplementary qualification/pro-team reference.
The official 2027 Challengers schedule puts the Minor I qualifier Jan 5–6 and
Minor I Jan 8–10. Breaking Point event 1246 currently shows 12 pro teams and
unresolved AM slots; the Kickoff bracket lists all 16 teams. The event-specific
12 pro IDs are recorded in the adapter, not treated as perpetual pro status.
Sources: https://callofdutyleague.com/en-us/teams and
https://breakingpoint.gg/events/1246 (Kickoff: /events/1245).

1. **Pre-match source:** No verified roster/qualification endpoint yet. The
   fallback proves participation only after a played map; it cannot start a
   48-hour waiver before that. Verify actual player IDs and history schema against
   real payloads, complete prior match coverage, and add authoritative current
   roster evidence from BP/CDL when the four teams qualify. Scope classification
   beyond Minor I only after verifying subsequent events.
2. **Structural installation:** min1.2 presently carries Kickoff AM blocks, not
   new qualified AMs. The safe writer handles prepared layouts only; creating
   or replacing unplayed scoring blocks and adding formula-backed average/list
   rows for a truly new AM is NOT implemented. Never edit historical blocks to
   repurpose them. Must preview/install tested new rows on a copied workbook.
3. **Integration:** run `previewNewAmDiscovery` (read-only) on a copied script.
   Test actual Sheets batch, no score/formula modifications, current map IDs,
   existing rolling claim award failure recovery (legacy multi-write award path),
   and correct public + owner views in desktop and mobile. Verify actual Discord
   and OneSignal delivery with a commissioner-approved test and no mass broadcast.
4. **Deployment:** keep draft; do not merge, copy scripts into production or set
   NEW_AM_DISCOVERY_ENABLED=true until above passes. Existing triggers and /exec
   URL remain unchanged. No production changes made.

Local fixtures: `node tests/new-am-waivers.cjs`, `node tests/new-am-integration.cjs`
and `node tests/push-notifications.cjs`. 15 of 16 suites pass; pre-existing
`stats-period-team.cjs` fails route extraction on main 7a68e28 (SyntaxError).

## FACEIT intake continuation — Dec 17

Added `NewAmFaceit.gs`, a **read-only** monitor on the existing Discord tick,
disabled by default. It uses the official FACEIT Data API (not private endpoints),
discovers the Activision organizer and CoD game IDs from the official NA Cup 4
Day 2 championship, and classifies recent published Cup, Minor qualifier, Elite
and Open championships. It selects a unique, unsplit NA Minor I qualifier
matching the officially announced Jan 5–6 dates (otherwise it requires the
specific championship ID to be reviewed). For a finished linked qualifier, it
reads final top-four result bounds and subscriptions, returning four unique
teams with four unique FACEIT roster IDs each. A ranking tie crossing 4th/5th,
missing data, unsupported pages or roster ambiguity blocks the report. Cup/Elite/
Open results are **monitoring only**, not automatic CDL berths.

Sources:
- https://docs.faceit.com/api/data/ (championships, organizer championships,
  results, subscriptions)
- https://docs.faceit.com/docs/data-api/ (server key authentication)
- https://www.faceit.com/en/championship/628a5c1e-9af4-4499-918a-2c0e5e6abb0e
- https://callofdutyleague.com/en-us/news/2027-call-of-duty-challengers-season-announcement
- https://www.callofduty.com/content/dam/atvi/callofduty/esports-new/2027-cdl-programs/CDL_Challengers_2027_Season_Official_Rules.pdf

### Required staging setup (not production)
1. Create a server-side Data API key at https://developers.faceit.com/ (App Studio).
2. In a **separate copied Apps Script project**, with a copied workbook and no
   production triggers, Discord webhook or OneSignal credentials, set Script
   Property `FACEIT_API_KEY`. Never commit or paste the secret into chat/site JS.
3. Add the draft's `NewAmFaceit.gs` and run `previewNewAmFaceit`. It performs
   read-only API calls and returns a source report; no owner notification.
4. If official Minor I is split into multiple championships, verify which
   championship establishes the final four, then set
   `NEW_AM_FACEIT_QUALIFIERS` to a JSON object mapping the Season Setup period ID
   to that verified championship ID. Other Minor qualifiers need verified
   event-to-championship routing before they can be treated as qualification.
5. Only for staging polling set `NEW_AM_FACEIT_MONITOR_ENABLED=true`. No new
   trigger; 30-minute throttle and cached organizer identity. Up to 16 requests
   per poll, 100 most recent published championships; a full inventory page is
   reported as truncated, never assumed complete. Leave
   `NEW_AM_DISCOVERY_ENABLED` unset. A missing/invalid key fails closed.

### Verified workbook observations (read-only)
- List2.0 K:S is the unsorted helper table: K=team, L=name formula,
  M:S=average formulas; B2 is an array sort filtering out nonnumeric averages.
  Corrected the prepared-layout proof from K/L to L/M. New players with no
  appearances cannot be forced into B:J by copying an old average: use the
  explicit roster pool and separate current-team mapping.
- Matchup Center currently has 80 rows; J:K contains 64 player/team pairs
  through row 65. Four entirely new AM teams would need 16 more pairs, so
  capacity and all dependent references must be extended without erasing old
  mappings.
- min1.2 contains Kickoff AM blocks through row 375. The public scoring feed
  reads only 420 rows, so blindly appending four 22-row blocks would hide some
  players. Some copied template formulas also reference an adjacent player's
  row. Do not replicate them automatically.
- average2.0 team headers reference Season Setup logo cells; existing player
  name formulas refer to min1.1. Never replace those names to repurpose a
  historical block. List2.0 team-logo SWITCH currently contains named teams
  only; new logo mappings and web/PWA assets need verification.

### Release gates still open
- Actual authenticated FACEIT payloads, full cross-source CDL/BP current active
  roster and stable identity mapping (FACEIT nickname is not automatically a
  canonical BP player tag), actual complete current-season appearance coverage.
  The new monitor does NOT pass FACEIT-only players to the registration writer.
- Structural allocation for new or returning AMs with correct formulas, logos,
  and mapping; copied-workbook integration including transactional failure recovery.
- Actual desktop/PWA rendering and staging Discord/OneSignal delivery.
- No merge, deployment, production property/trigger changes or live registration.

Tests: `node tests/new-am-faceit.cjs` covers official inventory, qualifying
placement bounds, subscription roster IDs, ambiguity, auth, and pagination.
All 17 local suites now pass; the existing stats route test was selecting a
different occurrence of the hash declaration rather than the route function.
The test selector was corrected, not the stats/scoring implementation.

## CDL/BP-first continuation (Dec 17)

FACEIT is optional: without a key the preview returns
`OPTIONAL_FACEIT_NOT_CONFIGURED`; the prior FACEIT fixtures still pass.
The official CDL early-season announcement is the competition schedule
reference (Cup, Minor qualifier, Elite; dates subject to change). BP event
1246 is the Minor I bracket; Jan 5–6 is the qualifier and Jan 8–10 is the
Pro-Am. Cup/Elite/Open participation alone never establishes a Minor berth.

Added read-only `previewNewAmQualification` for a commissioner-reviewed,
four-team intake if a reliable automated roster endpoint is unavailable. In
an isolated Apps Script project, set `NEW_AM_REVIEWED_QUALIFICATION` to
JSON with period, eventId, reviewed=true, reviewer, official CDL result URL
(qualificationUrl), and four teams each with team, bpTeamId, rosterUrl and
four players (player, bpPlayerId, identityUrl). The commissioner must review
the specific qualification results and current active roster/identities;
a generic schedule link does not itself establish either. The preview
cross-checks IDs and names in the actual target BP bracket, rejects known
pros and duplicate identities, inspects paginated earlier-period completed
box scores and filters returning players by canonical tag and stable ID.
This is a reviewed fallback, NOT automated live roster validation; no
registration writes are made by this preview. BP coverage and source schema
still require live staging validation. Unverified teams, missing roster
evidence and incomplete history block candidate selection.

`tests/new-am-qualification.cjs` uses the 16 historical Kickoff AM display
names from the published bracket/rosters with synthetic team/player IDs.
It proves all 16 are selectable on a fresh history and none are eligible for
a second new-AM waiver after appearing in the prior season history fixture.
It does not prove actual ID mapping or copied-workbook registration.

Release gates remain: machine-readable official qualification and active
roster feeds across Cups/Minor/Elite/Opens, structural allocation including
all dependent formulas/logos, actual copied-workbook end-to-end registration
and claim recovery, live staging push/Discord and desktop/installed PWA.
Keep all opt-in properties unset in production. Do not merge or deploy.

Primary-source inventory preview `previewNewAmPrimarySources` reads the
official CDL announcement, upcoming competition listing and Elite page. It
extracts conservative Cup/Minor qualifier/Elite/Open name leads and reports
unavailable/schema-changed sources separately. This is not a qualification
results or roster parser. Optional `NEW_AM_PRIMARY_MONITOR_ENABLED=true`
runs on the existing Discord scheduler at most once per six hours (three
public requests, no FACEIT key or new trigger). It logs review leads only;
keep disabled until real responses have been tested in staging. BP target
bracket and history are cross-checked separately in the reviewed preview.

## Historical evidence and isolated staging continuation (Dec 17)

The four actual Kickoff box scores confirm the 16 fantasy AM display names:
Huntsmen (match 358237), Gentle Pink (358239), OMiT Brooklyn (358250),
Gentle Green (358243). BP calls FGBF's Prodahh "Prodah"; the AM identity
comparison now normalizes that alias without changing the scoring engine.
Source match pages: https://breakingpoint.gg/match/358237,
https://breakingpoint.gg/match/358239, https://breakingpoint.gg/match/358250,
https://breakingpoint.gg/match/358243. Prodahh's profile is https://breakingpoint.gg/players/173/Prodahh. Public player pages independently
establish twelve player IDs; the other four are intentionally unresolved in
the fixture, not fabricated. The new `previewNewAmKickoffIdentities`
reads actual completed match states to resolve all 16 IDs and cross-check
every played map against the expected roster and known IDs. Its historical
subset is explicitly NOT complete fantasy-season history. Local unit tests
exercise the parser with simulated match responses (real match IDs and twelve
real player IDs). The actual remote response is still a staging gate.

`previewNewAmStagingLayout` runs read-only, requires SHEET_ID to match
NEW_AM_STAGING_SHEET_ID, refuses the known production workbook ID, and reports
every candidate's structural proof failure. It does not create a ledger or
modify any workbook. Run it only in a copied script with no real notifications.

Read-only sheet review reconfirmed min1.2 HP/SnD/HJ rows 356–375 already contain
Gentle Green, the scoring formulas depend on mode-specific count rows, and the
average2.0 week columns directly reference event-specific scoring coordinates.
List2.0 K:S refers to average2.0, while independent U:X holds Pro/AM roles.
These are real dependencies, not interchangeable rows. No automatic structural
writer or formula migration was certified; copying the existing formulas
blindly risks wrong-player references and altering fantasy points. Do not add
new players to the live workbook until the copied-workbook installer and score
parity checks are complete. No live Sheet edits, notifications or deployments.

Tests run locally for new-AM waiver, integration, FACEIT, qualification,
historical staging, push, dashboard, matchup and stats-period suites. The
opponent-logo test cannot be reproduced from the partial local source snapshot
because bundled logo assets were not materialized; no logo code was modified.


## Minor I staging structural installer

Added `NewAmStructure.gs` for **isolated copied workbooks only**. In the
all-new four-team Minor I case, verify all 16 candidates through the reviewed
qualification preview; add a reviewed direct BP/CDL `logoUrl` to each team in
the manifest. The plan replaces only the unused Kickoff AM placeholders in
min1.2 (the top score summary, all three mode names and own-team logos);
it refuses any nonempty raw scoring cell/count, unexpected layout, existing
player/team, duplicate ID, or missing qualification/history proof. It retains
the archived Kickoff scoring and average rows, allocates four new formula-backed
average blocks, 16 List2.0 helpers/AM roles, 16 current mappings and four Season
Setup logo rows, and extends Matchup Center grid capacity if required. Existing
AverageFill continues filling per-series scores and win/loss when matches play.
Public feed exposes vetted direct logos and current player mappings to the
shared site/PWA without requiring a bundled image for future teams.

Staging sequence: a copied project with copied workbook set as SHEET_ID and
NEW_AM_STAGING_SHEET_ID, with no real credentials/triggers; configure reviewed
qualification manifest with four direct logo URLs, run previewNewAmStructure;
then explicitly set NEW_AM_STAGING_STRUCTURE_ENABLED=true and use
installNewAmStructureStaging. It issues one Sheets batch and verifies layout
readback. Only after it passes, registerNewAmStaging uses the existing atomic
pool/ledger registration path with no notification dispatch. It is not called
by production triggers. The real January qualifiers are not yet known. The
planner specifically blocks mixed or returning rosters rather than altering
historical averages, and is not an automatic production installer. Copied
native workbook execution, actual API payload/identity verification, mixed
roster support, device notification delivery and installed-PWA staging remain
required before release. Local fixtures simulate the four-new-team structure,
capacity, all 16 players, formulas, logo safety, no duplicate addresses, and
returning/already-played guards; existing targeted suites pass.

Do not merge or deploy. No production Google Sheets edits, triggers or
notifications were made.


### Native staging execution — Dec 17

Created an isolated copy named FGBF 2027 — Issue 146 STAGING (synthetic
players; not live). Using the exact copied ranges and four explicitly synthetic
teams, executed one native Sheets batch of 796 requests: **all accepted**.
Readback: 48 player-mode cells, 16 average player rows, 16 role/helper rows
(128 formulas), 16 Matchup Center mappings (grid extended to row 81), and
four Season Setup logo formulas. The previous Gentle Green average block
A121:CG126 matched the production formula snapshot exactly. No scoring values
or actual production workbook were edited. New average rows begin at 149,
after the workbook's existing reserve-name rows.

Four copied-workbook IMAGE cells and their Avg header references show #REF
because Sheets explicitly requires the user to enable external URL fetches in
a desktop browser. Registration now fails closed on an errored/missing team
logo formula. The native write succeeded; logo rendering, whole-workbook
formula parity, actual Apps Script invocation and waiver ledger registration
have not passed release verification. This test is not actual January intake,
real player IDs or live notifications. Do not deploy/merge based on it.


### Staging permission readback

Commissioner enabled external URL access on the staging workbook. Native Sheets CellData re-read of Season Setup B45:B48 and average2.0 B150/B158/B166/B174 shows all eight expected formulas and no effective error value; previous #REF permission errors are cleared. Actual image pixels have not been visually inspected, and the remaining mixed-roster, source and notification/PWA release gates are unchanged. Production remains untouched.

### Mixed-roster and countdown follow-up — Dec 17

Fixed the literal escaped-newline syntax error in the prior registration
logo guard (all staged .gs files now parse). Reviewed qualification preview
returns the complete 16-player roster separately from first-appearance
candidates. Numeric BP player IDs must agree with their identity URL; prior
box score tag/ID conflicts and unreviewed aliases fail closed. Existing AMs
returning to the same verified team reuse the original average row, logo,
ranking helper, role and Matchup Center mapping. Only fresh identities get
new rows and independent waiver eligibility. Mixed structures with one
returner and fifteen new players passed the local plan test, including
48 scoring name writes, three new logos and 15 new mappings, with no writes
to the returner's historical row. Cross-team returning-player transfers still
require an audited migration of the historical season formulas and are blocked,
not treated as new players. The copied-workbook native batch was for the
previous all-new synthetic roster; mixed-roster native execution is not yet
verified.

Website/PWA use the same waiver-countdown renderer. The countdown switches
to "Processing · claims closed" on the expiry tick without waiting for a
new feed response. Local deterministic tests passed 48h, one-hour, exact
expiry, invalid timestamps and deferred states. Push and Discord integration
tests remained green with simulated transport, not real delivery. Installed
PWA and provider delivery remain separate release gates; no production
webhook, subscription, trigger or deployment was changed.

Do not merge/deploy: actual Jan 5–6 qualifiers and active rosters are not yet
known, four historical BP IDs are still unresolved, actual API payload
coverage and native mixed/transfer migration/registration are not certified,
and live test-channel/device acknowledgements remain outstanding.

### Transfer and isolated end-to-end staging entry points (Dec 17)

`runNewAmStagingIntake` is a single copied-project entry point: verify the
reviewed roster once, prepare missing structure, check all 16 player layouts
and historical parity, register only first appearances, publish the sanitized
availability snapshot, and skip every already recorded identity (including
cleared ones). A structural transaction sets an unconfirmed guard before
writing; failures or ambiguous responses require reconciliation before retrying.
No production automation, trigger or deployment was enabled.

For a returning AM changing teams before Minor I, allocate a standalone
average block, use native cutPaste for the existing row (to retain Sheets
reference tracking), copy the original Kickoff period tags/opponent logos,
preserve the exact played series formulas, rebase the row and label summary
references, redirect the existing List2.0 helper and Matchup Center team,
and keep a non-player archive marker in the vacated slot. Empty-valued,
unlabelled Kickoff template formulas stay in the archived slot rather than
blocking future columns. AverageFill ignores the marker and will not run
the transferred block against the new team's pre-transfer schedule. The
website excludes the marker. The installer checks the old/new C:K values
and each tagged series formula/value at native readback before proceeding.
This is deliberately limited to the known Minor I workbook and completed
Kickoff history; arbitrary later multi-period templates are not certified.
Native transfer execution and workbook-wide formula/reference parity remain
unverified; the local transfer plan and guard tests pass.

`sendNewAmStagingNotificationTest` is an explicitly separate one-time test
sender, never a production queue or trigger. Configure in a copied project
ONLY: NEW_AM_STAGE_DISCORD_WEBHOOK, NEW_AM_STAGE_ONESIGNAL_APP_ID,
NEW_AM_STAGE_ONESIGNAL_REST_API_KEY, NEW_AM_STAGE_SUBSCRIPTION_ID (exactly
one subscribed test device), NEW_AM_STAGE_SITE_URL (isolated preview), and
NEW_AM_STAGE_NOTIFY_ENABLED=true. Set SHEET_ID and NEW_AM_STAGING_SHEET_ID
to the copied workbook. Confirm the channel/device/app are nonproduction;
do not use production credentials. The enable switch is consumed before
sending. Both start/clear payloads have no @ mentions; provider HTTP
acceptance is logged separately from actual receipt. Local payload tests
pass; no real provider calls were made. No test preview site or verified
isolated project credentials have been supplied.

Qualification of the Jan 5–6 Minor qualifier cannot be verified before
the competition establishes its winners. Reviewed CDL/BP evidence, the
four unresolved historical BP IDs, native transfer/registration readback,
actual device/channel delivery and installed PWA still gate release.
Future events need verified event-ID/pro-team/placeholder routing; do not
enable on unrecognized workbook templates. FACEIT remains optional.

### Native transfer regression — Dec 17

A disposable copy of the isolated staging workbook was used to simulate
DiamondCon changing to the synthetic STAGE ONLY 1 team. No live workbook
was changed. A 54-request native Sheets batch moved average2.0 row 123 to
183, preserving its three played Kickoff series formulas and exact numeric
results (42.9727272727, 50.4555555556, 48.1181818182) and every C:K
summary value (season average 47.1821548822). The five unplayed template
formulas were preserved in the archive row and cleared from the new row.
List2.0 and Matchup Center showed the correct synthetic current team.

Native readback exposed a real range migration bug: qualified references
such as average2.0!$M123:$CG123 were translating only the first endpoint,
so List2.0 M/N recalculated incorrectly. Fixed both the new-player and
returner formula translator to rebase both endpoints, and added regression
assertions plus native helper parity to the installer's readback gate.
Repaired the seven helper formulas in the disposable copy; all seven now
match the original values exactly, alongside all nine summary and three
played series values. This is a targeted native transfer component test,
not an invocation of the entire installer or an audit of every workbook
dependency. The earlier all-new synthetic copy used the pre-fix formulas;
retest that fixture from a clean copy with the corrected planner.
Fresh copies require external-image permission again; the disposable
copy's IMAGE formula still reports that permission error. No live
notifications, installed PWA or production automation were exercised.

### Pre-event intake routing and historical IDs — Dec 17

All four remaining historical IDs are now independently verified from the
actual Breaking Point profile links/redirects: [Tkay 705](https://breakingpoint.gg/players/705/Tkay),
[KB 174](https://breakingpoint.gg/players/174/KB),
[Ruper 176](https://breakingpoint.gg/players/176/Ruper), and
[Nate 394](https://breakingpoint.gg/players/394/Nate). The fixture now contains
all 16 real IDs; the match-state regression still uses simulated payloads.
The visible Huntsmen roster page confirms numeric player links, an H1 team
name, the Last 5 Matches boundary, and a wsrv.nl encoded direct BP logo.
The official Minor I schedule URL selects heading PRO-AM MINOR BRACKET
(Jan 8–10), with unresolved qualifying teams. No January qualification
outcome was inferred.

The existing Discord scheduler now selects a configured eligible upcoming
Pro-Am period up to 21 days before its start (and through its event dates),
instead of waiting until the Minor I period begins. With both live intake
switches disabled by default, its new path requires 12 current official CDL
regular-season pro standings teams, four additional named participants from
the exact BP event, all four AM names in the selected official CDL bracket,
and exactly four stable BP numeric player links in each active roster.
It parses only the team header roster, not alumni or statistics. Direct
logo URLs are allowlisted; missing/ambiguous source records block intake.
A reviewed manifest remains an independent fallback; FACEIT is optional.
The automatic path does not certify raw HTML from Apps Script yet; captured
visible Huntsmen markup and synthetic official schedule/standings fixtures
test parsing. The Jan 5–6 qualifiers must actually take place first.

The structural planner accepts approved Season Setup event routes with four
explicitly identified unused AM placeholders rather than a fixed min1.2
sheet. Later transfer plans preserve formula/value history for all prior
Final period labels; the existing native cutPaste readback gate is retained.
NEW_AM_EVENT_ROUTES can map future eligible Season Setup tab IDs to objects
containing eventId, cdlUrl (official selected schedule URL), heading (exact
event bracket heading), and placeholders (four existing blank AM blocks).
Minor I is preconfigured. Future unknown bracket templates, full sheet
capacity, and event formats other than 12 pro + four AM fail closed; don't
guess routes or resize formula domains automatically. This is extensible
routing, not proof that every future template is compatible. The scheduler
installs only before play and only if NEW_AM_STRUCTURE_ENABLED=true in
addition to NEW_AM_DISCOVERY_ENABLED=true; all 16 layouts must pass before
any first-appearance ledger writes. It uses the existing user/script locks,
a workbook/period structural reconciliation guard, and no new triggers.
Kickoff history must contain all 34 completed series; earlier unresolved
named fixtures cause history verification to stop. Nothing is enabled in
production.

Targeted local tests: new-am-intake (new source/routing guards, captured live
Huntsmen markup), new-am-structure (later-event two-period transfer plan),
new-am-qualification, new-am-integration, new-am-staging. All pass. A native
copy must still verify full multi-period transfers, actual score/formula
parity, automatic HTML responses, and real Apps Script scheduler invocation.
The isolated browser test was attempted but the execution image has a
Chromium wrapper with no browser binary; no deployed branch preview or
installed test mobile PWA exists. Real isolated Discord and OneSignal
delivery still needs a separate channel webhook, staging app / test device
subscription, preview site, and copied Apps Script project. Do not use the
league webhook/app or deploy production to satisfy the test.

No merge, deploy, production sheet edit, notification, new trigger or switch
change was performed.


### Private staging website — Dec 17, 2026

Commissioner approved isolated preview and test-only Discord/OneSignal
destinations. Owner-private copy of the frontend at commit 6ed35b7:
https://fgbf-issue-146-staging.magnificenthouse5.chatgpt.site/#moves .
It uses the bundled snapshot plus two explicitly synthetic AM records, no
production feed, lineup endpoint, Discord invite or waiver form URL.
Staging banner and distinct installed-app name/cache prefix identify it.
The live browser passed owner access, guest mode, Moves rendering, active
individual claim deadline (countdown observed decreasing), locked player's
next regular waiver window and displayed one-AM maximum. These are UI
fixture results, not native claim execution, live feed verification or
installed-PWA/service worker certification.

Staging Apps Script project (copied, no live deployment/triggers):
https://script.google.com/home/projects/1kz6VM-ARqgEzTXrIjisHl7pBkoV-mijZKdMY9KbNO1AbEjsj5d7w7Zqn/edit
with SHEET_ID and NEW_AM_STAGING_SHEET_ID set to the isolated workbook.
PR code still needs to be synchronized into that copied project. Discord
and OneSignal dashboards require account sign-in; no test webhook/app or
subscription has yet been created, and no provider delivery attempted.
Production remains untouched; draft PR is not ready to merge.

### Installed iPhone push transport — Dec 17, 2026

Created a separate OneSignal app (FGBF Issue 146 STAGING), configured
custom web push for the private staging origin with auto-resubscribe off.
The preview's test-only notification panel reuses the SDK/permission/worker
logic, but substitutes isolated app configuration and local enrollment
(no real league PIN, no calls to the production feed/device registry).
Verified exactly one subscribed iPhone in the staging app; marked it as the
sole test subscription. At approximately 6:40 PM ET OneSignal Test & preview
accepted the isolated “FGBF STAGING · New AM waiver registered” notification
with launch URL pointing to staging #moves. Commissioner confirmed “it
works” after being asked to confirm phone receipt and open the notification.
This verifies installed iPhone push transport, not the Apps Script REST
sender or real owner-registry enrollment. No league owner was targeted.
Discord web client remained on its connection-problem screen after sign-in
and one refresh; separate Discord test channel/webhook and native staging
Apps Script scheduler/formula checks still require execution. Do not merge.

### Native staging Apps Script synchronization — Dec 17, 2026

In the explicitly isolated staging project, synchronized all 12 changed .gs files from commit 20cd628 (AverageFill, Code, Discord, Moves, Push and all seven NewAm modules). Each final editor paste was independently copied back and compared byte-for-byte to the GitHub source; saved changes and reloaded the editor, confirming all seven new files persisted and previewNewAmKickoffIdentities was selectable. No deployment or production change.

Attempted the first read-only native historical box-score audit. Google required fresh OAuth consent for the copied project and displayed its unverified-app warning naming the commissioner as developer. No execution result yet; user must authorize the isolated project before native audit, automatic discovery, scheduler, structural/formula parity and registration tests can run. Do not count the attempt as a pass. The January qualification outcome remains unknown until the qualifier completes. Installed iPhone OneSignal transport remains previously verified; isolated Discord webhook and Apps Script REST sender remain pending. No provider notifications sent in this continuation.

### Native authorization, source, layout and notification regression — Dec 17, 2026

After commissioner granted OAuth consent, native previewNewAmKickoffIdentities completed at 6:52 PM ET with HISTORICAL_BOX_SCORE_VERIFIED: all 16 real numeric IDs and aliases from the four completed matches. This is still not an exhaustive audit of all 34 Kickoff series. Native previewNewAmPrimarySources completed but all three schedule inventory responses contained no recognizable records; this remains an actual source/schema blocker. In previewNewAmAutomaticStaging the official standings HTML parsed all 12 current CDL teams; BP Huntsmen team page parsed all four stable active player IDs and the direct logo. Dec 17 correctly returned no scheduler target; simulated Dec 18 selected min1.2/event 1246. The actual event feed had 15 schedule rows and incomplete four-AM field, so automaticQualification refused registration. The raw CDL schedule HTML did not contain the expected bracket heading either. Future recognized bracket/roster proof is not certified. No real Jan qualifiers inferred.

The dedicated existing synthetic workbook passed all 16 native newAmLayoutProof_ checks (6:58–7:03 PM ET); each player had correct mode rows, average and List helpers, role, mapping and team logo. Runtime was nearly five minutes, too slow to safely perform the whole registration. Refactored native structural proof to reuse a per-context, per-period bounded snapshot (no persistent cache; rebuild after structure writes), then reuse it across locked registration updates only. Four local suites (integration, intake, structure, staging) passed, including a new regression for one read across four players and a fresh context detecting logo failure. All three changed scripts synchronized in the isolated Apps Script editor, with exact text readback. New guarded synthetic regression (limited to exact isolated workbook ID/name and explicitly synthetic fixture) started at 7:09 PM ET; next check execution log for completion, ledger counts and historical score/formula parity. Do not treat preflight as full native registration.

OneSignal REST sender: created staging-only API credential and stored it in isolated script properties (never committed). Extended staging sender to independently select push or Discord without mixing credentials; default combined mode remains fail-closed. Added isolated per-provider tests; suite passed. Native sendNewAmStagingPushOnlyTest ran at 7:04 PM ET: both start and clear returned HTTP 200 with provider IDs accepted, consumed the enable flag, and targeted exactly the previously verified commissioner iPhone subscription. Commissioner confirmed both notification receipt in chat. First staging key was accidentally visible in a tool output during configuration; it was invalidated by rotation after the send, with replacement securely saved to the same isolated script property. No production credential used; no new test delivery needed to repeat transport proof. Discord web app still showed connection problem, so isolated webhook creation/delivery is outstanding.

Production remains untouched. Keep PR draft; no merge or production deployment.

### Native synthetic registration completion checkpoint — Dec 17, 2026

Recovered the actual execution record after the prior chat stopped. Native
`runNewAmSyntheticStaging` started at 7:09:43 PM ET and completed in 310.192 s.
At 7:10:25 the log reported SYNTHETIC_LAYOUT_VERIFIED with 16/16 null errors.
At 7:14:53 it reported STAGING_REGISTRATION_COMPLETE, all 16 registrations
ok (AM open), ledgerCount=16, historicalScoreFormulaParity=true and
historicalAverageFormulaParity=true, phase=running, fixtureOnly=true.
This verifies native synthetic registration and the audited historical formula
parity, not future real qualifiers, exhaustive workbook statistics/value parity,
claim recovery, trigger execution or mixed-roster whole-installer behavior.
Runtime remains close to the six-minute execution limit; optimize/bound and
verify retry/idempotence before production. No test was repeated, no owner was
notified and no production change was made in this continuation. Actual CDL
schedule parsing/qualification is still blocked on source evidence; isolated
Discord delivery remains outstanding. Keep draft and do not deploy.

### Final native registration repair and current release checkpoint — Dec 17, 2026

The 7:09 PM run's ledger alone was misleading. Direct staging workbook
readback later found only STAGE4P4 in Rosters 2.0 R/U (1/16 in each), despite
16 ledger rows. Per-player sequential writes were susceptible to stale pool
slot reads. Replaced them with one guarded, atomic batch with reserved unique
slots, one bounded pool snapshot per column, native Sheets Values readback of
both pool columns plus the durable ledger, and idempotent retry that fails
closed on incomplete or duplicate registration records. Local tests cover
16-player/48-request planning, unique addresses, duplicate inputs, ambiguous
response, retries and missing pool readback. At 9:03:21–9:05:17 PM ET native
retry recognized all 16 records and preserved historical value/formula hashes;
this was a retry, not proof of fresh writes. At 9:12:35–9:15:12 PM ET the exact
isolated synthetic fixture reset/repair ran successfully; all 16 NEW registrations
returned ok, ledgerCount 16, historicalScoreFormulaParity=true,
historicalAverageFormulaParity=true, priorPoolCounts=[1,1], batch plus verification
97,398 ms, total 157 s (compared with original 310 s). Separate native Sheets
connector reads confirmed 16 distinct synthetic players in both Rosters 2.0 R/U,
and 16 unique AM open ledger records. No owner rosters, real player/scoring cells,
production data, or notifications changed. This certifies the fresh all-new
synthetic native registration path and the audited historical range hashes.

CDL schedule monitor now reads bounded official Next.js pageProps in addition to
visible HTML, never arbitrary scripts. Native 9:05:56–9:05:58 PM test returned
REVIEW_LEADS from all 3 official sources: season announcement, homepage, Elite
page. The actual records include Minor I Qualifier, NA and regional Cups through
#12, Elite qualifiers and Open leads. qualificationVerified=false is intentional:
no January outcome exists yet and the exact official Pro-Am bracket/active roster
qualification proof remains unverified against future real participants. No
registration from schedule alone. BP Huntsmen roster and 12 CDL pro standings
already passed native source validation; FACEIT remains optional.

Individual AM claim settlement now stores a durable reconciliation guard before
calling the legacy multi-write award path and retains it on an ambiguous failure.
Local injection confirms it blocks blind re-award and clears on confirmed success;
actual isolated native claim-award/recovery and real scheduler-trigger execution
are still unverified. NewAm.gs synchronized into isolated script with exact editor
readback. All updated registration, structure, staging and qualification modules
were also synchronized. No production switches/triggers enabled.

Merged the six latest main commits into the draft branch only (merge 46ead75),
retaining the 48-pick draft board, CSS, AM countdown and league functionality;
resolved only the two app/service-worker cache-version conflicts. Local syntax,
new-AM countdown and draft-board render assertions passed; logo path existence
checked against actual untruncated GitHub tree instead of a local binary copy.
Compare after merge: 0 behind main. The current isolated frontend preview has not
been refreshed to this merged commit; native backend test was on isolated script.

Remaining release gates: isolated Discord webhook actual start/clear delivery
(Discord web client still connection-problem screen; commissioner asked to create
private test webhook and save URL only in NEW_AM_STAGE_DISCORD_WEBHOOK in isolated
script); native claim recovery and automatic source/trigger integration against
recognized real future bracket, native mixed-roster and future-period whole
installer verification, updated website/PWA integration regression. Do not merge
or deploy production until these are verified. iPhone OneSignal sender/receipt
previously confirmed; do not repeat. Usage preference recorded in CHATGPT_HANDOFF.md.

### Isolated Discord webhook — Dec 17, 2026, 9:28 PM ET

Commissioner configured private test-only Discord webhook directly in isolated Apps
Script properties. One-time Discord-only sender executed at 9:28:08 PM; at
9:28:19 both start and clear returned HTTP 204, execution completed 9:28:20.
Staging test labels, mentions disabled, no iPhone push or production league
webhook used. Provider acceptance verified; await commissioner confirmation of
both messages appearing in the private channel. Do not repeat the test unless
there is a discrepancy. One-time authorization flag consumed by sender.

Commissioner confirmed both private Discord messages appeared. Discord delivery is fully verified. Do not repeat Discord or iPhone notification tests. Commissioner clarified release goal: validate automated qualification and registration using controlled historical/synthetic cases before the January qualifier; do not require actual January matches to be played. Real future-source compatibility remains a known limitation; certify the fail-closed handling and monitored qualification-to-registration path before production.

### Per-team intake and CDL source finding — Dec 18, 2026 (Claude)

**Commissioner priority:** register an AM team as soon as its own berth is confirmed,
not after all four. Implemented on this draft PR; no production switch changed.

- `newAmBracketTeams_`: still requires all 12 official pros in the BP event field;
  now accepts 1–4 non-pro berths (`complete` flag when all four). More than four or
  duplicate names fails closed.
- `newAmCdlBracketProof_`: returns only the BP AM teams the official bracket section
  names (heading must still be unique). Teams not named are "not yet", never inferred.
- `newAmAutomaticQualification_`: BP roster pages fetched only for CDL-confirmed teams;
  report carries 1–4 teams (`fieldComplete`). Manual reviewed manifest also accepts 1–4.
- `newAmStructurePlan_`: placement per team. A placeholder is free while exactly one
  block still carries its own logo and no installed qualified team has that name.
  Order: same-name placeholder (requalifying Kickoff team) → the placeholder holding
  that team's returning players → next free in route order. A team whose player is
  still listed in a free placeholder this batch does not overwrite is **deferred**
  (no write) until that placeholder is used. A team that already owns an installed
  block but no longer proves (roster changed after install) **fails closed** for
  commissioner review — never moved or duplicated.
- `newAmInstallStructure_`: skips teams that already prove; readback only for teams
  written in this batch; returns `teams`, `placeholders`, `deferred`, `installedTeams`.
- `newAmDiscoveryPoll_`: registers candidates only from teams whose four players all
  prove (`INTAKE_PARTIAL` / `INTAKE_COMPLETE` / `INTAKE_WAITING_FOR_LAYOUT`). Polls on
  every 5-minute tick within 4 days of the event start (qualifiers), 15 min before.
- Waiver fairness: unchanged individual 48h windows (capped 6h before first match);
  an earlier-confirmed team's players simply open earlier. One-AM cap, rolling order,
  returning-AM exclusion and the durable ledger are unchanged.

**CDL source finding (blocking for automatic mode):** the official schedule page
(`schedule?stage=major-1&tab=minor`) returns no bracket in its raw HTML (checked
Dec 18 from outside Apps Script: only title/meta). The bracket is rendered client
side, so the heading parser can never pass natively. A read-only probe
(`probeCdlMinorBracketSource`, project files `fgbf-site/issue146/CdlBracketProbe.gs`,
not committed) was sent to the commissioner to run in the isolated project to find
the data source. Until fixed, automatic mode fails closed at the CDL step and the
reviewed manifest fallback (`NEW_AM_REVIEWED_QUALIFICATION`, now 1–4 teams) applies.

BP event 1246 snapshot (Dec 18): 16 teams, 12 pros listed; 8 R1 matches each with one
pro and an empty slot, 4 QF matches with one pro each; no AM named yet.

**Mixed helper:** Appendix A reviewed and committed as `runNewAmMixedStructureStaging`
(NewAmStaging.gs), now two-step: MIX ONLY 1 (returning DiamondCon) alone — must take
Gentle Green — then the other three, which also exercises the incremental native path.
Pass = `MIXED_STAGING_PASS` (16 proofs, history parity, guard clear). Not yet run.

Local tests (simulated, Node): new-am-intake (adds incremental source-to-scheduler
1 → 3 → 4 teams), new-am-structure (adds incremental placement/deferral/changed
roster), new-am-mixed-helper (new), plus the other new-am suites and draft-snapshot
re-run because shared files changed. All pass. No native run yet for these changes.

**Decision (commissioner, Dec 18, 2026 3:21 PM ET): "Breaking Point only, seen twice."**
Three read-only probes in the isolated project showed the CDL schedule page carries
only a Contentstack reference per tab (minor `blt74b9dcb6113a0c08`); the browser
loads the bracket from AWS AppSync/API Gateway endpoints whose keys live in the
site JavaScript. Not a supported public source, so not used. Default automatic
evidence is now: all 12 official pros in the BP event field; the AM team listed in
the target BP event on two polls at least 10 minutes apart (`newAm:bpSeen:<period>`
script property; a listing that disappears resets); four stable player IDs on its
BP team page; complete prior history. `route.evidence:'cdl-html'` keeps the old
official-HTML proof as an option. Report source label: "BP event field (stable
across polls) and BP active roster". Timed staging fixture adapters updated
(simulated BP sightings pre-aged); its earlier native PASS predates this change.

**Native mixed run #1 (Dec 18, 3:27–3:29 PM ET, isolated project, mixed workbook):**
failed closed in the planner before any write ("Transferred returning player requires
verified historical formula migration: DiamondCon"; no guard set, no batchUpdate).
Cause: Season Setup marks the finished Kickoff period **"Complete"** (Audit.gs), but
the NewAm modules only accepted "final", so the prior-period list was empty. Fixed
with `newAmPeriodDone_` (Final or Complete) in Structure, Qualification history cache,
scheduler target selection and staging preview. Real bug for production too.

**Native mixed run #2 (3:31–3:34 PM ET):** step 1 (MIX ONLY 1 with returning DiamondCon)
**installed and passed its own readback** (layout proofs + DiamondCon historical
average/series parity). Step 2 failed closed in the planner, before any write:
"Missing average template formula". Cause: the planner's fixed template rows
(average2.0 row 123 / List2.0 row 62) were DiamondCon's rows, which step 1 had just
archived by the transfer. Worse, the List template would then have pointed new
players at DiamondCon's relocated row. Fixed: template = a verified live player row
with its own unique List2.0 helper (prefers 123, else nearest valid row; never a row
moved in the same batch); row/label numbers come from that row. Helper made
resume-safe (a rerun sees MIX ONLY 1 as already installed).
Run #3 (3:38–3:39 PM ET) failed closed before writing: "No verified average2.0/List2.0
template row". Real Kickoff rows name the player by formula (`=min1.1!B359`), which
the new template check wrongly rejected. Fixed; formulas read via Sheets API from the
mixed copy to confirm the real shape (C uses `$M124:$CG124` + `$M121:$CG121`, D–G
`M$121:CG$121`, List helper `=average2.0!B124` + `average2.0!$M124`).

**Native mixed run #4 (3:41:53–3:44:58 PM ET): MIXED_STAGING_PASS.** Step 1 saw MIX
ONLY 1 already installed (26.9 s, no write). Step 2 installed MIX ONLY 2/3/4 into the
Huntsmen, OMiT Brooklyn and Gentle Pink placeholders in one batch (109.9 s), skipping
MIX ONLY 1. 16 layout proofs, no failures; DiamondCon historical score parity true;
min1.1 A1:ET420 hash unchanged across run 4; no structure guard set. Step 1's own
DiamondCon parity was proven by installer readback in run #2. Spot check via Sheets
API: List2.0 helper rows for new players point at their own average2.0 rows (e.g.
List 69 `=average2.0!B162` with `$M162`/`$M160`; List 80 `=average2.0!B181` with
`$M181`/`$M176`), so no stale refs to DiamondCon's old or relocated row.
Still open natively: future-event template routing/parity, isolated waiver
award/recovery (dummy owner files), desktop + installed-PWA owner regression; optional
re-run of the timed scheduler fixture (its adapters changed).

### Future-event parity and native claim award/recovery — Dec 23, 2026 (Claude)

**Future Pro-Am tabs.** Read-only check of the production workbook: the
Minor 2, Major 2 and Minor 3 tabs are identical to min1.2 in A1:Z420 (all
2,074 entered values and formulas, own-tab references normalized), including
the same 16 team blocks and the same four AM placeholder logo rows. The native
mixed-workbook PASS on min1.2 therefore covers their layout. Unrouted periods
are skipped quietly by `newAmScheduledTarget_` (no route = no target, no
error, no write); enabling one later needs an approved NEW_AM_EVENT_ROUTES
entry and that event's 12 verified BP pro IDs in AM_VERIFIED_PRO_IDS.
Known limit, fail-closed: new average2.0 blocks are placed only in rows
129–220 (the public feed also reads average2.0 only to row 220). Production
rows 151–220 are free now (70 rows); Minor 1 needs about 32 plus 4 per
returning transfer, so Minor 2 should still fit but Major 2 / Minor 3 will
stop with "No isolated capacity" until that window (installer and Code.gs
together) is widened. Not needed for the Jan 5 release.

**Native claim award/recovery (isolated project, staging workbook 1th4uDT…).**
`runNewAmClaimAwardStaging` (NewAmStaging.gs) ran 6:01:56–6:06:19 PM ET:
**CLAIM_STAGING_PASS, 20/20 checks.** Real due STAGE fixture windows, real
`settleNewAm_` → `runClaims_` → `applyMove_` path; owner Private Lineup writes
redirected to a dummy "Lineup" tab in the staging workbook; notify_/post_
captured (0 messages). The isolated project never ran regular min1.1 claims,
so the helper set `claimsRun:min1.1` for the run only (production has it).
Shah (waiver #1) won STAGE1P1 dropping Swooty; Huq lost STAGE1P1 and then won
STAGE1P2 dropping Nate (rolling order; winners moved to the back:
Tan, Lij, AR, Ilya, Roho, Chin, Huq, Shah). Simulated ambiguous award write:
guard kept, no roster change, claims still Pending, next run refused
("requires reconciliation"). Simulated timeout after awards: guard stage
awardsComplete; next run resumed clearance only (all 16 windows AM cleared,
no re-award, no extra Transactions row), guard cleared, idle rerun no-op,
min1.1 hash unchanged. Whole run took 4.4 min for five settle passes plus
setup and checks; one production pass is a fraction of that.

### Desktop render check and release plan — Dec 23, 2026 (Claude)

Commissioner chose (decision card): local site checks now, a 2-minute phone
check right after release. Playwright render of this branch (360 px and
1280 px, service worker blocked, feed replaced by the sample snapshot plus
three `newAm` entries) showed "New AM waivers" with the open window's ET close
time and live countdown, "Processing · claims closed" for a due window and the
locked reason for a deferred one; no page errors. Owner claim/pickup flows are
covered by tests/owner-actions.cjs, owner-login, owner-sessions, free-agent
(all 27 test files pass). Merged main (Christmas CSS) into the branch.

**Release (only after commissioner approval):**
1. Mark PR 149 ready and merge it. GitHub Pages deploys the site; bump the
   `?v=` / sw.js VERSION first if main moved since.
2. Production Apps Script ("FGBF public feed"): replace AverageFill, Code,
   Discord, Moves, Push; add NewAm, NewAmDiscovery, NewAmFaceit,
   NewAmQualification, NewAmRegistration, NewAmStructure, NewAmStaging
   (staging helpers refuse the production workbook). Save, then Deploy >
   Manage deployments > New version (same /exec).
3. Leave every NEW_AM_* flag off and check one discordTick run is clean.
4. Turn on NEW_AM_DISCOVERY_ENABLED and NEW_AM_STRUCTURE_ENABLED. Minor 1 is
   inside the 21-day window, so polling starts (15 min, 5 min from Jan 4).
   PRIMARY and FACEIT monitors stay off.
5. Phone check (installed app): open Manage > Add or drop, sign in, confirm
   the page loads, no "New AM waivers" list yet, free agents still listed.

**Rollback:** instant = set NEW_AM_DISCOVERY_ENABLED and
NEW_AM_STRUCTURE_ENABLED to false (nothing new registers; existing windows
still settle through the normal claim run). Full = Deploy > Manage
deployments > pick the previous version, restore the five changed files
from the pre-merge commit, delete the seven NewAm files, revert the merge
on GitHub. If a structure guard (`newAm:structureUnconfirmed:*`) or claim
guard (`newAm:claimUnconfirmed:*`) is ever set, stop and reconcile by hand.

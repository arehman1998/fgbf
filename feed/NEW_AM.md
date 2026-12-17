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

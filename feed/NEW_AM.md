# Issue #146 — draft, not deployable yet

This is the individual-waiver foundation. Do **not** install or merge as an
end-to-end implementation. No production changes were made.

- Existing 5-minute transaction tick, private claims ledger, rolling priority and
  owner move checks are reused; no trigger is added.
- New AM registration has a 48-hour deadline, capped at first match minus six
  hours if the normal expiry overlaps first match. A previously published cap
  can clear on the next tick, but a newly computed cap already in the past
  defers to the next regular window. Unknown first-match time blocks clearance.
- Existing 24-hour drop waivers are unchanged. Claim details are owner-private.
- Site and installed PWA share the Moves UI. Individual waiver status/deadline
  is included in the authenticated view, not in the public feed.
- Notifications use existing OneSignal queue and Discord webhook. Discord
  successful sends are recorded; ambiguous transport failures can still duplicate
  (Discord webhook has no provider idempotency), so delivery requires further
  verification. No live notification was sent.

## Remaining blockers before deployment

1. Identify and validate a Breaking Point source that proves qualification,
   current event roster (player IDs and AM classification), and complete current
   season fantasy-event appearances, including pagination/failed-page behavior.
   The existing public schedule only supplies event/team/match metadata and its
   completed and upcoming lists are capped. No absence-of-appearance claims can
   be derived from that feed. The commissioner explicitly chose Breaking Point
   only. Do not use a manually supplied intake as a substitute.
2. Verify safe structural installation against the actual upcoming scoring
   template, List2.0, Matchup Center, Season Setup logos, average2.0 and available
   player pool. Preview all formula changes and confirm official totals are
   unchanged. Registration ledger and player visibility must commit together.
   No writer is included yet; the pure registration plan cannot register players.
3. Test actual trigger and owner actions in a copied workbook: atomicity of
   awards/priority/ledger changes, partial delivery recovery, fresh roster/role
   classification, no race with stats/lineup-lock, cache invalidation (including
   public feed), and mobile/desktop UI. The inherited multi-write waiver award
   path is not atomic; it needs failure-recovery tests before activation.
4. Add public sanitized individual-waiver availability, independent of the
   private claims ledger, and test time/countdown refresh.
5. Deploy only after these pass. Keep the existing Apps Script URL and trigger
   schedule. No scoring source files were changed.

Local policy tests: `node tests/new-am-waivers.cjs`. The pre-existing
`tests/stats-period-team.cjs` fails on main 7a68e28 during route extraction
(SyntaxError); unrelated to this change.

# Moves: waiver claims and free agent pickups (design)

Replaces the Google waiver form with a **Moves** tab on the site. Same per-owner PIN as the lineup and trade forms,
same `doPost` in `Lineups.gs`, same fail-closed rule: if the script can't confirm the phase, the roster or the
Pro/AM list, it refuses the move.

Status: approved by the commissioner on 2026-12-14 (rolling waiver order, one new private tab, script writes the
roster cells listed below).

## League rules this follows (commissioner, 2026-12-14)

| Phase | When | What owners can do on the Moves tab |
|---|---|---|
| Locked | A period's first match until the handoff | Nothing. The tab says "Rosters locked". |
| Claims | Handoff (Mon 12:00 a.m. ET once the period is Final) for 24 hours | Add, reorder or cancel private claims. Every player on no roster is on waivers. |
| Claim run | End of the claims window (normally Tue 12:00 a.m. ET) | Script runs every claim in waiver order. |
| Free agency | After the claim run until the next lock | Add a free agent instantly, first come first served, with a drop. No waiver spot used. |

- Rosters are 6 players (4 starters + 2 bench). Every add needs a drop.
- Pro-Am: 5 Pro spots and 1 AM spot. Never more than one AM on a roster, and an AM can be dropped only for another AM
  (commissioner, 2026-12-24; List2.0 "Pro/AM" column, already used by trades).
- A player dropped during free agency is **On waivers** for 24 hours, then a free agent. If the lock comes first they
  stay on waivers into the next claims window.
- A player dropped by a waiver claim goes on waivers too (24 hours, same rule).
- Late stats can push the handoff back; the claims window starts at the real handoff, not the calendar Monday.

## Waiver order (commissioner, 2026-12-14)

Rolling. A team that wins a claim drops to the back (spot 8). When several teams win claims in the same run, the
first team to win ends up last: the first winner is 8th, the second winner 7th, and so on. A team never moves up
because of a claim. Order source: Standings 2.0 "Waiver" column (also mirrored in `Rosters 2.0` N18:N25).

## Switching over (Kickoff, commissioner 2026-12-14)

Kickoff's claims window (Mon Dec 14 12:00 a.m. → Tue Dec 15 12:00 a.m. ET) runs on the site. Claims already sent on the
old Google Form are copied into the Waiver Claims tab as Pending with the owner, the player and the order they were
sent (rank). The form never asked for a drop, so those claims show "pick a drop" on the owner's Moves tab; a claim
still without a drop at the run is Lost ("No drop was picked"). Waiver order decides who gets a player, not form time.

## Claims (private)

An owner enters ranked add/drop pairs: "Add X, drop Y", rank 1 first. Up to 10. They can reorder and cancel until
the window closes. Other owners never see them: the public feed (`Code.gs`) never reads the claims tab, and the
site only shows an owner's own claims after their PIN.

Checked when a claim is entered: the add is on no roster and is a real player (List2.0), the drop is on the
owner's roster, the pair keeps the Pro/AM rule. Checked again at the run, since earlier claims change rosters.

### The run (rolling order)

```
order = waiver order (Standings 2.0 "Waiver" column, 1 = first)
loop:
  for team in order:
    take that team's highest-ranked pending claim that is still valid
      (add on no roster, drop still on their roster, Pro/AM still OK)
    mark claims that are no longer valid "Lost" with the reason
    if a valid claim exists:
      apply it, mark it "Won"
      move the team down to just above this run's earlier winners
        (first winner of the run → 8th, second → 7th, ...; never up)
      restart the loop from the new first team
  stop when no team has a valid pending claim
write the new order to Standings 2.0 "Waiver" and Rosters 2.0 N18:N25
```

One claim is awarded at a time, always to the highest team in the current order that still wants a player.
Example, order Shah, Huq, Tan, Lij, AR, Ilya, Roho, Chin: Shah wins first and goes to 8th, then Tan wins and goes
to 7th. New order: Huq, Lij, AR, Ilya, Roho, Chin, Tan, Shah.

The run happens on the first 5-minute Discord tick (`discordTick`) after the window closes, once per period
(Script property `claimsRun:<period>`). Then one Discord message lists the results, and only the owners who won
a claim are pinged.

## Free agent adds (instant)

During free agency an owner picks a free agent and a drop. The script, under the script lock:

1. Checks the phase, the PIN, that the player is a free agent (on no roster and not on the Waivers list), that the
   drop is on their roster, and the Pro/AM rule.
2. Applies the move (below), logs it, and answers with the new roster.

First come first served is simply whoever's request takes the script lock first.

## Applying a move (what the script writes)

For an add/drop pair on owner O:

| Where | What |
|---|---|
| `Rosters 2.0` (owner blocks B/F/J/N, rows 2–7 and 11–16) | Replace the dropped player's cell with the added player. Lineup Center reads this. |
| `Rosters` (same layout) | Same replacement. "Free Agents & Waivers" reads this. |
| `Rosters` col U (Waivers) | Append the dropped player. Removed by the tick after 24 hours (if not locked). |
| Owner's Private Lineup `Lineup!B7:D12` | Replace the dropped player in the eligible roster (D), and in the default (B) and "Your change" (C) slots, so the new player takes that slot. |
| `Lineup Submissions` | Same replacement in the owner's row, if the dropped player was saved as a starter. |
| `Transactions` | One row: Date ET, Owner, Type ("Waiver" or "Free agent"), Added, Dropped, Note. |
| `Standings 2.0` "Waiver" column (and `Rosters 2.0` N18:N25) | The new order after the run. |
| `Waiver Claims` (new, private) | Claim rows and their result. |

It never writes scores, scoring tabs, Lineup Center, Standings formulas, or "FGBF 2027 — Commissioner Waivers".

When to drop the dropped player's time-on-waivers: the claim tab row keeps the drop time, so the tick knows when
24 hours have passed.

`LineupLock.gs` change: an owner with no saved lineup keeps last period's starters; a starter who was dropped must
be swapped for the player who replaced them (or skipped), never copied back in.

## New private tab: "Waiver Claims"

| Col | Field |
|---|---|
| A | ID (`W-001`, `F-001` for free agent adds) |
| B | Entered (ET) |
| C | Owner |
| D | Period (scoring tab id the window follows, e.g. `min1.1`) |
| E | Rank (claims only) |
| F | Add |
| G | Drop |
| H | Status: Pending, Won, Lost, Cancelled, Done (free agent add) |
| I | Note (why it lost, e.g. "Taken by an earlier claim") |
| J | Processed (ET) |
| K | Waivers until (ET), the dropped player's 24 hours |

## Site

- New `#moves` tab. The "Waiver Claims & Pickups" button and every "Waivers" link open it instead of the form.
  `config.js` keeps `waiverFormUrl` only as a fallback while the Moves script isn't installed.
- Phase line at the top, same wording as the Home phase line.
- Claims phase: your claims list (rank, add, drop), add a claim from a free agent/waiver list, move up/down, cancel.
- Free agency: player list with role tag and season average, "Add" asks which player to drop, then confirms.
- Locked: "Rosters locked" with the next claims window time.
- Public feed gains nothing private. Results show up in Transactions as they do now.

## Build order

1. This design (PR 1).
2. `Moves.gs` + the `doPost` route + tick hook + `LineupLock.gs` guard (PR 2). Changed script files are listed in the PR.
3. Site `#moves` tab and button change (PR 3).

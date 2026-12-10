# Code review, v157

Reviewed: `js/netcraft.js` (the new windows, the fill modes, the card lookup and
`paint`), `js/commands.js` (the `ends` argument of `connect`), `probe/`, and the
docs. Method: read the new code, ran the page in the preview browser at 1500 px
and 390 px, and asked a second reviewer for a fresh look. Every finding below
was true in the first build of v157; the fix is in the same build.

## Fixed after the review

| # | Finding | Fix |
| --- | --- | --- |
| 1 | **Group… and Connect… kept the selection from when they opened.** A shift-click while a window was open could change tiles the person did not mean. | The plan and the Apply list come from the selection at press time. The window redraws when the selection changes. |
| 2 | **"Keep my colours" froze the last view colour.** Ports → Off left the port colour on a tile with no colour of its own. | The mode is gone. State, Open ports, Fault score and Ping loss all write a colour again. A tile with its own colour keeps it in every mode. |
| 3 | **A pair with one arrow could take a second arrow** in the other direction, although the window said the pair was connected. | A pair counts as connected in either direction. **Both ends** makes the one arrow face both ways. |
| 4 | **The card sent private LAN addresses to a public resolver**, for a guaranteed empty PTR. | A private address is not looked up in public. The card says so, and shows the scan's name. |
| 5 | **All pairs could make thousands of links** in one press, with one undo step each. | The button stops at 60 links and asks for Chain or Star. |
| 6 | `fillBy()` read local storage once for each tile on every poll. | One read for the poll. |
| 7 | The new selects had no accessible name. | Each select has an `aria-label`. |
| 8 | A shape set by Group… was put back by the next poll. | Group… sets `shapePicked`, so the shape a person picks stays. |

## Checks that passed

- Group…: body shape and maintenance on 4 tiles, one undo step per tile.
- Connect…: a chain of 4 made 3 links; a second press said "Nothing new to
  connect". Up swapped the ends; Both ends wrote `ends: 'both'`.
- Connect…: the plan followed a new shift-click while the window was open.
- Fill by: Open ports gave 4 different greens for 0, 1, 2 and 4 ports; State put
  the state colour back.
- Device card: `8.8.8.8` gave `PTR dns.google` and two `A` rows. A private
  address gave the note and no request.
- 390 px: Group… 341/341, Connect… 339/339, no horizontal overflow.
- No console errors in any run.

## Open

- `/ping` did not answer on the build machine: the container denies a raw socket
  to `ping`. `probe/README.md` says so.
- The page could not reach the probe from the `https://` preview (mixed content).
  It is untested from a page loaded over `http://`.
- `/snmp` has not seen a reply from a real agent.
- Touch hold on the host map is still untested on a real touch screen.

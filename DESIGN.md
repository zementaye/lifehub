# LifeHub design notes

## The idea
One look tells you your day. Character: composed, botanical, exact. Its world is
the field notebook: a drawn plant on plain paper, and quiet type around it.

The adey abeba on Today is the only richly coloured thing in the app. Each habit
or due task is a bud, and it opens when that thing is done. It is a drawing, not
a cartoon: ribbed and notched petals, a disc of florets, thin stems, toothed
leaves, muted greens. No faces, no sun, no hills, no bounce.

Everything else stays neutral. Buttons are ink on light and off-white on dark.
Weights are 400 and 500. Corners are 10px on cards and 6px on controls. Data
colours are toned down and mean the same thing everywhere: money ochre, body
slate blue, done green, late red, saved things violet.

## The 15 rules and where they live
| Rule | In LifeHub |
|---|---|
| Jakob's law | Sidebar on desktop, tab bar on phones, Ctrl+K and / to search |
| Aesthetic-usability | One type family, one spacing scale, one accent, light and dark |
| Cognitive load | Long pages split into tabs or panels; forms open when asked for |
| Hick's law | Up to six category chips instead of a list; optional fields folded away |
| Fitts's law | Tick targets fill the row's left edge; 44px on phones; Add under the thumb |
| Miller's law | Navigation in groups of two to four |
| Doherty threshold | Ticks paint at once and save after; previews in about 150 ms; self-hosted font |
| Von Restorff | One accented button per view; today and overdue items stand out |
| Serial position | Today is first and Menu last on the tab bar |
| Peak-end | Every flower open; the week's closing question |
| Goal gradient | "4 of 6 done", buds left to open, savings bars with a weekly amount |
| Zeigarnik | "Workout in progress, continue"; overdue to-dos stay in Today |
| Tesler's law | Quick capture works out type, date, amount and category for you |
| Postel's law | "2.5k", "3 Oct", "tomorrow", "netflix.com" are all accepted |
| Proximity | Related figures share a card; the label sits on its field |

## Building blocks
- `{{ icon('trash-2') }}`: Lucide icons from `static/icons.svg`.
- Filters: `money`, `nicedate`, `dayspan(today)`, `weburl`.
- Macros in `templates/_macros.html`: `tick`, `delete_btn`.
- Behaviours in `static/hub.js`, set in the HTML:
  `data-autosubmit`, `data-show-when="field=a|b"`, `data-reveal="#panel"`,
  `data-close`, `data-fill="field:value"`, `data-step="field:2.5"`,
  `data-filter="#list"`, `data-cmd="add|search"`.
- `static/app.js` keeps the older pieces: confirm dialog, autosave, assistant.

## Files
- `capture.py`: plain-sentence parser. No AI call. `parse` never writes.
- `botanical.py`: draws the flower as SVG paths from a fixed seed.
- `insights.py`: read-only calculations (money left, week review, habit
  history, Ethiopian dates, search).

# LifeHub design notes

## The idea
One look tells you your day. The app is a road through the
Ethiopian highlands: deep green, saffron light, red rock, open sky.

**The road** (`static/road.js`) is a real-time 3D landscape in plain WebGL2, no
library. On Today every habit and due task is a stop, and the road lights up as
far as you've got, under the light of the current hour. It pauses off screen,
lowers its own resolution on slow machines, holds still for reduced motion, and
falls back to a row of dots without WebGL2.

**Animals.** Geladas, a walia ibex, Ethiopian wolves and bearded vultures live in
the scene. On flat pages they are plain silhouettes from `static/animals.svg`
(`ibex0` to `ibex7` and `wolf0` to `wolf7` are walking steps). Never decoration
on a working page: they belong to the landing page, Today's header and sign-in.

**Speed.** Edges are smoothed in the last pass (FXAA), not with multisampling,
which cost two thirds of every frame. Land shading and shadows are baked once.
`STEPS` in `road.js` lists what is given up on slow machines, in order.

**Movement has direction.** On the landing page scrolling moves one day from dawn
to night while the camera slides across, rises straight up into a map, falls
diagonally to the cliffs and backs away; words arrive and leave the same way
(`landing.js`, IN and OUT). The real screens then travel sideways and climb. In
the app a page arrives from the side you moved in the menu (`theme.js`, data-go).

**Colour** comes in panels. `.tone-sun` is the one number that matters most on a
page, `.tone-deep` is what's coming or how the week went, `.tone-sky` is the body,
`.tone-leaf` is food. A tone resets the tokens, so anything inside just works.
Lists and forms stay on plain surfaces. A palette is a pair, `--deep` and `--sun`.

**Type** is one family, Mona Sans. Titles and big figures use its condensed width
at 600; everything else is normal width.

**Motion** answers something: a page opening, a number arriving, a bar filling, a
tick. Nothing loops except the wind.

**Logging** is the app's main job. The Add sheet (`_log_sheet.html`, `log.js`)
opens on the last kind used, offers what the person usually logs, and everything
saved there can be undone.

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
| Peak-end | The whole road lit; the week's closing question |
| Goal gradient | "4 of 6 done", savings bars with a weekly amount |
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
- `nutrition_api.py`, `exercises.py`: food and exercise search over `reference/`.
- `static/road.js`, `scenes.js`, `landing.js`: the 3D road and where it goes.
- `static/log.js`: Add sheet, food picker, workout helpers.
- `daybook.py`, `static/day.js`: focus timer, sleep, water, journal. The timer is a
  start time in the browser, so it survives closing the page.
- `static/code.js`: the six-box email code.
- `insights.py`: read-only calculations (money left, week review, habit
  history, Ethiopian dates, search).

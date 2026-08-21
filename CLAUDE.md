# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A single-page browser trainer for the Advanced Omega II count from Bryce Carlson's
*Blackjack for Blood*, Chapter 7. Two independent trainers share the page:

1. the **playing-index quiz** — every hand × dealer-up-card cell of the strategy tables;
2. the **running-count drill** — deal a shuffled 52-card deck two cards at a time and
   type the running count after each pair.

See `README.md` for the user-facing behavior and `plan.md` for the author's draft
explainer prose (not yet wired into the site).

## Running it

Static site — no build, no package manager, no tests, no linter, not under version control.

```
python3 -m http.server 8000   # then http://localhost:8000/
```

Serve over `http://` rather than `file://`; the app requires `localStorage`.
"Testing" a change means reloading the page and stepping through a quiz; use
**Reset all data** in the header to clear state between runs.

## Architecture

Three files, loaded as plain globals in this order (`index.html` bottom):
`data.js` → `app.js`. No modules, no bundler, so everything is top-level and
name collisions are real. `index.html` holds all markup *and* all CSS.

### `data.js` — strategy data + answer semantics

The transcribed tables (`T_hardSD`, `T_softSD`, `T_hardDbl`, `T_softDbl`, `T_surr`,
`T_split_noDAS`, `T_split_DAS`) are objects keyed by hand, each row an array
positionally aligned with `DEALERS` (or `SURR_DEALERS` for surrender). Cell vocabulary:

| cell | meaning |
|------|---------|
| `'S'` / `'H'` / `'P'` | fixed stand / hit / split |
| `'*'` | another table governs this decision |
| number `N` | index: take the category's positive action if TC ≥ N |
| `{v,dir:'lt',alt}` | reversed special: act if TC **<** v, else do `alt` |

The read path is `rawCell(cat, handKey, dealer, rules)` → `normalize(cat, raw)` →
canonical answer `{kind:'always',action}` or `{kind:'index',value,dir,alt}`, then
`phrase()` for display and `answersEqual()` for grading. **All grading flows through
this pipeline** — the same canonical shape is what the UI submits, so new answer
forms must be handled in `normalize`, `phrase`, and `answersEqual` together.

`CATS` is the category registry: display names, the positive/negative action labels,
`handType` (`hardTotal` | `soft` | `pair`) which drives card rendering, and the
dealer-column set. `rawCell`'s switch also picks the DAS variant for splits.

The tail of the file is the running-count drill's data: `OMEGA2` (card tags — 4,5,6 = +2 ·
2,3,7 = +1 · 8,A = 0 · 9 = −1 · 10,J,Q,K = −2; the ace is 0 because Omega II side-counts
aces), `OMEGA2_GROUPS` for the setup-screen reference chips, and `buildShuffledDeck`.
The tags are balanced, so a full deck always counts down to 0 — the drill's summary
leans on that as a self-check, and a test that a deck sums to anything else is a real bug.

### `app.js` — quiz generation, state, rendering

- `HAND_ROWS` lists which rows of each table get quizzed. It must stay in sync with
  the table row keys in `data.js`; a row present in one and absent from the other is
  silently skipped (`rawCell` returns `undefined`).
- **Cell selection.** `state.cellsOff` is an *off*-list keyed `cat|handKey|dealer`
  (`cellKey`/`cellOn`/`setCellOn`), so absence means on: the default is everything, and
  cells added to the tables later default on too. `buildQueue` skips cells that are off,
  and `eachCell`/`countCells` walk only cells that actually exist. Keys are always built
  from the canonical `HAND_ROWS` / `CATS.dealers` values (`'10'` the split row and `10`
  the dealer stringify the same, but they never collide because the category is in the
  key), which is why the picker and the queue builder agree. The picker screen
  (`scCells`, `renderCellPicker`) re-uses `drawerCellRender`/`rowLabel`; one delegated
  click handler covers cells, row headers, column headers and the corner. Group toggles
  are **"anything still on → switch the lot off; already all off → switch the lot on"**
  — not "all on → off, else on", which resurrects cells you just turned off one by one.
  The selection persists across quizzes on purpose (drilling one subset repeatedly);
  *Reset all data* clears it, as does **Turn all on**.
- The options screen (`scRules`) is now shown for **every** quiz, since the cell picker
  lives there — it no longer short-circuits to `startQuiz` when no table rule applies.
  `refreshCellSummary` gates `#btnStart` on at least one cell being selected, and
  `startQuiz` re-checks for an empty queue. `openRulesScreen()` is the single entry
  point (from `#btnNext` and from a custom quiz's *Edit*).
- **Custom quizzes** (`state.presets`) are named snapshots of what the options screen
  decides: `{id, name, createdAt, cats, rules, off}`, where `off` is the *off*-list
  keys (same `cat|hand|dealer` form as `cellsOff`) restricted to the preset's
  categories — storing the off cells keeps the "absence means on" convention, so a
  preset picks up cells added to the tables later. `applyPreset` writes through to the
  live `state.cellsOff`: there is one selection, and a preset restores it by name.
  `editingPreset` holds the id the options screen is currently showing (null for a
  hand-picked run) and does three jobs — it labels the run in history
  (`current.presetName`), decides create-vs-update on save, and must be cleared on
  every path back to a hand-picked quiz (`#btnNext`, *New quiz*, *Discard*, reset).
  Saving under an existing name replaces that preset, and a rename onto one folds the
  two together rather than leaving a twin. `renderPresets` hides `#customCard` when
  the list is empty, so any code path that changes `state.presets` must call it.
- `buildQueue()` takes the cartesian product of rows × dealers, appends the
  **composition-dependent exception questions** — which are hard-coded there, not in
  the tables: (7,7)v10 standing (deck-dependent), (8,8)v10 and (7,7)v10 surrender —
  then Fisher–Yates shuffles. Each exception is gated on `cellOn` for the ordinary cell
  it is an exception to, so switching that cell off in the picker drops it too. Exception items carry `exc:true` and a `note` shown as
  feedback, and use a `|x`-suffixed `key` so their per-cell stats stay separate.
- Screens are sections in `index.html` toggled by `show(name)` against the `screens`
  map; there is no router. All wiring is `getElementById` + `addEventListener` at
  load time, so a new control means adding its `id` to `index.html` first.
- A document-level `keydown` handler, guarded on `screens.quiz` being visible, gives
  the quiz numpad shortcuts: `/` → left answer, `*` → right answer, `\` → comparator,
  digits/`-` → the index box, numpad ⏎ → submit, plain ⏎ → next question. The split
  between the two Enters is intentional (plain ⏎ must never submit, so it can't skip
  feedback) and the `answered` flag gates everything except "next". Digit handling
  reads `e.code` for `Numpad0`–`9` as well as `e.key`, so it survives NumLock being
  off; `#idxVal` is therefore `type=text` (a number input reports `''` for a lone
  `-`, which makes typing a negative index digit-by-digit impossible) with an `input`
  listener restricting it to a leading sign plus digits. The on-screen `.kbhint` row
  and the `.kb` chips on the buttons must stay in sync with these bindings.
- The drawer (`renderDrawer`) re-renders the live matrix from `rawCell` for the
  current question's category, so it reflects the selected rules automatically —
  but the legend/exception footnotes under it are hand-written per category and need
  updating alongside any data change.

### `app.js` — running-count drill

Self-contained block near the end of `app.js`, sharing only the screen map, the clock
formatters, and `escapeHTML` with the index quiz. `state.count` holds the shuffled deck
plus `pos` and the answer log, so a reload resumes on the exact pair.

Two things are deliberate and easy to break:

- **No feedback until the end.** `submitCount` records the answer and renders the next
  pair — nothing on `#scCount` reveals correctness, and the running tally of right/wrong
  is only computed on the summary. Don't add a live score to the drill header.
- **Each step is graded against absolute truth** (`rcAfter`, recomputed from the deck),
  not against the user's previous answer, so one slip doesn't cascade into 20 wrong rows.
  The summary reports the leading clean streak to make the first divergence obvious.

Keyboard-first: <kbd>Enter</kbd> in `#cVal` submits and advances, the input is re-focused
on every render, and a document-level keydown pulls focus back if it wanders. Empty or
non-numeric input is a silent no-op rather than an advance.

### Persistence

Everything lives under one `localStorage` key, `omega2quiz.v1` (`STORE` in `app.js`),
holding `{current, history, stats, count, countHistory, cellsOff, presets}` — `count`/`countHistory`
belong to the count drill, `cellsOff` to the cell picker, `presets` to the saved custom
quizzes. `current` includes the entire shuffled queue, so a reload resumes on the
exact question. `load()` runs the parsed object through `Object.assign(blank(), …)`, so
*additive* shape changes need no version bump; bump the version suffix for incompatible
ones, as there is no migration path.

The attempt timer is accumulate-on-event, not wall clock: `accrue()` folds
elapsed-since-`sessionStart` into `current.elapsedMs` and re-bases, and is called on
tick, answer, unload, and `finishQuiz`. Timing pauses when the tab is hidden and when
the user opens the history page from mid-quiz. Any new screen reachable from the quiz
must call `pauseTiming()`/`startTiming()` the way the history nav does. The drill has a
parallel set (`cAccrue`/`cStartTiming`/`cPauseTiming` over `state.count.elapsedMs`);
per-step times are derived as `elapsedMs` minus the sum of prior steps, so they always
add up to the total.

## Adding a category or table

Touch all of: a `T_*` table and a `CATS` entry and the `rawCell` switch in `data.js`;
`HAND_ROWS` in `app.js`; and, if the hand shape is new, `handDisplay`, `REP_HARD`,
`rowLabel`, and the drawer legend. The cell picker and the queue builder both derive
from `HAND_ROWS` + `CATS.dealers` + `rawCell`, so a new table shows up in both for free
— but the picker's own legend is hand-written alongside the drawer's.

## Data provenance

Indices are transcribed by hand from **image** scans of the tables in
`../blackjack-for-blood_carlson.epub` (a ZIP; Chapter 7 is `text/part0014.html`,
tables are `images/00056.jpeg`–`00062.jpeg`, in Table 7.1–7.6 order; `00055.jpeg` is
the Fabulous 18 and `00063.jpeg` is Table 7.7 H17). Values assume a 1–2 deck game;
the book's 4+-deck footnote variants are omitted. Decision priority is
**Surrender › Split › Double › Stand/Draw**; insurance (not quizzed) is flat TC ≥ +6.
Re-verify against the images before "fixing" a number that looks wrong.

Transcribed in the source material but deliberately not wired into the quiz:
Table 7.7 (H17 overlay) and the Fabulous 18 subset.

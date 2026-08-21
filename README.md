# Advanced Omega II — Trainer

A browser-based trainer for the **Advanced Omega II** system from Bryce Carlson's
*Blackjack for Blood* (Chapter 7), with two drills:

- **Strategy-index quiz** — shows you a hand and a dealer up-card and asks whether
  you should always take one action, always take the other, or — otherwise — the
  true-count index at/over which the action flips.
- **Running-count drill** — deals a shuffled deck two cards at a time; you type the
  running count after each pair.

## Run it

It's a static site. Because it uses `localStorage`, serve it over `http://`
rather than opening the file directly (some browsers disable storage on
`file://`):

```
cd omega2quiz
python3 -m http.server 8000
# then open http://localhost:8000/
```

## The running-count drill

**Start count-down** on the front page deals a freshly shuffled 52-card deck two
cards at a time — 26 questions, ending when the deck runs out.

- Type the running count and press <kbd>Enter</kbd>; the next pair appears
  immediately. The input keeps focus (and grabs it back if it wanders), so a whole
  deck is doable without touching the mouse. A blank or non-numeric entry is
  ignored rather than counted as an answer.
- **You aren't told whether you were right until the end.** No score, no verdict,
  no colour — just the next two cards.
- The summary then scores every step: the cards, their tags, what you said, the
  true count, how far off you were, and how long you took, with your longest clean
  streak from the top and the first divergence flagged.
- Each step is graded against the true count at that point, not against your
  previous answer, so a single slip doesn't mark everything after it wrong.
- Omega II tags are **4,5,6 = +2 · 2,3,7 = +1 · 8,A = 0 · 9 = −1 · 10,J,Q,K = −2**
  (the ace is 0 because it's side-counted). They're balanced, so a correct full-deck
  count-down always finishes on **0** — a built-in check on your own arithmetic.

Quitting mid-deck saves what you answered; reloading offers to resume on the exact
pair you left off, with the same deck.

## The strategy-index quiz

1. **Pick categories** (multi-select) — any of:
   - Hard Stand / Hit (Table 7.1)
   - Soft Stand / Hit (Table 7.2)
   - Hard Double yes/no (Table 7.3)
   - Soft Double yes/no (Table 7.4)
   - Surrender (Table 7.6)
   - Splits (Tables 7.5a / 7.5b)
2. **Set the quiz options:**
   - *Single vs. double deck* (only affects the (7,7)-vs-10 standing exception).
   - *Double-after-split allowed?* (picks Table 7.5a vs 7.5b) — shown only when
     Splits is selected.
   - *Which table entries?* — **Choose entries…** opens a picker showing each table
     you selected with every cell switched on. Click a cell to switch it off or
     on; click a **row** or **column** header to flip that whole row or column, or
     the top-left corner to flip the entire table. Group clicks read as "drop the
     rest of this": if anything in the row/column is still on, the click clears the
     lot; once it's fully off, the next click brings it all back. **Turn all on** /
     **Turn all off** do the same across every table.

     Everything is on by default, and your selection sticks between quizzes so you
     can drill one subset (say, just the 16s, or just the dealer-10 column)
     repeatedly. *Reset all data* or **Turn all on** puts it all back. The
     composition exceptions follow the cell they belong to — switch off hard 16
     vs 10 and the (8,8)-vs-10 surrender question goes with it. You can't start
     with everything switched off.
   - *Save as custom quiz…* — names everything above (tables, rules, and exactly
     which entries are on) and parks it on the landing page. See below.
3. **Quiz.** Every *selected* hand × dealer-up-card cell in each chosen table is asked once,
   in random order, plus extra questions for the composition-dependent
   exceptional cases. For each question you answer with one of:
   - **Always \<action\>** (e.g. Always Stand / Always Split)
   - **Never \<action\>** / Always Hit
   - an **index**: enter the true count and use the **≥ / <** toggle. Most cells
     are “act if TC ≥ index”; the reversed specials — (8,8) vs 10 and (3,3) vs 7
     — are “act if TC < index”, which is why the toggle exists.
4. **Show the table** opens a drawer with the full matrix for the current
   category, your current cell highlighted, plus the legend and exceptions.
5. **Stop quiz** ends early; your progress is saved to history either way.

### Custom quizzes

Once you've built a subset worth keeping — the 16s against the high cards, the
whole dealer-10 column, soft doubles only — **Save as custom quiz…** on the
options screen stores it under a name, and it appears in a **Custom quizzes**
section on the landing page:

- **Start** deals it immediately, restoring the tables, the rules *and* the exact
  entry selection, skipping the options screen entirely.
- **Edit…** loads it into the options screen instead, where the button now reads
  *Update “name”* — change anything and save again to overwrite it, or give it a
  new name to branch off a copy. Saving under a name that already exists replaces
  that one (after a confirm), so renaming onto an existing quiz merges the two
  rather than leaving a twin behind.
- **✕** deletes it.

A saved quiz stores the entries that were switched *off*, so cells added to the
tables later show up in it automatically. Starting or editing one also becomes the
live selection in the picker — there's only one selection, and a custom quiz is a
way of getting it back by name. Runs launched from one are labelled with its name
in the quiz history.

### Keyboard (numpad-oriented)

The whole quiz is drillable with one hand on the numpad — the shortcuts are
listed under the answer controls on screen:

| key | does |
|-----|------|
| numpad `/` | the **left** answer (Always *action*) |
| numpad `*` | the **right** answer (Never *action* / Always Hit) |
| `\` | flip the comparator between **≥** and **<** |
| `0`–`9`, `-` | type the index — the box is focused on every new question, and any digit pulls focus back to it if you've clicked away |
| numpad <kbd>Enter</kbd> | submit the index |
| <kbd>Enter</kbd> | next question |

The two Enter keys are deliberately different: plain <kbd>Enter</kbd> **never**
submits, so leaning on it can't skip past the feedback for a question you got
wrong. Numpad `/` and `*` also work as plain `/` and `*` for laptops without a
numpad, and numpad digits are read from the physical key, so they type whether
NumLock is on or off. Once a question is graded, the answer keys go inert and
<kbd>Enter</kbd> is the only live key.

## What's stored (localStorage key `omega2quiz.v1`)

- **current** — the in-progress quiz (categories, rules, the full shuffled
  question queue, position, running score). Reload the page and you're offered a
  **Resume**; it picks up on the exact question you left off.
- **history** — one record per quiz *started*: when, categories, the custom-quiz
  name if it came from one, how many of the
  N questions you got through, score, whether you stopped early, and the **active
  time spent** on the attempt. Reach it any time via the **Quiz history** link in
  the header; it also appears under each quiz's summary. Time is measured only
  while the quiz tab is focused and the quiz screen is open — it pauses when you
  switch tabs or open the history page — and it survives a reload/resume.
- **stats** — per-cell aggregate (asked / correct / wrong) across every quiz.
- **cellsOff** — the table entries you've switched off in the picker (stored as an
  off-list, so anything not named is on).
- **presets** — your saved custom quizzes: name, categories, rules, and the
  entries switched off in each (the same off-list form as `cellsOff`).
- **count** — the in-progress count-down drill (the shuffled deck, your position in
  it, and every answer so far), so a reload can resume it.
- **countHistory** — one record per drill: when, how many pairs you answered, how
  many you got right, whether you quit early, and the time taken. Shown under each
  drill's summary and on the **Quiz history** page.

*Reset all data* wipes all of it.

## Files

| file | purpose |
|------|---------|
| `index.html` | markup + styles + the drawer/quiz/drill/summary screens |
| `data.js` | the transcribed strategy tables, the answer resolver/phrasing, and the Omega II card tags + deck builder |
| `app.js` | quiz generation, the count-down drill, storage, rendering, event wiring |

## Semantics & priority

Numbers are **true-count indices**: take the action when the count is at or over
the index (or below it, for the two reversed split cells). When tables conflict,
the system's decision priority is **Surrender › Split › Double › Stand/Draw**.
Insurance (not quizzed here) is a flat “take it at TC ≥ +6”.

The index values assume a 1- or 2-deck game (the book's 4+-deck footnote variants
are omitted). Data was transcribed from the strategy-matrix images in the epub;
see `../` and the project memory note for provenance.

## Not included

The book's **H17** overlay (Table 7.7, "if the dealer hits soft 17") and the
**Fabulous 18** subset are transcribed in the source material but not wired into
the quiz yet — both are straightforward extensions if you want them.

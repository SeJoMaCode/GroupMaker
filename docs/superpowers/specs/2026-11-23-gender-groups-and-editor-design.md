# Gender-separated groups and editable group board

Date: 2026-11-23
Status: approved in chat, awaiting spec review

## Goal

1. Optionally split people into single-gender groups (men with men, women with
   women), using the spreadsheet's `Gender` column.
2. Let the user edit groups by hand before downloading slides — mainly to place
   people whose gender is `Unknown`.
3. Keep the "Max People per Group" sizing mode from the live branch.

## Base

Built on `claude/flexible-group-sizing-drker` (the branch GitHub Pages
publishes), not `main`. That branch already removed the "Balanced (by First
Visit)" strategy and the strategy dropdown, and added a group size mode:
"Number of Groups" or "Max People per Group".

## Spreadsheet format (unchanged except for requirements)

- First sheet only. Rows 1–2 ignored. Row 3 is the header row. One person per
  row from row 4.
- Columns are matched by header name, not by letter.
- `Person` — required always. The name drawn on slides.
- `Gender` — required only when the gender toggle is on. Values: `Male`,
  `Female`, `Unknown`. Matching is case-insensitive and trims whitespace; blank
  or any other value counts as Unknown.
- `First Visit` — no longer read or required.
- The on-page description is updated to match this (it currently says
  "Column A", which is wrong).

## Inputs

- Excel file upload (as now).
- Group size mode, as on the live branch: **Number of Groups** or
  **Max People per Group**, with its matching number input.
- New checkbox: **Separate groups by gender**, off by default.
- `groupingStrategies` stays as an object holding the single `randomGrouping`
  strategy, so another can be added later. No strategy dropdown.

## Grouping

**Toggle off:** everyone (including Unknowns) is shuffled into groups with
`randomGrouping`. Group count is N in Number of Groups mode, or
`ceil(people / max)` in Max People per Group mode. N may not exceed the number
of people. Headings: `Group 1`, `Group 2`, …

**Toggle on:**

- People are split into Male, Female, and Unknown.
- **Max People per Group mode:** men get `ceil(men / max)` groups and women get
  `ceil(women / max)` groups, each sized independently.
- **Number of Groups mode:** N groups are allocated between Male and Female in proportion to headcount,
  rounded, with each side that has at least one person getting at least 1 group.
  Example: 40 men, 20 women, N = 6 → 4 men's groups, 2 women's groups.
- Validation: N must be at least the number of non-empty sides (1 or 2), and
  each side cannot have more groups than people; the allocation is adjusted to
  respect this, and if impossible an alert explains why.
- **Group gender chips (Number of Groups mode only)** (added 2026-11-23 at user
  request, so groups match leaders picked in advance): a row of chips, one per
  group (`1 M`, `2 W`, …), click to switch. Defaults to the headcount split,
  men first. The clicked pattern is saved in localStorage
  (`groupmaker.groupGenders`) and reused when the group count matches.
  Generation fills each numbered group from its chip's gender; alerts if a
  gender present in the file has no group, or a gender has more groups than
  people. Reshuffle keeps the pattern. Max People per Group mode is unchanged.
- If there are no Male or Female people at all, an alert explains that.
- Each side is shuffled into its own groups with `randomGrouping`.
- Unknowns go to the **Unplaced** list.
- Headings: `Group 1`, `Group 2`, … numbered straight through (men's groups
  first). Each group carries an informational `label` (`Men` / `Women`) shown
  on its board card only, never on slides. (Changed 2026-11-23 at user request;
  originally `Men N` / `Women N`.)

The existing step that randomly shuffles the order of groups is removed; groups
appear in board order (men's groups first, then women's).

## Board (editor)

Shown after Generate, above the slides.

- One card per group, in a responsive grid, plus an **Unplaced** card whenever
  it holds anyone.
- Each name shows a small gender tag (M / F / ?).
- Each card header shows its member count; a summary line above the board
  shows group count, placed people, and the size range (e.g.
  `6 groups · 52 people · sizes 8–9`). Counts update live.
- Names can be dragged between any cards, including to and from Unplaced. Moving
  someone into an opposite-gender group is allowed.
- Group titles are editable by clicking them; the new title is used on slides.
- **Reshuffle** button re-runs grouping with the same people and settings as
  the last Generate. If the board has manual edits, it asks for confirmation
  first. Clicking Generate while the board has manual edits asks the same.
- No adding/removing people or groups.

## Slides

- Same rendering as today: 1920×1080, black background, 3 groups per image,
  one download link per image, plus Download All when there is more than one.
- Drawn from board state; every board change redraws them.
- Unplaced people are not drawn. A note near the slides says
  "N people not placed" while Unplaced is non-empty.

## Structure

No build step, SheetJS from CDN as now. DOM-free logic (parse, grouping,
state) lives in `groupmaker-core.js`, loaded by `index.html` with a plain
`<script src>` tag so it can be unit-tested with `node --test`. Everything that
touches the page stays in `index.html`. Pieces:

- **parse** — workbook → array of `{ name, gender }`.
- **grouping** — `groupingStrategies`, gender split, and allocation.
- **state** — `{ groups: [{ title, members }], unplaced, edited }`, with move and
  rename operations that trigger a re-render.
- **board view** — renders state as cards, handles drag-and-drop (native HTML5
  DnD) and title editing.
- **slides** — existing canvas drawing, fed from state.

## Testing

- Sample spreadsheet with mixed Male/Female/Unknown/blank genders.
- Unit tests for the core with `node --test` (no dependencies).
- UI tests: `tests/ui.html` drives the app in an iframe, run in the system's
  headless Chromium via `tests/run-ui.sh` (no installs). Checks: allocation math for several
  headcounts, Unknowns land in Unplaced, toggle off keeps everyone in groups,
  drag-and-drop moves people and redraws slides, title edits show on slides,
  Reshuffle confirmation, downloads still work.

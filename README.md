# GroupMaker

Randomly sorts people from an Excel sheet into groups and draws the groups as
1920×1080 slide images (three groups per image) for download.

Live site: https://sejomacode.github.io/GroupMaker/

## Spreadsheet format

- Only the first sheet is read.
- Rows 1–2 are ignored (use them for a title or anything else).
- Row 3 is the header row. Columns are found by header name, in any order. Header names must match exactly, including capitalisation (`Person`, `Gender`).
- One person per row from row 4.

| Column   | Required                         | Used for                                                                 |
|----------|----------------------------------|--------------------------------------------------------------------------|
| `Person` | Always                           | The name shown on the board and slides. Rows with a blank name are skipped. |
| `Gender` | Only with "Separate groups by gender" | `Male`, `Female`, or `Unknown` (any capitalisation). Blank or other values count as `Unknown`. |

Other columns are ignored.

## Using it

1. Upload the spreadsheet.
2. Choose **Number of Groups** or **Max People per Group** and enter a number.
3. Optionally tick **Separate groups by gender**:
   - Men and women are grouped separately. Groups are still numbered
     `Group 1`, `Group 2`, … (men's groups first); each card on the board is
     labelled Men or Women, but the slides only show the group name.
   - With Number of Groups, a row of chips (`1 M`, `2 M`, `3 W`, …) shows which
     numbered groups are men's and which are women's. They start from a split by
     headcount; click a chip to switch it so groups match leaders you've already
     picked. The pattern is remembered in this browser for next time (as long as
     the number of groups is the same).
   - With Max People per Group, each gender is sized separately.
   - People marked `Unknown` go to **Unplaced** for you to place by hand.
4. Click **Generate Groups**.
5. The board shows each group's size, plus a summary line (groups, people,
   size range). Edit the board: drag names between groups (or to/from Unplaced), and click a
   group title to rename it. The slides update as you go. Unplaced people are
   not on the slides.
6. Click **Generate Groups** again for a fresh shuffle (it asks first if you've
   edited the board).
7. Download the images.

## Development

No build step. `index.html` holds the page; `groupmaker-core.js` holds the
DOM-free logic (parsing, grouping, board edits).

- Unit tests: `node --test tests/`
- UI tests (headless Chromium, needs network for the SheetJS CDN):
  `bash tests/run-ui.sh` (set `CHROMIUM=/path/to/chromium` if it isn't on your PATH)

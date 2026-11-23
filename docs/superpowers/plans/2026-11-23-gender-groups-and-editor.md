# Gender Groups and Editable Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional "Separate groups by gender" toggle and an editable drag-and-drop board that feeds the slide images.

**Architecture:** DOM-free logic (spreadsheet parsing, grouping, board edits) moves into `groupmaker-core.js`, a plain script that sets `window.GroupMaker` in the browser and `module.exports` under Node. `index.html` keeps all page code: inputs, the board view, and canvas slides. Board state is one object, `{ groups: [{ title, members }], unplaced, edited }`. Every edit mutates it through core functions and then calls `render()`, which redraws the board and the slides.

**Tech Stack:** Vanilla HTML/CSS/JS, SheetJS 0.18.5 from cdnjs, Node 26 `node:test` for unit tests, system Chromium (`/usr/bin/chromium`) headless + `python3 -m http.server` for UI tests. Nothing gets installed.

**Spec:** `docs/superpowers/specs/2026-11-23-gender-groups-and-editor-design.md`

## Global Constraints

- Work on branch `gender-groups-editor`, which is based on `origin/claude/flexible-group-sizing-drker` (the branch GitHub Pages publishes). Do not touch `main`. Do not push.
- No build step, no `package.json`, no new dependencies, no installs.
- Spreadsheet: first sheet; rows 1–2 ignored; row 3 is the header; people from row 4; columns matched by header name.
- `Person` always required. `Gender` required only when the toggle is on. Gender values matched case-insensitively after trimming; anything other than male/female (including blank) is `Unknown`.
- Keep the existing "Number of Groups" / "Max People per Group" size mode.
- Slides stay 1920×1080, black background, 3 groups per image, with per-image download links and "Download All Images" when there's more than one image.
- Group titles: `Group N` with toggle off; `Men N` / `Women N` with toggle on.
- Unplaced people are never drawn on slides.
- Match the existing code style: 4-space indent, single quotes in JS, section banner comments.
- Commit messages end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## File Structure

- Create `groupmaker-core.js`: parsing, grouping strategies, gender allocation, board building, board edits, pagination. No DOM.
- Modify `index.html`: loads the core; adds the gender checkbox, board view, and Reshuffle; draws slides from board state.
- Create `tests/core.test.js`: Node unit tests for the core.
- Create `tests/ui.html`: in-browser UI tests that drive `index.html` in an iframe.
- Create `tests/run-ui.sh`: serves the repo and runs `tests/ui.html` in headless Chromium.
- Create `README.md`: spreadsheet format, usage, and how to run the tests.

Run unit tests with `node --test tests/` from the repo root. Run UI tests with `bash tests/run-ui.sh`.

---

### Task 1: Core module with spreadsheet parsing

**Files:**
- Create: `groupmaker-core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Produces:
  - `GroupMaker.normalizeGender(value: any) -> 'Male' | 'Female' | 'Unknown'`
  - `GroupMaker.parsePeople(rows: any[][], { requireGender?: boolean }) -> Person[]`, where `rows[0]` is the header row and `Person = { id: number, name: string, gender: 'Male'|'Female'|'Unknown' }`. `id` is the person's index in the returned array. It throws `Error` with a user-facing message.

- [ ] **Step 1: Write the failing tests**

Create `tests/core.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const GM = require('../groupmaker-core.js');

test('normalizeGender maps case and whitespace, defaults to Unknown', () => {
    assert.equal(GM.normalizeGender('Male'), 'Male');
    assert.equal(GM.normalizeGender('  female '), 'Female');
    assert.equal(GM.normalizeGender('MALE'), 'Male');
    assert.equal(GM.normalizeGender('Unknown'), 'Unknown');
    assert.equal(GM.normalizeGender(''), 'Unknown');
    assert.equal(GM.normalizeGender(undefined), 'Unknown');
    assert.equal(GM.normalizeGender('Other'), 'Unknown');
});

test('parsePeople reads Person and Gender by header name', () => {
    const rows = [
        ['First Visit', 'Gender', 'Person'],
        ['2025-01-01', 'Male', 'Al'],
        ['', 'female', 'Bea'],
        ['', '', 'Cy'],
    ];
    assert.deepEqual(GM.parsePeople(rows), [
        { id: 0, name: 'Al', gender: 'Male' },
        { id: 1, name: 'Bea', gender: 'Female' },
        { id: 2, name: 'Cy', gender: 'Unknown' },
    ]);
});

test('parsePeople trims names, skips blank names, and works without a Gender column', () => {
    const rows = [['Person'], ['  Al '], [''], ['Bea']];
    assert.deepEqual(GM.parsePeople(rows), [
        { id: 0, name: 'Al', gender: 'Unknown' },
        { id: 1, name: 'Bea', gender: 'Unknown' },
    ]);
});

test('parsePeople reports missing columns and empty data', () => {
    assert.throws(() => GM.parsePeople([['Name'], ['Al']]), /'Person' column/);
    assert.throws(() => GM.parsePeople([]), /'Person' column/);
    assert.throws(() => GM.parsePeople([['Person'], ['Al']], { requireGender: true }), /'Gender' column/);
    assert.throws(() => GM.parsePeople([['Person'], ['']]), /No data found/);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/`
Expected: FAIL with `Cannot find module '../groupmaker-core.js'`

- [ ] **Step 3: Write the minimal implementation**

Create `groupmaker-core.js`:

```js
/**
 * ===================================================================
 * GROUPMAKER CORE
 * Spreadsheet parsing, grouping, and board editing. No DOM access, so
 * it runs in the page (as window.GroupMaker) and under `node --test`.
 * ===================================================================
 */
(function (root) {
    'use strict';

    function normalizeGender(value) {
        const v = String(value ?? '').trim().toLowerCase();
        if (v === 'male') return 'Male';
        if (v === 'female') return 'Female';
        return 'Unknown';
    }

    // rows[0] is the header row (spreadsheet row 3); people start at rows[1].
    function parsePeople(rows, { requireGender = false } = {}) {
        const header = (rows[0] || []).map(h => String(h ?? '').trim());
        const personCol = header.indexOf('Person');
        const genderCol = header.indexOf('Gender');
        if (personCol === -1) {
            throw new Error("Could not find a 'Person' column in the header (Row 3). Please check your file.");
        }
        if (requireGender && genderCol === -1) {
            throw new Error("Could not find a 'Gender' column in the header (Row 3). Turn off \"Separate groups by gender\" or check your file.");
        }
        const people = [];
        rows.slice(1).forEach(row => {
            const name = String(row[personCol] ?? '').trim();
            if (!name) return;
            const gender = genderCol === -1 ? 'Unknown' : normalizeGender(row[genderCol]);
            people.push({ id: people.length, name, gender });
        });
        if (people.length === 0) {
            throw new Error('No data found starting from Row 4. Please check your file.');
        }
        return people;
    }

    const api = { normalizeGender, parsePeople };
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.GroupMaker = api;
    }
})(globalThis);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/`
Expected: PASS, 4 tests

- [ ] **Step 5: Commit**

```bash
git add groupmaker-core.js tests/core.test.js
git commit -m "Add core module with spreadsheet parsing

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Grouping and gender allocation

**Files:**
- Modify: `groupmaker-core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Consumes: `Person` from Task 1.
- Produces:
  - `GroupMaker.shuffle(items: T[], rng?: () => number) -> T[]`, a new array; the input is unchanged.
  - `GroupMaker.groupingStrategies.randomGrouping = { displayName: 'Purely Random', group(people: Person[], numGroups: number, rng?) -> Person[][] }`
  - `GroupMaker.allocateGroups(menCount: number, womenCount: number, numGroups: number) -> { men: number, women: number }`, which throws `Error`.
  - `GroupMaker.buildBoard(people: Person[], { byGender: boolean, sizeMode: 'numGroups' | 'maxSize', size: number, rng? }) -> Board`, which throws `Error`. `Board = { groups: { title: string, members: Person[] }[], unplaced: Person[], edited: boolean }`

- [ ] **Step 1: Write the failing tests**

Append to `tests/core.test.js`:

```js
// Deterministic RNG so grouping tests are repeatable.
function seeded(seed = 42) {
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// people({ Male: 2, Unknown: 1 }) -> [{ id: 0, name: 'Male0', gender: 'Male' }, ...]
function people(counts) {
    const out = [];
    for (const [gender, n] of Object.entries(counts)) {
        for (let i = 0; i < n; i++) out.push({ id: out.length, name: `${gender}${i}`, gender });
    }
    return out;
}

const ids = list => list.map(p => p.id).sort((a, b) => a - b);
const titles = board => board.groups.map(g => g.title);

test('shuffle returns a permutation and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5];
    const out = GM.shuffle(input, seeded());
    assert.deepEqual(input, [1, 2, 3, 4, 5]);
    assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
});

test('randomGrouping spreads people evenly across groups', () => {
    const groups = GM.groupingStrategies.randomGrouping.group(people({ Male: 10 }), 3, seeded());
    assert.deepEqual(groups.map(g => g.length).sort(), [3, 3, 4]);
    assert.deepEqual(ids(groups.flat()), [...Array(10).keys()]);
});

test('allocateGroups splits groups by headcount', () => {
    assert.deepEqual(GM.allocateGroups(40, 20, 6), { men: 4, women: 2 });
    assert.deepEqual(GM.allocateGroups(1, 10, 3), { men: 1, women: 2 });
    assert.deepEqual(GM.allocateGroups(10, 1, 6), { men: 5, women: 1 });
    assert.deepEqual(GM.allocateGroups(5, 1, 3), { men: 2, women: 1 });
    assert.deepEqual(GM.allocateGroups(0, 5, 2), { men: 0, women: 2 });
    assert.deepEqual(GM.allocateGroups(5, 0, 2), { men: 2, women: 0 });
});

test('allocateGroups rejects impossible splits', () => {
    assert.throws(() => GM.allocateGroups(3, 3, 1), /at least 2 groups/);
    assert.throws(() => GM.allocateGroups(1, 1, 3), /more groups \(3\) than men and women combined \(2\)/);
});

test('buildBoard without gender puts everyone in Group N', () => {
    const everyone = people({ Male: 3, Female: 3, Unknown: 4 });
    const board = GM.buildBoard(everyone, { byGender: false, sizeMode: 'numGroups', size: 3, rng: seeded() });
    assert.deepEqual(titles(board), ['Group 1', 'Group 2', 'Group 3']);
    assert.deepEqual(ids(board.groups.flatMap(g => g.members)), [...Array(10).keys()]);
    assert.deepEqual(board.unplaced, []);
    assert.equal(board.edited, false);

    const bySize = GM.buildBoard(everyone, { byGender: false, sizeMode: 'maxSize', size: 4, rng: seeded() });
    assert.deepEqual(titles(bySize), ['Group 1', 'Group 2', 'Group 3']);

    assert.throws(
        () => GM.buildBoard(everyone, { byGender: false, sizeMode: 'numGroups', size: 11 }),
        /more groups \(11\) than people \(10\)/
    );
});

test('buildBoard with gender and Number of Groups', () => {
    const everyone = people({ Male: 6, Female: 3, Unknown: 2 });
    const board = GM.buildBoard(everyone, { byGender: true, sizeMode: 'numGroups', size: 3, rng: seeded() });
    assert.deepEqual(titles(board), ['Men 1', 'Men 2', 'Women 1']);
    assert.ok(board.groups[0].members.concat(board.groups[1].members).every(p => p.gender === 'Male'));
    assert.ok(board.groups[2].members.every(p => p.gender === 'Female'));
    assert.deepEqual(ids(board.unplaced), [9, 10]);
    assert.equal(board.edited, false);
});

test('buildBoard with gender and Max People per Group sizes each gender separately', () => {
    const everyone = people({ Male: 7, Female: 3, Unknown: 1 });
    const board = GM.buildBoard(everyone, { byGender: true, sizeMode: 'maxSize', size: 3, rng: seeded() });
    assert.deepEqual(titles(board), ['Men 1', 'Men 2', 'Men 3', 'Women 1']);
});

test('buildBoard with gender handles one gender and rejects none', () => {
    const women = GM.buildBoard(people({ Female: 5, Unknown: 1 }), { byGender: true, sizeMode: 'numGroups', size: 2 });
    assert.deepEqual(titles(women), ['Women 1', 'Women 2']);
    assert.throws(
        () => GM.buildBoard(people({ Unknown: 3 }), { byGender: true, sizeMode: 'numGroups', size: 1 }),
        /No one is marked Male or Female/
    );
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/`
Expected: FAIL. The new tests fail with `GM.shuffle is not a function` and similar errors. The Task 1 tests still pass.

- [ ] **Step 3: Write the minimal implementation**

In `groupmaker-core.js`, insert after `parsePeople` and before `const api`:

```js
    function shuffle(items, rng = Math.random) {
        const out = [...items];
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }

    /**
     * Grouping strategies: group(people, numGroups, rng) -> Person[][].
     * Add new strategies here.
     */
    const groupingStrategies = {
        randomGrouping: {
            displayName: 'Purely Random',
            group(people, numGroups, rng = Math.random) {
                const groups = Array.from({ length: numGroups }, () => []);
                shuffle(people, rng).forEach((person, index) => groups[index % numGroups].push(person));
                return groups;
            }
        }
    };

    // Split numGroups between men and women in proportion to headcount.
    // Each gender with anyone in it gets at least one group.
    function allocateGroups(menCount, womenCount, numGroups) {
        const total = menCount + womenCount;
        if (numGroups > total) {
            throw new Error(`You cannot have more groups (${numGroups}) than men and women combined (${total}).`);
        }
        if (menCount === 0) return { men: 0, women: numGroups };
        if (womenCount === 0) return { men: numGroups, women: 0 };
        if (numGroups < 2) {
            throw new Error('Separating by gender needs at least 2 groups: one for men and one for women.');
        }
        let men = Math.round(numGroups * menCount / total);
        men = Math.min(Math.max(men, 1), numGroups - 1, menCount);
        let women = numGroups - men;
        if (women > womenCount) {
            women = womenCount;
            men = numGroups - women;
        }
        return { men, women };
    }

    function buildBoard(people, { byGender = false, sizeMode = 'numGroups', size, rng = Math.random } = {}) {
        const strategy = groupingStrategies.randomGrouping;
        const titled = (groups, label) => groups.map((members, i) => ({ title: `${label} ${i + 1}`, members }));

        if (!byGender) {
            const numGroups = sizeMode === 'maxSize' ? Math.ceil(people.length / size) : size;
            if (numGroups > people.length) {
                throw new Error(`You cannot have more groups (${numGroups}) than people (${people.length}).`);
            }
            return { groups: titled(strategy.group(people, numGroups, rng), 'Group'), unplaced: [], edited: false };
        }

        const men = people.filter(p => p.gender === 'Male');
        const women = people.filter(p => p.gender === 'Female');
        const unplaced = people.filter(p => p.gender === 'Unknown');
        if (men.length + women.length === 0) {
            throw new Error('No one is marked Male or Female in the Gender column, so there is nothing to separate.');
        }
        const counts = sizeMode === 'maxSize'
            ? { men: Math.ceil(men.length / size), women: Math.ceil(women.length / size) }
            : allocateGroups(men.length, women.length, size);
        return {
            groups: [
                ...titled(strategy.group(men, counts.men, rng), 'Men'),
                ...titled(strategy.group(women, counts.women, rng), 'Women'),
            ],
            unplaced,
            edited: false,
        };
    }
```

Change the `api` line to:

```js
    const api = { normalizeGender, parsePeople, shuffle, groupingStrategies, allocateGroups, buildBoard };
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/`
Expected: PASS, 12 tests

- [ ] **Step 5: Commit**

```bash
git add groupmaker-core.js tests/core.test.js
git commit -m "Add grouping with optional gender separation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Board edits and pagination

**Files:**
- Modify: `groupmaker-core.js`
- Test: `tests/core.test.js`

**Interfaces:**
- Consumes: `Board`, `Person` from Task 2.
- Produces:
  - `GroupMaker.UNPLACED === -1`, the group index that means the Unplaced list.
  - `GroupMaker.movePerson(board, personId: number, toGroupIndex: number, beforePersonId: number | null = null) -> void`. It moves the person from wherever they are into the target list, before `beforePersonId` or at the end if that's null or not found. It sets `board.edited = true`, and does nothing if `personId` isn't on the board.
  - `GroupMaker.renameGroup(board, groupIndex: number, title: string) -> boolean`. It trims the title. A blank or unchanged title returns `false` and changes nothing. Otherwise it sets the title, sets `edited`, and returns `true`.
  - `GroupMaker.paginate(items: T[], perPage: number) -> T[][]`

- [ ] **Step 1: Write the failing tests**

Append to `tests/core.test.js`:

```js
function sampleBoard() {
    const [m0, m1, f0, f1, u0] = people({ Male: 2, Female: 2, Unknown: 1 });
    return {
        groups: [{ title: 'Men 1', members: [m0, m1] }, { title: 'Women 1', members: [f0, f1] }],
        unplaced: [u0],
        edited: false,
    };
}
const names = list => list.map(p => p.name);

test('movePerson moves from Unplaced to the end of a group', () => {
    const board = sampleBoard();
    GM.movePerson(board, 4, 1);
    assert.deepEqual(names(board.groups[1].members), ['Female0', 'Female1', 'Unknown0']);
    assert.deepEqual(board.unplaced, []);
    assert.equal(board.edited, true);
});

test('movePerson inserts before a given person', () => {
    const board = sampleBoard();
    GM.movePerson(board, 4, 0, 1);
    assert.deepEqual(names(board.groups[0].members), ['Male0', 'Unknown0', 'Male1']);
});

test('movePerson moves into Unplaced and reorders within a group', () => {
    const board = sampleBoard();
    GM.movePerson(board, 0, GM.UNPLACED);
    assert.deepEqual(names(board.unplaced), ['Unknown0', 'Male0']);
    assert.deepEqual(names(board.groups[0].members), ['Male1']);

    const other = sampleBoard();
    GM.movePerson(other, 1, 0, 0);
    assert.deepEqual(names(other.groups[0].members), ['Male1', 'Male0']);
});

test('movePerson ignores unknown people', () => {
    const board = sampleBoard();
    GM.movePerson(board, 99, 0);
    assert.deepEqual(board, sampleBoard());
});

test('renameGroup trims, ignores blank or unchanged titles', () => {
    const board = sampleBoard();
    assert.equal(GM.renameGroup(board, 0, '   '), false);
    assert.equal(GM.renameGroup(board, 0, 'Men 1'), false);
    assert.equal(board.edited, false);
    assert.equal(GM.renameGroup(board, 0, '  Leaders '), true);
    assert.equal(board.groups[0].title, 'Leaders');
    assert.equal(board.edited, true);
});

test('paginate splits into pages', () => {
    assert.deepEqual(GM.paginate([1, 2, 3, 4, 5, 6, 7], 3), [[1, 2, 3], [4, 5, 6], [7]]);
    assert.deepEqual(GM.paginate([], 3), []);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/`
Expected: FAIL. The new tests fail with `GM.movePerson is not a function` and similar errors.

- [ ] **Step 3: Write the minimal implementation**

In `groupmaker-core.js`, add at the top of the IIFE, just after `'use strict';`:

```js
    // Group index that refers to the Unplaced list.
    const UNPLACED = -1;
```

Insert after `buildBoard`:

```js
    function movePerson(board, personId, toGroupIndex, beforePersonId = null) {
        const lists = [board.unplaced, ...board.groups.map(g => g.members)];
        const from = lists.find(list => list.some(p => p.id === personId));
        if (!from) return;
        const [person] = from.splice(from.findIndex(p => p.id === personId), 1);
        const to = toGroupIndex === UNPLACED ? board.unplaced : board.groups[toGroupIndex].members;
        const at = beforePersonId === null ? -1 : to.findIndex(p => p.id === beforePersonId);
        to.splice(at === -1 ? to.length : at, 0, person);
        board.edited = true;
    }

    function renameGroup(board, groupIndex, title) {
        const trimmed = String(title).trim();
        const group = board.groups[groupIndex];
        if (!trimmed || trimmed === group.title) return false;
        group.title = trimmed;
        board.edited = true;
        return true;
    }

    function paginate(items, perPage) {
        const pages = [];
        for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
        return pages;
    }
```

Change the `api` line to:

```js
    const api = {
        UNPLACED, normalizeGender, parsePeople, shuffle, groupingStrategies,
        allocateGroups, buildBoard, movePerson, renameGroup, paginate,
    };
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/`
Expected: PASS, 18 tests

- [ ] **Step 5: Commit**

```bash
git add groupmaker-core.js tests/core.test.js
git commit -m "Add board edits and pagination to core

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Wire index.html to the core (gender toggle, slides from board state)

**Files:**
- Modify: `index.html` (the `<style>` block, the `<main>` markup, and the whole inline `<script>` after `</main>`)
- Create: `tests/ui.html`, `tests/run-ui.sh`

**Interfaces:**
- Consumes: `GroupMaker.parsePeople`, `GroupMaker.buildBoard`, `GroupMaker.paginate` (Tasks 1–3).
- Produces (page globals Task 5 relies on): `let board`, `let lastPeople`, `let lastOptions`, `function render()`, `function renderSlides()`. Element ids: `byGender`, `results`, `slides`.

- [ ] **Step 1: Write the UI test harness and failing tests**

Create `tests/run-ui.sh`:

```bash
#!/usr/bin/env bash
# Runs tests/ui.html in headless Chromium and prints PASS/FAIL lines.
# Needs network access for the SheetJS CDN. Set CHROMIUM to override the binary.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8765}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 0.5
OUT=$("${CHROMIUM:-chromium}" --headless --disable-gpu --no-sandbox \
    --virtual-time-budget=30000 --dump-dom "http://127.0.0.1:$PORT/tests/ui.html" 2>/dev/null)
echo "$OUT" | sed -n '/<pre id="log">/,/<\/pre>/p' | sed 's/<[^>]*>//g'
echo "$OUT" | grep -q '<div id="done">ALL PASSED</div>'
```

Create `tests/ui.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>GroupMaker UI tests</title>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
</head>
<body>
    <pre id="log"></pre>
    <iframe id="app" width="1200" height="900"></iframe>
    <script>
        const log = document.getElementById('log');
        let failures = 0;

        function check(name, ok) {
            log.textContent += `${ok ? 'PASS' : 'FAIL'} ${name}\n`;
            if (!ok) failures++;
        }

        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

        // Fresh copy of the app for each test; alert/confirm are captured.
        async function loadApp() {
            const frame = document.getElementById('app');
            await new Promise(resolve => { frame.onload = resolve; frame.src = '../index.html?' + Math.random(); });
            const win = frame.contentWindow;
            win.alerts = [];
            win.confirmAnswer = true;
            win.alert = msg => win.alerts.push(msg);
            win.confirm = () => win.confirmAnswer;
            return win;
        }

        // rows: [[name, gender], ...]. Builds an xlsx with rows 1-2 as junk and the header on row 3.
        function makeWorkbookFile(win, rows, header = ['Person', 'Gender', 'First Visit']) {
            const aoa = [['Attendance export'], [], header, ...rows];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
            const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
            return new win.File([bytes], 'people.xlsx');
        }

        function setFile(win, file) {
            const dt = new win.DataTransfer();
            dt.items.add(file);
            win.document.getElementById('excelFile').files = dt.files;
        }

        async function generate(win, { byGender, sizeMode = 'numGroups', size }) {
            const doc = win.document;
            doc.getElementById('byGender').checked = byGender;
            doc.getElementById(sizeMode === 'numGroups' ? 'modeNumGroups' : 'modeMaxSize').click();
            doc.getElementById(sizeMode === 'numGroups' ? 'groupCount' : 'maxGroupSize').value = size;
            doc.getElementById('processBtn').click();
            await wait(300);
        }

        function rowsFor(counts) {
            const rows = [];
            for (const [gender, n] of Object.entries(counts)) {
                for (let i = 0; i < n; i++) rows.push([`${gender} Person ${i}`, gender]);
            }
            return rows;
        }

        const titles = win => win.eval('board').groups.map(g => g.title);
        const slideHrefs = win => [...win.document.querySelectorAll('#slides a')].map(a => a.href);

        const tests = [
            async function toggleOffKeepsEveryoneInGroups() {
                const win = await loadApp();
                setFile(win, makeWorkbookFile(win, rowsFor({ Male: 4, Female: 4, Unknown: 2 })));
                await generate(win, { byGender: false, size: 3 });
                check('toggle off: Group 1..3', titles(win).join() === 'Group 1,Group 2,Group 3');
                check('toggle off: nobody unplaced', win.eval('board').unplaced.length === 0);
                check('toggle off: one slide', win.document.querySelectorAll('#slides canvas').length === 1);
                check('toggle off: no Download All', !win.document.querySelector('#slides button'));
            },
            async function manyGroupsMakeSeveralSlides() {
                const win = await loadApp();
                setFile(win, makeWorkbookFile(win, rowsFor({ Male: 10 })));
                await generate(win, { byGender: false, size: 7 });
                check('7 groups: three slides', win.document.querySelectorAll('#slides canvas').length === 3);
                check('7 groups: Download All shown', !!win.document.querySelector('#slides button'));
            },
            async function toggleOnSplitsByGender() {
                const win = await loadApp();
                setFile(win, makeWorkbookFile(win, rowsFor({ Male: 6, Female: 3, Unknown: 2 })));
                await generate(win, { byGender: true, size: 3 });
                check('toggle on: Men 1, Men 2, Women 1', titles(win).join() === 'Men 1,Men 2,Women 1');
                check('toggle on: 2 unplaced', win.eval('board').unplaced.length === 2);
            },
            async function toggleOnWithMaxSize() {
                const win = await loadApp();
                setFile(win, makeWorkbookFile(win, rowsFor({ Male: 6, Female: 3 })));
                await generate(win, { byGender: true, sizeMode: 'maxSize', size: 3 });
                check('max size 3: Men 1, Men 2, Women 1', titles(win).join() === 'Men 1,Men 2,Women 1');
            },
            async function toggleOnNeedsGenderColumn() {
                const win = await loadApp();
                setFile(win, makeWorkbookFile(win, [['Al'], ['Bea']], ['Person']));
                await generate(win, { byGender: true, size: 1 });
                check('missing Gender column alerts', win.alerts.some(a => a.includes("'Gender' column")));
            },
            // --- end of tests ---
        ];

        (async () => {
            for (const t of tests) {
                try {
                    await t();
                } catch (error) {
                    check(`${t.name} threw ${error}`, false);
                }
            }
            const done = document.createElement('div');
            done.id = 'done';
            done.textContent = failures === 0 ? 'ALL PASSED' : `${failures} FAILED`;
            document.body.appendChild(done);
        })();
    </script>
</body>
</html>
```

- [ ] **Step 2: Run the UI tests to verify they fail**

Run: `bash tests/run-ui.sh; echo "exit $?"`
Expected: FAIL lines, for example `toggleOffKeepsEveryoneInGroups threw ...` because `#byGender` doesn't exist yet, and `exit 1`.

- [ ] **Step 3: Update the markup and styles**

In `index.html`, replace the description paragraph:

```html
        <p>Upload an Excel file to randomly sort names from Column A (starting at Row 4) into groups.</p>
```

with:

```html
        <p>Upload an Excel file with a header row in Row 3 and one person per row from Row 4. Names come from the <strong>Person</strong> column. The optional <strong>Gender</strong> column (Male, Female, Unknown) is used to separate groups by gender.</p>
```

Insert this control group directly after the closing `</div>` of `id="maxSizeControl"`, still inside `.controls`:

```html
            <div class="control-group">
                <label class="checkbox-label">
                    <input type="checkbox" id="byGender">
                    Separate groups by gender
                </label>
            </div>
```

Replace:

```html
        <!-- Canvases and download links will be dynamically added here -->
        <div id="results"></div>
```

with:

```html
        <div id="results">
            <!-- Canvases and download links will be dynamically added here -->
            <div id="slides"></div>
        </div>
```

Add to the end of the `<style>` block, just before `</style>`:

```css
        .checkbox-label {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            cursor: pointer;
        }
        .checkbox-label input {
            width: 1.1rem;
            height: 1.1rem;
            margin: 0;
        }
```

- [ ] **Step 4: Replace the inline script**

Replace the entire `<script> ... </script>` block that follows `</main>` (this includes the old `groupingStrategies`, which now lives in the core) with:

```html
    <script src="groupmaker-core.js"></script>
    <script>
        /**
         * ===================================================================
         * MAIN APPLICATION LOGIC
         * Parsing, grouping, and board edits live in groupmaker-core.js.
         * This script wires them to the page and draws the slides.
         * ===================================================================
         */

        const GROUPS_PER_CANVAS = 3;

        // Current board, plus what produced it (reused by Reshuffle).
        let board = null;
        let lastPeople = null;
        let lastOptions = null;

        // --- Mode toggle: show/hide the correct input ---
        document.querySelectorAll('input[name="sizeMode"]').forEach(radio => {
            radio.addEventListener('change', () => {
                const isNumGroups = document.getElementById('modeNumGroups').checked;
                document.getElementById('numGroupsControl').style.display = isNumGroups ? '' : 'none';
                document.getElementById('maxSizeControl').style.display = isNumGroups ? 'none' : '';
            });
        });

        document.getElementById('processBtn').addEventListener('click', handleFile);

        function readOptions() {
            const isNumGroups = document.getElementById('modeNumGroups').checked;
            const input = document.getElementById(isNumGroups ? 'groupCount' : 'maxGroupSize');
            const size = parseInt(input.value);
            if (isNaN(size) || size < 1) {
                alert(isNumGroups ? "Please enter a valid number of groups." : "Please enter a valid max group size.");
                return null;
            }
            return {
                sizeMode: isNumGroups ? 'numGroups' : 'maxSize',
                size,
                byGender: document.getElementById('byGender').checked,
            };
        }

        async function handleFile() {
            const file = document.getElementById('excelFile').files[0];
            if (!file) {
                alert("Please upload an Excel file.");
                return;
            }
            const options = readOptions();
            if (!options) return;

            let rows;
            try {
                const workbook = XLSX.read(await file.arrayBuffer());
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                // Skip rows 1-2; row 3 is the header row.
                rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, range: 2, defval: '' });
            } catch (error) {
                console.error("Error processing file:", error);
                alert("An error occurred while processing the file. Please ensure it is a valid Excel file.");
                return;
            }

            try {
                const people = GroupMaker.parsePeople(rows, { requireGender: options.byGender });
                board = GroupMaker.buildBoard(people, options);
                lastPeople = people;
                lastOptions = options;
            } catch (error) {
                alert(error.message);
                return;
            }
            render();
        }

        function render() {
            renderSlides();
        }

        /**
         * ===================================================================
         * SLIDES
         * ===================================================================
         */

        function renderSlides() {
            const slides = document.getElementById('slides');
            slides.innerHTML = '';
            const pages = GroupMaker.paginate(board.groups, GROUPS_PER_CANVAS);
            pages.forEach((pageGroups, pageIndex) => createCanvasForGroups(pageGroups, pageIndex));
            if (pages.length > 1) {
                createDownloadAllButton();
            }
        }

        function createDownloadAllButton() {
            const slides = document.getElementById('slides');
            const downloadAllBtn = document.createElement('button');

            downloadAllBtn.textContent = 'Download All Images';
            downloadAllBtn.style.backgroundColor = '#17a2b8';
            downloadAllBtn.style.color = 'white';
            downloadAllBtn.style.border = 'none';
            downloadAllBtn.style.padding = '14px 20px';
            downloadAllBtn.style.fontSize = '1rem';
            downloadAllBtn.style.fontWeight = '600';
            downloadAllBtn.style.borderRadius = '6px';
            downloadAllBtn.style.cursor = 'pointer';
            downloadAllBtn.style.transition = 'background-color 0.2s ease-in-out';
            downloadAllBtn.style.width = '100%';
            downloadAllBtn.style.marginBottom = '2rem';
            downloadAllBtn.onmouseover = () => { downloadAllBtn.style.backgroundColor = '#138496'; };
            downloadAllBtn.onmouseout = () => { downloadAllBtn.style.backgroundColor = '#17a2b8'; };

            downloadAllBtn.addEventListener('click', () => {
                const downloadLinks = slides.querySelectorAll('a');
                let delay = 0;
                downloadLinks.forEach(link => {
                    setTimeout(() => { link.click(); }, delay);
                    delay += 500;
                });
            });

            slides.prepend(downloadAllBtn);
        }

        function createCanvasForGroups(groups, canvasIndex) {
            const slides = document.getElementById('slides');

            const container = document.createElement('div');
            container.style.marginBottom = '2rem';

            const canvas = document.createElement('canvas');
            const downloadLink = document.createElement('a');

            drawGroupsOnCanvasHorizontal(groups, canvas);

            downloadLink.href = canvas.toDataURL('image/png');
            downloadLink.download = `random-groups-part-${canvasIndex + 1}.png`;
            downloadLink.textContent = `Download Image ${canvasIndex + 1}`;
            downloadLink.style.display = 'inline-block';
            downloadLink.style.marginTop = '1rem';
            downloadLink.style.padding = '12px 20px';
            downloadLink.style.backgroundColor = '#28a745';
            downloadLink.style.color = 'white';
            downloadLink.style.textDecoration = 'none';
            downloadLink.style.borderRadius = '6px';
            downloadLink.style.fontWeight = '600';
            downloadLink.style.transition = 'background-color 0.2s ease-in-out';
            downloadLink.onmouseover = () => { downloadLink.style.backgroundColor = '#218838'; };
            downloadLink.onmouseout = () => { downloadLink.style.backgroundColor = '#28a745'; };

            container.appendChild(canvas);
            container.appendChild(downloadLink);
            slides.appendChild(container);
        }

        function drawGroupsOnCanvasHorizontal(groups, canvas) {
            const ctx = canvas.getContext('2d');

            canvas.width = 1920;
            canvas.height = 1080;

            const PADDING_Y = 250;
            const COLUMN_WIDTH = 500;
            const COLUMN_SPACING = 100;
            const FONT_SIZE_HEADER = 70;
            const BASE_FONT_SIZE_NAME = 50;
            const LINE_HEIGHT_HEADER = 90;
            const NAME_INDENT = 30;
            const MIN_FONT_SCALE = 0.4;

            ctx.fillStyle = 'black';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const numColumns = groups.length;
            const totalContentWidth = (COLUMN_WIDTH * numColumns) + (COLUMN_SPACING * (numColumns > 1 ? numColumns - 1 : 0));
            let currentX = (canvas.width - totalContentWidth) / 2;

            groups.forEach(group => {
                let currentY = PADDING_Y;

                ctx.fillStyle = 'white';
                ctx.font = `bold ${FONT_SIZE_HEADER}px Arial`;
                ctx.fillText(group.title, currentX, currentY);
                currentY += LINE_HEIGHT_HEADER;

                const maxNameWidthAllowed = COLUMN_WIDTH - NAME_INDENT;
                group.members.forEach(person => {
                    const name = person.name;
                    let currentFontSize = BASE_FONT_SIZE_NAME;
                    ctx.font = `${currentFontSize}px Arial`;

                    const nameWidth = ctx.measureText(name).width;
                    if (nameWidth > maxNameWidthAllowed) {
                        const scale = maxNameWidthAllowed / nameWidth;
                        currentFontSize = Math.max(BASE_FONT_SIZE_NAME * scale, BASE_FONT_SIZE_NAME * MIN_FONT_SCALE);
                        ctx.font = `${currentFontSize}px Arial`;
                    }

                    const currentLineHeight = currentFontSize * 1.4;
                    ctx.fillText(name, currentX + NAME_INDENT, currentY);
                    currentY += currentLineHeight;
                });

                currentX += COLUMN_WIDTH + COLUMN_SPACING;
            });
        }
    </script>
```

- [ ] **Step 5: Run all tests to verify they pass**

Run: `node --test tests/ && bash tests/run-ui.sh; echo "exit $?"`
Expected: 18 unit tests pass; UI log shows only `PASS` lines (10 checks); `exit 0`.

- [ ] **Step 6: Commit**

```bash
git add index.html tests/ui.html tests/run-ui.sh
git commit -m "Use core module in page; add gender toggle

Slides are now drawn from board state in board order, using group
titles. Adds headless Chromium UI tests.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Editable board (drag-and-drop, rename, Reshuffle, Unplaced note)

**Files:**
- Modify: `index.html` (style block, `#results` markup, inline script)
- Test: `tests/ui.html`

**Interfaces:**
- Consumes: `GroupMaker.UNPLACED`, `movePerson`, `renameGroup`, `buildBoard` (core); page globals `board`, `lastPeople`, `lastOptions`, `render`, `renderSlides`, `handleFile` (Task 4).
- Produces: element ids `boardToolbar`, `reshuffleBtn`, `unplacedNote`, `board`. Board cards are `.group-card[data-group-index]` (`-1` for Unplaced), each with an `h3.group-title` and `li.member[data-person-id]` items.

- [ ] **Step 1: Write the failing UI tests**

In `tests/ui.html`, add these helpers directly above `const tests = [`:

```js
        // Simulate an HTML5 drag of a board member onto a card (or onto another member).
        function dragOnto(win, personItem, target) {
            const dt = new win.DataTransfer();
            personItem.dispatchEvent(new win.DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
            target.dispatchEvent(new win.DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
            personItem.dispatchEvent(new win.DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
        }

        const card = (win, groupIndex) => win.document.querySelector(`.group-card[data-group-index="${groupIndex}"]`);

        async function genderBoard(win) {
            setFile(win, makeWorkbookFile(win, rowsFor({ Male: 6, Female: 3, Unknown: 2 })));
            await generate(win, { byGender: true, size: 3 });
        }
```

Then replace the line `            // --- end of tests ---` with:

```js
            async function boardShowsCardsAndUnplacedNote() {
                const win = await loadApp();
                await genderBoard(win);
                const doc = win.document;
                check('board: 3 group cards + Unplaced', doc.querySelectorAll('#board .group-card').length === 4);
                check('board: Unplaced card has 2 people', card(win, -1).querySelectorAll('.member').length === 2);
                check('board: note says 2 people not placed', doc.getElementById('unplacedNote').textContent === '2 people not placed');
                check('board: gender tags shown', card(win, 0).querySelector('.gender-tag').textContent === 'M');
            },
            async function dragFromUnplacedIntoGroup() {
                const win = await loadApp();
                await genderBoard(win);
                const before = slideHrefs(win)[0];
                dragOnto(win, card(win, -1).querySelector('.member'), card(win, 2));
                const b = win.eval('board');
                check('drag: Women 1 now has 4', b.groups[2].members.length === 4);
                check('drag: 1 left unplaced', b.unplaced.length === 1);
                check('drag: note says 1 person not placed', win.document.getElementById('unplacedNote').textContent === '1 person not placed');
                check('drag: slide redrawn', slideHrefs(win)[0] !== before);
            },
            async function dragOntoMemberInsertsBefore() {
                const win = await loadApp();
                await genderBoard(win);
                const target = card(win, 0).querySelector('.member');
                const targetId = Number(target.dataset.personId);
                const moving = card(win, -1).querySelector('.member');
                const movingId = Number(moving.dataset.personId);
                dragOnto(win, moving, target);
                const members = win.eval('board').groups[0].members.map(p => p.id);
                check('drag onto member: inserted before it', members[0] === movingId && members[1] === targetId);
            },
            async function lastUnplacedHidesCard() {
                const win = await loadApp();
                await genderBoard(win);
                dragOnto(win, card(win, -1).querySelector('.member'), card(win, 2));
                dragOnto(win, card(win, -1).querySelector('.member'), card(win, 2));
                check('empty Unplaced: card hidden', !card(win, -1));
                check('empty Unplaced: note cleared', win.document.getElementById('unplacedNote').textContent === '');
            },
            async function renameGroupUpdatesSlides() {
                const win = await loadApp();
                await genderBoard(win);
                const before = slideHrefs(win)[0];
                const heading = card(win, 0).querySelector('.group-title');
                heading.textContent = 'Leaders';
                heading.dispatchEvent(new win.FocusEvent('blur'));
                check('rename: title stored', win.eval('board').groups[0].title === 'Leaders');
                check('rename: slide redrawn', slideHrefs(win)[0] !== before);

                heading.textContent = '   ';
                heading.dispatchEvent(new win.FocusEvent('blur'));
                check('rename blank: keeps old title', win.eval('board').groups[0].title === 'Leaders' && heading.textContent === 'Leaders');
            },
            async function reshuffleConfirmsWhenEdited() {
                const win = await loadApp();
                await genderBoard(win);
                const reshuffle = win.document.getElementById('reshuffleBtn');

                const unedited = win.eval('board');
                reshuffle.click();
                check('reshuffle unedited: no confirm needed, new board', win.eval('board') !== unedited);

                dragOnto(win, card(win, -1).querySelector('.member'), card(win, 2));
                const edited = win.eval('board');
                win.confirmAnswer = false;
                reshuffle.click();
                check('reshuffle cancelled: board kept', win.eval('board') === edited);

                win.confirmAnswer = true;
                reshuffle.click();
                const fresh = win.eval('board');
                check('reshuffle confirmed: fresh board', fresh !== edited && fresh.edited === false && fresh.unplaced.length === 2);
            },
            async function generateConfirmsWhenEdited() {
                const win = await loadApp();
                await genderBoard(win);
                dragOnto(win, card(win, -1).querySelector('.member'), card(win, 2));
                const edited = win.eval('board');
                win.confirmAnswer = false;
                win.document.getElementById('processBtn').click();
                await wait(300);
                check('generate cancelled: board kept', win.eval('board') === edited);
            },
            // --- end of tests ---
```

- [ ] **Step 2: Run the UI tests to verify the new ones fail**

Run: `bash tests/run-ui.sh; echo "exit $?"`
Expected: the Task 4 checks still `PASS`. The new tests show `FAIL` or `threw` lines (no `.group-card` elements, no `#reshuffleBtn`), and the run ends with `exit 1`.

- [ ] **Step 3: Add the board markup and styles**

In `index.html`, replace:

```html
        <div id="results">
            <!-- Canvases and download links will be dynamically added here -->
            <div id="slides"></div>
        </div>
```

with:

```html
        <div id="results">
            <div class="board-toolbar" id="boardToolbar" hidden>
                <button id="reshuffleBtn" type="button">Reshuffle</button>
                <span id="unplacedNote"></span>
            </div>
            <!-- Editable group cards; drag names between them -->
            <div class="board" id="board"></div>
            <!-- Canvases and download links will be dynamically added here -->
            <div id="slides"></div>
        </div>
```

Add to the end of the `<style>` block, just before `</style>`:

```css
        .board-toolbar {
            display: flex;
            align-items: center;
            gap: 1rem;
            margin-bottom: 1rem;
        }
        .board-toolbar[hidden] {
            display: none;
        }
        .board-toolbar button {
            width: auto;
        }
        #unplacedNote {
            color: #ffc107; /* Amber so unplaced people aren't forgotten */
            font-weight: 600;
        }
        .board {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
            gap: 1rem;
            margin-bottom: 2.5rem;
            text-align: left;
        }
        .group-card {
            background-color: #1a2533;
            border: 1px solid #4a5a6a;
            border-radius: 8px;
            padding: 0.75rem;
        }
        .group-card.unplaced {
            border: 1px dashed #ffc107;
        }
        .group-card.drag-over {
            border-color: #007bff;
            background-color: #223246;
        }
        .group-title {
            margin: 0 0 0.5rem;
            padding: 2px 4px;
            font-size: 1rem;
            color: #ffffff;
            border-radius: 4px;
            outline: none;
        }
        .group-title[contenteditable="true"]:hover,
        .group-title:focus {
            background-color: #2a3a4a;
        }
        .member-list {
            list-style: none;
            margin: 0;
            padding: 0;
            min-height: 1.5rem;
        }
        .member {
            display: flex;
            justify-content: space-between;
            gap: 0.5rem;
            padding: 4px 6px;
            margin-bottom: 4px;
            background-color: #2a3a4a;
            border-radius: 4px;
            cursor: grab;
        }
        .member.dragging {
            opacity: 0.4;
        }
        .gender-tag {
            font-size: 0.75rem;
            font-weight: 700;
            color: #b0c4de;
        }
```

- [ ] **Step 4: Add the board view to the script**

In the inline script, add a confirm guard at the very start of `handleFile`, before the file check:

```js
        async function handleFile() {
            if (board && board.edited && !confirm('Generate new groups and discard your manual changes?')) return;
```

(Keep the rest of `handleFile` the same.)

Replace:

```js
        function render() {
            renderSlides();
        }
```

with:

```js
        document.getElementById('reshuffleBtn').addEventListener('click', () => {
            if (board.edited && !confirm('Reshuffle and discard your manual changes?')) return;
            board = GroupMaker.buildBoard(lastPeople, lastOptions);
            render();
        });

        function render() {
            renderBoard();
            renderSlides();
        }

        /**
         * ===================================================================
         * BOARD (editable group cards)
         * ===================================================================
         */

        const GENDER_TAGS = { Male: 'M', Female: 'F', Unknown: '?' };

        function renderBoard() {
            const boardEl = document.getElementById('board');
            boardEl.innerHTML = '';
            board.groups.forEach((group, index) => {
                boardEl.appendChild(createGroupCard(group.title, group.members, index));
            });
            if (board.unplaced.length > 0) {
                boardEl.appendChild(createGroupCard('Unplaced', board.unplaced, GroupMaker.UNPLACED));
            }

            document.getElementById('boardToolbar').hidden = false;
            const count = board.unplaced.length;
            document.getElementById('unplacedNote').textContent =
                count === 0 ? '' : `${count} ${count === 1 ? 'person' : 'people'} not placed`;
        }

        function createGroupCard(title, members, groupIndex) {
            const card = document.createElement('section');
            card.className = 'group-card' + (groupIndex === GroupMaker.UNPLACED ? ' unplaced' : '');
            card.dataset.groupIndex = groupIndex;

            const heading = document.createElement('h3');
            heading.className = 'group-title';
            heading.textContent = title;
            if (groupIndex !== GroupMaker.UNPLACED) {
                heading.contentEditable = 'true';
                heading.spellcheck = false;
                heading.addEventListener('keydown', e => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        heading.blur();
                    }
                });
                // Only the slides need redrawing; the heading already shows the new title.
                heading.addEventListener('blur', () => {
                    if (GroupMaker.renameGroup(board, groupIndex, heading.textContent)) {
                        renderSlides();
                    }
                    heading.textContent = board.groups[groupIndex].title;
                });
            }
            card.appendChild(heading);

            const list = document.createElement('ul');
            list.className = 'member-list';
            members.forEach(person => list.appendChild(createMemberItem(person)));
            card.appendChild(list);

            card.addEventListener('dragover', e => {
                e.preventDefault();
                card.classList.add('drag-over');
            });
            card.addEventListener('dragleave', e => {
                if (!card.contains(e.relatedTarget)) card.classList.remove('drag-over');
            });
            card.addEventListener('drop', e => {
                e.preventDefault();
                const raw = e.dataTransfer.getData('text/plain');
                if (raw === '') return;
                const before = e.target.closest('.member');
                GroupMaker.movePerson(board, Number(raw), groupIndex, before ? Number(before.dataset.personId) : null);
                render();
            });
            return card;
        }

        function createMemberItem(person) {
            const item = document.createElement('li');
            item.className = 'member';
            item.draggable = true;
            item.dataset.personId = person.id;

            const name = document.createElement('span');
            name.textContent = person.name;
            const tag = document.createElement('span');
            tag.className = 'gender-tag';
            tag.textContent = GENDER_TAGS[person.gender];
            tag.title = person.gender;
            item.append(name, tag);

            item.addEventListener('dragstart', e => {
                e.dataTransfer.setData('text/plain', String(person.id));
                e.dataTransfer.effectAllowed = 'move';
                item.classList.add('dragging');
            });
            item.addEventListener('dragend', () => item.classList.remove('dragging'));
            return item;
        }
```

- [ ] **Step 5: Run all tests to verify they pass**

Run: `node --test tests/ && bash tests/run-ui.sh; echo "exit $?"`
Expected: 18 unit tests pass; UI log shows only `PASS` lines (28 checks); `exit 0`.

- [ ] **Step 6: Manual drag check in a real window**

Synthetic drag events don't prove that a real mouse drag works. Serve the repo with `python3 -m http.server 8765 --bind 127.0.0.1`, open `http://127.0.0.1:8765/` in a browser, upload a spreadsheet with a `Gender` column, turn the toggle on, and drag a name between cards. Confirm that the drop highlight appears, the name moves, and the slide below updates. Stop the server afterwards.

- [ ] **Step 7: Commit**

```bash
git add index.html tests/ui.html
git commit -m "Add editable group board with drag-and-drop

Cards for each group plus Unplaced, editable titles, Reshuffle, and a
not-placed note. Slides redraw after every change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write the README**

Create `README.md`:

````markdown
# GroupMaker

Randomly sorts people from an Excel sheet into groups and draws the groups as
1920×1080 slide images (three groups per image) for download.

Live site: https://sejomacode.github.io/GroupMaker/

## Spreadsheet format

- Only the first sheet is read.
- Rows 1–2 are ignored (use them for a title or anything else).
- Row 3 is the header row. Columns are found by header name, in any order.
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
   - Men and women are grouped separately (`Men 1`, `Women 1`, …).
   - With Number of Groups, the groups are split between men and women by headcount.
   - With Max People per Group, each gender is sized separately.
   - People marked `Unknown` go to **Unplaced** for you to place by hand.
4. Click **Generate Groups**.
5. Edit the board: drag names between groups (or to/from Unplaced), and click a
   group title to rename it. The slides update as you go. Unplaced people are
   not on the slides.
6. **Reshuffle** starts over with the same people and settings.
7. Download the images.

## Development

No build step. `index.html` holds the page; `groupmaker-core.js` holds the
DOM-free logic (parsing, grouping, board edits).

- Unit tests: `node --test tests/`
- UI tests (headless Chromium, needs network for the SheetJS CDN):
  `bash tests/run-ui.sh` (set `CHROMIUM=/path/to/chromium` if it isn't on your PATH)
````

- [ ] **Step 2: Verify everything still passes**

Run: `node --test tests/ && bash tests/run-ui.sh; echo "exit $?"`
Expected: all PASS, `exit 0`.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "Add README with spreadsheet format and usage

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

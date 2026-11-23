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

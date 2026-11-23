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
    assert.ok(board.groups.every(g => !('label' in g)));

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
    assert.deepEqual(titles(board), ['Group 1', 'Group 2', 'Group 3']);
    assert.deepEqual(board.groups.map(g => g.label), ['Men', 'Men', 'Women']);
    assert.ok(board.groups[0].members.concat(board.groups[1].members).every(p => p.gender === 'Male'));
    assert.ok(board.groups[2].members.every(p => p.gender === 'Female'));
    assert.deepEqual(ids(board.unplaced), [9, 10]);
    assert.equal(board.edited, false);
});

test('buildBoard with gender and Max People per Group sizes each gender separately', () => {
    const everyone = people({ Male: 7, Female: 3, Unknown: 1 });
    const board = GM.buildBoard(everyone, { byGender: true, sizeMode: 'maxSize', size: 3, rng: seeded() });
    assert.deepEqual(titles(board), ['Group 1', 'Group 2', 'Group 3', 'Group 4']);
    assert.deepEqual(board.groups.map(g => g.label), ['Men', 'Men', 'Men', 'Women']);
});

test('buildBoard with gender handles one gender and rejects none', () => {
    const women = GM.buildBoard(people({ Female: 5, Unknown: 1 }), { byGender: true, sizeMode: 'numGroups', size: 2 });
    assert.deepEqual(titles(women), ['Group 1', 'Group 2']);
    assert.deepEqual(women.groups.map(g => g.label), ['Women', 'Women']);
    assert.throws(
        () => GM.buildBoard(people({ Unknown: 3 }), { byGender: true, sizeMode: 'numGroups', size: 1 }),
        /No one is marked Male or Female/
    );
});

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
    assert.equal(GM.movePerson(board, 4, 1), true);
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
    assert.equal(GM.movePerson(board, 99, 0), false);
    assert.deepEqual(board, sampleBoard());
});

test('movePerson onto itself changes nothing', () => {
    const board = sampleBoard();
    assert.equal(GM.movePerson(board, 1, 0, 1), false);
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

test('summarizeBoard describes placed people and group sizes', () => {
    const board = sampleBoard();
    assert.equal(GM.summarizeBoard(board), '2 groups · 4 people · size 2');
    GM.movePerson(board, 4, 0);
    assert.equal(GM.summarizeBoard(board), '2 groups · 5 people · sizes 2–3');
    const single = { groups: [{ title: 'Group 1', members: people({ Male: 1 }) }], unplaced: [], edited: false };
    assert.equal(GM.summarizeBoard(single), '1 group · 1 person · size 1');
});

test('defaultGroupGenders follows the headcount split, men first', () => {
    assert.deepEqual(GM.defaultGroupGenders(40, 20, 6), ['Men', 'Men', 'Men', 'Men', 'Women', 'Women']);
    assert.deepEqual(GM.defaultGroupGenders(0, 5, 2), ['Women', 'Women']);
    // Headcount unknown (no file yet) or impossible split: even split, men first.
    assert.deepEqual(GM.defaultGroupGenders(null, null, 5), ['Men', 'Men', 'Men', 'Women', 'Women']);
    assert.deepEqual(GM.defaultGroupGenders(3, 3, 1), ['Men']);
});

test('buildBoard uses groupGenders to pick each numbered group\'s gender', () => {
    const everyone = people({ Male: 4, Female: 4, Unknown: 1 });
    const board = GM.buildBoard(everyone, {
        byGender: true, sizeMode: 'numGroups', size: 3, groupGenders: ['Women', 'Men', 'Women'], rng: seeded(),
    });
    assert.deepEqual(titles(board), ['Group 1', 'Group 2', 'Group 3']);
    assert.deepEqual(board.groups.map(g => g.label), ['Women', 'Men', 'Women']);
    assert.ok(board.groups[1].members.length === 4 && board.groups[1].members.every(p => p.gender === 'Male'));
    assert.ok([0, 2].every(i => board.groups[i].members.every(p => p.gender === 'Female')));
    assert.deepEqual(ids(board.groups[0].members.concat(board.groups[2].members)), [4, 5, 6, 7]);
    assert.deepEqual(ids(board.unplaced), [8]);
});

test('buildBoard rejects groupGenders that do not fit the file', () => {
    const everyone = people({ Male: 3, Female: 3 });
    const build = groupGenders => GM.buildBoard(everyone, { byGender: true, sizeMode: 'numGroups', size: 3, groupGenders });
    assert.throws(() => build(['Men', 'Men', 'Men']), /women in this file but no group is set to Women/);
    assert.throws(() => build(['Women', 'Women', 'Women']), /men in this file but no group is set to Men/);
    assert.throws(() => GM.buildBoard(people({ Male: 1, Female: 3 }), {
        byGender: true, sizeMode: 'numGroups', size: 3, groupGenders: ['Men', 'Men', 'Women'],
    }), /2 groups are set to Men but there is only 1 man/);
});

test('buildBoard ignores groupGenders in Max People per Group mode', () => {
    const board = GM.buildBoard(people({ Male: 6, Female: 3 }), {
        byGender: true, sizeMode: 'maxSize', size: 3, groupGenders: ['Women'],
    });
    assert.deepEqual(board.groups.map(g => g.label), ['Men', 'Men', 'Women']);
});

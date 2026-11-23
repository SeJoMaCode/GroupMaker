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

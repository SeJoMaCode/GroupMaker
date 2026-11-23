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

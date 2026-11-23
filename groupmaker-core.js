/**
 * ===================================================================
 * GROUPMAKER CORE
 * Spreadsheet parsing, grouping, and board editing. No DOM access, so
 * it runs in the page (as window.GroupMaker) and under `node --test`.
 * ===================================================================
 */
(function (root) {
    'use strict';

    // Group index that refers to the Unplaced list.
    const UNPLACED = -1;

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
        // Groups are numbered straight through. In gender mode each also gets an
        // informational label ('Men' / 'Women') for the board; it is never drawn on slides.
        const numbered = groups => groups.map((group, i) => ({ title: `Group ${i + 1}`, ...group }));
        const labelled = (groups, label) => groups.map(members => ({ label, members }));

        if (!byGender) {
            const numGroups = sizeMode === 'maxSize' ? Math.ceil(people.length / size) : size;
            if (numGroups > people.length) {
                throw new Error(`You cannot have more groups (${numGroups}) than people (${people.length}).`);
            }
            const groups = strategy.group(people, numGroups, rng).map(members => ({ members }));
            return { groups: numbered(groups), unplaced: [], edited: false };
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
            groups: numbered([
                ...labelled(strategy.group(men, counts.men, rng), 'Men'),
                ...labelled(strategy.group(women, counts.women, rng), 'Women'),
            ]),
            unplaced,
            edited: false,
        };
    }

    function movePerson(board, personId, toGroupIndex, beforePersonId = null) {
        if (beforePersonId === personId) return false;
        const lists = [board.unplaced, ...board.groups.map(g => g.members)];
        const from = lists.find(list => list.some(p => p.id === personId));
        if (!from) return false;
        const [person] = from.splice(from.findIndex(p => p.id === personId), 1);
        const to = toGroupIndex === UNPLACED ? board.unplaced : board.groups[toGroupIndex].members;
        const at = beforePersonId === null ? -1 : to.findIndex(p => p.id === beforePersonId);
        to.splice(at === -1 ? to.length : at, 0, person);
        board.edited = true;
        return true;
    }

    function renameGroup(board, groupIndex, title) {
        const trimmed = String(title).trim();
        const group = board.groups[groupIndex];
        if (!trimmed || trimmed === group.title) return false;
        group.title = trimmed;
        board.edited = true;
        return true;
    }

    // e.g. '6 groups · 52 people · sizes 8–9'. Counts placed people only.
    function summarizeBoard(board) {
        const sizes = board.groups.map(g => g.members.length);
        const placed = sizes.reduce((sum, n) => sum + n, 0);
        const min = Math.min(...sizes);
        const max = Math.max(...sizes);
        const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
        return [
            plural(board.groups.length, 'group', 'groups'),
            plural(placed, 'person', 'people'),
            min === max ? `size ${min}` : `sizes ${min}–${max}`,
        ].join(' · ');
    }

    function paginate(items, perPage) {
        const pages = [];
        for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
        return pages;
    }

    const api = {
        UNPLACED, normalizeGender, parsePeople, shuffle, groupingStrategies,
        allocateGroups, buildBoard, movePerson, renameGroup, summarizeBoard, paginate,
    };
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.GroupMaker = api;
    }
})(globalThis);

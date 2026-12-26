"use strict";
const HERO_SPREAD = 0.05;
const HABIT_SPREAD = 0.02;
const ITEM_SPREAD = 0.006;
const PAIR_SPREAD = 0.003;
const BUILD_SPREAD = 0.02;
const ROUNDS = 300;
const MIN_ITEMS = 8;
const MIN_SURENESS = 2;
const DAY = 86400;
const HABITS = [
    { edges: [1.2, 1.5, 2, 2.5, 3, 4, 5, 7, 10, 15, 25], of: ({ games, players }) => games / players },
    { edges: [3, 10, 30, 100, 300, 1000, 3000, 10000], of: ({ games }) => games },
    { edges: [3, 7, 14, 30, 60, 120, 240, 365], of: ({ made }, now) => (now - made) / DAY },
    { edges: [10, 12, 14, 16, 18, 20, 23, 26, 30, 36], of: ({ core }) => core.length },
    { edges: [20, 25, 30, 35, 40, 45, 50, 60, 70, 85, 100], of: ({ core }, now, costs) => core.reduce((sum, item) => sum + costs[item], 0) / 1000 }
];

const pad = values => {
    const size = 2 ** Math.ceil(Math.log2(values.length));
    return values.concat(Array(size - values.length).fill(0));
};

function join({ stats, contents, vocabulary }) {
    const items = new Map(vocabulary.items.map((id, at) => [id, at]));
    const heroes = new Map(vocabulary.heroes.map((id, at) => [id, at]));
    return stats.filter(({ build, hero }) => contents.has(build) && contents.get(build).hero === hero && heroes.has(hero)).map(({ build, hero, wins, games, players }) => {
        const { made, items: listed } = contents.get(build);
        return { build, hero: heroes.get(hero), wins, games, players, made, core: [...new Set(listed.filter(id => items.has(id)).map(id => items.get(id)))].sort((a, b) => a - b) };
    }).filter(({ core }) => core.length >= MIN_ITEMS);
}

function layout({ heroes, items }) {
    const pairs = heroes.length + items.length;
    const habits = pairs + heroes.length * items.length;
    const starts = HABITS.reduce((list, { edges }) => [...list, list.at(-1) + edges.length + 1], [habits]);
    return {
        size: starts.at(-1), item: at => heroes.length + at, pair: (hero, at) => pairs + hero * items.length + at,
        habits: (row, now, costs) => HABITS.map(({ edges, of }, n) => starts[n] + edges.filter(edge => of(row, now, costs) >= edge).length),
        spread: at => at < heroes.length ? HERO_SPREAD : at < pairs ? ITEM_SPREAD : at < habits ? PAIR_SPREAD : HABIT_SPREAD
    };
}

function fit(bend, rows, vocabulary, now) {
    const plan = layout(vocabulary);
    const words = [];
    const spreads = Array.from({ length: plan.size }, (_, at) => Math.fround(plan.spread(at) ** 2));
    const results = [];
    for (const row of rows) {
        const on = [row.hero, ...row.core.flatMap(at => [plan.item(at), plan.pair(row.hero, at)]), ...plan.habits(row, now, vocabulary.costs)];
        words.push(on.length, ...on);
        results.push(Math.fround(row.wins / row.games - 0.5), Math.fround(0.25 / row.games + BUILD_SPREAD ** 2), 0);
    }
    const found = bend.learn(ROUNDS, rows.length, plan.size, pad(words), pad([...Array(plan.size).fill(0), ...spreads, ...results])).snd;
    return {
        gains: vocabulary.heroes.map((_, hero) => vocabulary.items.map((__, at) => found[plan.item(at)] + found[plan.pair(hero, at)])),
        habit: (row, then) => plan.habits(row, then, vocabulary.costs).reduce((sum, at) => sum + found[at], 0)
    };
}

function learn({ bend, rows, vocabulary, now }) {
    const [even, odd] = [0, 1].map(side => fit(bend, rows.filter(({ build }) => build % 2 === side), vocabulary, now));
    const games = vocabulary.heroes.map(() => 0);
    const used = vocabulary.heroes.map(() => vocabulary.items.map(() => 0));
    for (const row of rows) {
        games[row.hero] += row.games;
        for (const at of row.core) used[row.hero][at] += row.games;
    }
    return {
        gains: even.gains.map((list, hero) => list.map((value, at) => bend.agree(value, odd.gains[hero][at]))),
        shares: used.map((list, hero) => list.map(count => games[hero] === 0 ? 0 : count / games[hero])),
        habit: (row, then) => (even.habit(row, then) + odd.habit(row, then)) / 2
    };
}

function judge({ found, rows, seen, now }) {
    const fresh = rows.filter(({ build }) => !seen.has(build)).map(row => ({
        ...row, guess: row.core.reduce((sum, at) => sum + found.gains[row.hero][at], 0), result: row.wins / row.games - found.habit(row, now)
    }));
    for (const hero of new Set(fresh.map(row => row.hero))) {
        const own = fresh.filter(row => row.hero === hero);
        const games = own.reduce((sum, row) => sum + row.games, 0);
        for (const key of ["guess", "result"]) {
            const middle = own.reduce((sum, row) => sum + row.games * row[key], 0) / games;
            for (const row of own) row[key] -= middle;
        }
    }
    const power = fresh.reduce((sum, { games, guess }) => sum + games * guess * guess, 0);
    const games = fresh.reduce((sum, row) => sum + row.games, 0);
    if (power === 0) return { builds: fresh.length, games, slope: 0, sureness: 0 };
    const slope = fresh.reduce((sum, row) => sum + row.games * row.guess * row.result, 0) / power;
    const error = Math.sqrt(fresh.reduce((sum, row) => sum + (row.games * row.guess * (row.result - slope * row.guess)) ** 2, 0)) / power;
    return { builds: fresh.length, games, slope, sureness: slope / error };
}

const decide = ({ broad, top }) => broad.sureness >= MIN_SURENESS && top.slope > 0;

const packed = ({ gains, shares }) => ({ gains: gains.map(list => list.map(value => Math.round(value * 10000))), shares: shares.map(list => list.map(value => Math.round(value * 100))) });

module.exports = { join, learn, judge, decide, packed };

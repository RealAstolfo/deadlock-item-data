"use strict";
const { worthAt } = require("./samples.js");

const DAY = 86400000;
const ENDS = [10000, 22000];
const STAGES = ENDS.length + 1;
const FIRST_STAGE = 1;
const TRIAL_DAYS = 14;
const LEAST_GAP = 100;
const LEAST_GAMES = 60;
const LEAST_SHARE = 0.01;
const MOST_SHARE = 0.1;
const LEARN_SURENESS = 1;
const PUBLISH_SURENESS = 2;
const CAUSES = 3;

const stageOf = worth => ENDS.filter(end => worth > end).length;
const sum = values => values.reduce((total, value) => total + value, 0);

function* moments(match, { heroes, items }) {
    const times = match.players[0].worth.map(([time]) => time);
    for (let at = 1; at < times.length - 1; at++) {
        const [last, time, next] = times.slice(at - 1, at + 2);
        if (next - time < LEAST_GAP) continue;
        const worths = match.players.map(player => worthAt(player, time));
        const all = sum(worths);
        const middle = sum(worths.map(Math.log)) / worths.length;
        for (const [slot, player] of match.players.entries()) {
            const hero = heroes.get(player.hero);
            if (hero === undefined) continue;
            const ours = sum(worths.filter((_, other) => match.players[other].team === player.team));
            const held = player.buys.filter(([bought, id, sold]) => bought <= time && (sold === 0 || sold > time) && items.has(id));
            yield {
                slot, hero, stage: stageOf(worths[slot]), won: Number(player.team === match.winner),
                causes: [1, 2 * ours / all - 1, Math.log(worths[slot]) - middle],
                held: held.map(([, id]) => items.get(id)), fresh: held.filter(([bought]) => bought > last).map(([, id]) => items.get(id))
            };
        }
    }
}

function solved(rows) {
    const table = rows.map(row => [...row]);
    for (let i = 0; i < CAUSES; i++) {
        const pivot = table[i][i];
        if (Math.abs(pivot) < 1e-9) return null;
        for (let j = i; j <= CAUSES; j++) table[i][j] /= pivot;
        for (let k = 0; k < CAUSES; k++) {
            if (k === i) continue;
            const factor = table[k][i];
            for (let j = i; j <= CAUSES; j++) table[k][j] -= factor * table[i][j];
        }
    }
    return table.map(row => row[CAUSES]);
}

function survey(matches, vocabulary) {
    const index = { heroes: new Map(vocabulary.heroes.map((id, row) => [id, row])), items: new Map(vocabulary.items.map((id, row) => [id, row])) };
    const prices = [...new Set(vocabulary.costs)];
    const priceOf = vocabulary.costs.map(cost => prices.indexOf(cost));
    const cell = (hero, stage, item) => (hero * STAGES + stage) * vocabulary.items.length + item;
    const group = (hero, stage, item) => (hero * STAGES + stage) * prices.length + priceOf[item];
    const sums = Array.from({ length: STAGES }, () => Array.from({ length: CAUSES }, () => Array(CAUSES + 1).fill(0)));
    const reached = Array(vocabulary.heroes.length * STAGES).fill(0);
    const owners = Array(reached.length * vocabulary.items.length).fill(0);
    for (const match of matches()) {
        const seen = new Set();
        const owned = new Set();
        for (const { slot, hero, stage, won, causes, held } of moments(match, index)) {
            causes.forEach((a, i) => {
                causes.forEach((b, j) => { sums[stage][i][j] += a * b; });
                sums[stage][i][CAUSES] += a * won;
            });
            seen.add(slot * STAGES + stage);
            for (const item of held) owned.add(`${slot} ${cell(hero, stage, item)}`);
        }
        for (const key of seen) reached[index.heroes.get(match.players[Math.floor(key / STAGES)].hero) * STAGES + key % STAGES] += 1;
        for (const key of owned) owners[Number(key.split(" ")[1])] += 1;
    }
    const fits = sums.map(solved);
    const surplus = ({ stage, won, causes }) => 100 * (won - sum(causes.map((cause, i) => cause * fits[stage][i])));
    const totals = Array.from({ length: reached.length * prices.length }, () => [0, 0]);
    const usable = function* (match) {
        for (const moment of moments(match, index)) if (fits[moment.stage] !== null) yield moment;
    };
    for (const match of matches()) {
        for (const moment of usable(match)) {
            const value = surplus(moment);
            for (const item of moment.fresh) {
                const total = totals[group(moment.hero, moment.stage, item)];
                total[0] += value;
                total[1] += 1;
            }
        }
    }
    const purchases = function* (match) {
        for (const moment of usable(match)) {
            const value = surplus(moment);
            for (const item of moment.fresh) {
                const [total, count] = totals[group(moment.hero, moment.stage, item)];
                yield { cell: cell(moment.hero, moment.stage, item), value: value - total / count };
            }
        }
    };
    return { cell, purchases, share: (hero, stage, item) => owners[cell(hero, stage, item)] / reached[hero * STAGES + stage] };
}

function measured(matches, purchases, keyOf) {
    const found = new Map();
    for (const match of matches()) {
        const here = new Map();
        for (const { cell, value } of purchases(match)) {
            const key = keyOf(cell);
            if (key === null) continue;
            const mine = here.get(key) ?? [0, 0];
            here.set(key, [mine[0] + value, mine[1] + 1]);
        }
        for (const [key, [value, count]] of here) {
            const all = found.get(key) ?? { value: 0, count: 0, games: 0, squares: 0, crossed: 0, counts: 0 };
            found.set(key, { value: all.value + value, count: all.count + count, games: all.games + 1, squares: all.squares + value * value, crossed: all.crossed + value * count, counts: all.counts + count * count });
        }
    }
    return new Map([...found].map(([key, { value, count, games, squares, crossed, counts }]) => {
        const points = value / count;
        const error = Math.sqrt(Math.max(0, squares - 2 * points * crossed + points * points * counts)) / count;
        return [key, { points, sureness: error > 0 ? points / error : 0, buys: count, games }];
    }));
}

function learn({ matches, vocabulary }) {
    const { cell, purchases, share } = survey(matches, vocabulary);
    const results = measured(matches, purchases, key => key);
    const heroes = {};
    vocabulary.heroes.forEach((id, hero) => {
        const stages = Array.from({ length: STAGES }, (_, stage) => stage < FIRST_STAGE ? [] : vocabulary.items
            .map((item, row) => ({ item, share: share(hero, stage, row), result: results.get(cell(hero, stage, row)) }))
            .filter(({ share: tried, result }) => result !== undefined && tried >= LEAST_SHARE && tried <= MOST_SHARE && result.games >= LEAST_GAMES && result.sureness >= LEARN_SURENESS)
            .sort((a, b) => b.result.sureness - a.result.sureness)
            .map(({ item, result }) => [item, Number(result.points.toFixed(2))]));
        if (stages.some(list => list.length > 0)) heroes[id] = stages;
    });
    return heroes;
}

function judge({ heroes, matches, vocabulary }) {
    const { cell, purchases } = survey(matches, vocabulary);
    const wanted = new Set(Object.entries(heroes).flatMap(([id, stages]) => stages.flatMap((list, stage) => list
        .filter(([item]) => vocabulary.items.includes(item) && vocabulary.heroes.includes(Number(id)))
        .map(([item]) => cell(vocabulary.heroes.indexOf(Number(id)), stage, vocabulary.items.indexOf(item))))));
    const result = measured(matches, purchases, key => wanted.has(key) ? "list" : null).get("list");
    return result === undefined ? { points: 0, sureness: 0, buys: 0 } : { points: result.points, sureness: result.sureness, buys: result.buys };
}

function advance({ offmeta, trial, day, matches, vocabulary, told }) {
    const lock = () => ({ made: day, heroes: learn({ matches: () => matches(""), vocabulary }) });
    if (trial === null) {
        told("locked a first off meta list");
        return { changed: true, offmeta, trial: lock() };
    }
    if ((Date.parse(day) - Date.parse(trial.made)) / DAY < TRIAL_DAYS) {
        told(`kept the off meta trial of \`${trial.made}\``);
        return { changed: false, offmeta, trial };
    }
    const [fresh, live] = [trial, offmeta].map(({ heroes }) => judge({ heroes, matches: () => matches(trial.made), vocabulary }));
    const publish = fresh.sureness >= PUBLISH_SURENESS && fresh.points > live.points;
    const keep = !publish && live.points > 0;
    const [heroes, points] = publish ? [trial.heroes, fresh.points] : keep ? [offmeta.heroes, live.points] : [{}, 0];
    told(`${publish ? "published the off meta trial" : keep ? "kept the live off meta list" : "dropped the live off meta list"}, trial \`${fresh.points.toFixed(2)}\` points at sureness \`${fresh.sureness.toFixed(1)}\` on \`${fresh.buys}\` buys, live \`${live.points.toFixed(2)}\``);
    return { changed: true, offmeta: { ends: ENDS, points: Number(points.toFixed(2)), heroes }, trial: lock() };
}

module.exports = { learn, judge, advance, ENDS };

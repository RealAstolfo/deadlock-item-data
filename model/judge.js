"use strict";
const Samples = require("./samples.js");
const { Features, Network } = require("./pack.js");

const MIN_PURCHASES = 200;
const MAX_FALL = 0.05;
const MIDDLE = () => 0.5;

function score({ file, bend, catalog, matches, copies }) {
    const network = Network.create(bend, file, Features);
    const features = Features.create(Features.vocabulary(catalog));
    const targets = Features.vocabulary(catalog).items;
    const known = new Set(file.heroes);
    const heroes = new Map();
    for (const match of matches) {
        for (const { target, state, barred } of Samples.decisions(match, catalog, features, MIDDLE, copies)) {
            const hero = heroes.get(state.hero) ?? { n: 0, hits: 0 };
            heroes.set(state.hero, hero);
            hero.n += 1;
            if (!known.has(state.hero)) continue;
            const hidden = new Set(barred.map(item => targets[item]));
            const [top] = [...network.rate(state)].filter(([id]) => !hidden.has(id)).reduce((a, b) => b[1] > a[1] ? b : a);
            hero.hits += top === targets[target] ? 1 : 0;
        }
    }
    const sum = key => [...heroes.values()].reduce((total, hero) => total + hero[key], 0);
    return { n: sum("n"), hits: sum("hits"), heroes };
}

const percent = ({ n, hits }) => (100 * hits / n).toFixed(1);

function better(fresh, old) {
    if (old === null) return { publish: true, reason: "no published model" };
    if (fresh.hits <= old.hits) return { publish: false, reason: `matched \`${percent(fresh)}\` percent against \`${percent(old)}\`` };
    const chance = n => 2 * Math.sqrt(0.25 / n);
    for (const [hero, before] of old.heroes) {
        const after = fresh.heroes.get(hero);
        if (before.n >= MIN_PURCHASES && before.hits / before.n - after.hits / after.n > MAX_FALL + chance(before.n)) return { publish: false, reason: `hero \`${hero}\` fell from \`${percent(before)}\` to \`${percent(after)}\` percent` };
    }
    return { publish: true, reason: `matched \`${percent(fresh)}\` percent against \`${percent(old)}\`` };
}

module.exports = { score, better };

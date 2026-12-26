"use strict";
const ROUNDS = 6;
const ITEM_STEP = 0.05;
const PAIR_STEP = 0.03;
const DECAY = 0.0002;
const MIN_HELD = 9;
const TOGETHER_SECONDS = 20;

const pad = values => values.concat(Array(2 ** Math.ceil(Math.log2(values.length)) - values.length).fill(0));

function swaps(match, { heroes, items, parts, costs }) {
    const rows = new Map(items.map((id, at) => [id, at]));
    const hero = new Map(heroes.map((id, at) => [id, at]));
    const inside = id => parts[id].flatMap(part => [part, ...inside(part)]);
    return match.players.filter(player => hero.has(player.hero)).flatMap(player => {
        const buys = player.buys.filter(([, id]) => rows.has(id));
        return buys.filter(([, , sold]) => sold > 0).flatMap(([, id, sold]) => {
            const taken = buys.filter(([bought, other]) => Math.abs(bought - sold) <= TOGETHER_SECONDS && other !== id);
            if (taken.length === 0 || taken.some(([, other]) => inside(other).includes(id))) return [];
            const held = buys.filter(([bought, other, left]) => bought < sold && (left === 0 || left >= sold) && !taken.some(([, next]) => inside(next).includes(other))).map(([, other]) => other);
            const [, next] = taken.reduce((a, b) => Math.abs(b[0] - sold) < Math.abs(a[0] - sold) ? b : a);
            if (held.length < MIN_HELD || new Set(held).size !== held.length || costs[rows.get(next)] <= costs[rows.get(id)]) return [];
            return [{ hero: hero.get(player.hero), held: held.map(other => rows.get(other)), sold: held.indexOf(id) }];
        });
    });
}

function learn({ bend, rows, vocabulary: { heroes, items } }) {
    const pair = (hero, item) => items.length + hero * items.length + item;
    const size = items.length * (heroes.length + 1);
    const words = rows.flatMap(({ hero, held, sold }) => [held.length, sold, ...held.flatMap(item => [item, pair(hero, item)])]);
    const slots = rows.reduce((most, { held }) => Math.max(most, held.length), 0);
    const found = bend.study(ROUNDS, rows.length, size, ITEM_STEP, PAIR_STEP, DECAY, pad(words), pad(Array(size + slots).fill(0))).snd;
    return heroes.map((_, hero) => items.map((__, item) => found[item] + found[pair(hero, item)]));
}

function share(rows, likelihood) {
    const hits = rows.reduce((sum, { hero, held, sold }) => {
        const scores = held.map(item => likelihood(hero, item));
        const best = scores.flatMap((score, at) => score === Math.max(...scores) ? [at] : []);
        return sum + (best.includes(sold) ? 1 / best.length : 0);
    }, 0);
    return hits / rows.length;
}

const packed = table => table.map(list => list.map(value => Math.round(value * 100)));

module.exports = { swaps, learn, share, packed };

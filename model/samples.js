"use strict";
const START_SOULS = 600;
const HEADER = 8;
const TEAMS = { Team0: 0, Team1: 1 };

const EVERY = () => 1;

const byTime = (a, b) => a[0] - b[0];

function slim(raw, { items }) {
    const usable = raw.match_outcome === "TeamWin" && !raw.not_scored && raw.players.length === 12 && raw.players.every(player => player.abandon_match_time_s === 0);
    if (!usable) return null;
    const known = new Set(items.map(({ id }) => id));
    return {
        start: raw.start_time, winner: TEAMS[raw.winning_team], duration: raw.duration_s, badge: raw.average_badge,
        players: raw.players.map(player => ({
            hero: player.hero_id, rank: player.player_rank_initial_display_rank, team: TEAMS[player.team], build: player.hero_build_id,
            buys: player.items.filter(({ item_id: id }) => known.has(id)).map(item => [item.game_time_s, item.item_id, item.sold_time_s]).sort(byTime),
            skills: player.items.filter(({ item_id: id }) => !known.has(id)).map(item => [item.game_time_s, item.item_id]).sort(byTime),
            worth: player.stats.map(stat => [stat.time_stamp_s, stat.net_worth]).sort(byTime)
        }))
    };
}

function worthAt({ worth }, time) {
    let from = [0, START_SOULS];
    for (const to of worth) {
        if (to[0] > time) return from[1] + (to[1] - from[1]) * (time - from[0]) / (to[0] - from[0]);
        from = to;
    }
    return from[1];
}

const heldAt = ({ buys }, time) => buys.filter(([bought, , sold]) => bought <= time && (sold === 0 || sold > time)).map(([, id]) => id);
const sum = values => values.reduce((total, value) => total + value, 0);

const mixed = ({ least, wide, top, extra }) => (player, match) => (match.badge >= least ? wide : 0) + (player.rank >= top ? extra : 0);

function decisions(match, catalog, features, draw, copies) {
    const items = new Map(catalog.items.map(item => [item.id, item]));
    const skills = new Map(catalog.heroes.map(hero => [hero.id, hero.abilities]));
    return match.players.flatMap(player => Array(copies(player, match)).fill(player)).flatMap(player => {
        const allies = match.players.filter(other => other.team === player.team && other !== player);
        const enemies = match.players.filter(other => other.team !== player.team);
        const slots = skills.get(player.hero);
        if (slots === undefined) throw new Error(`unknown hero \`${player.hero}\``);
        const buys = player.buys.filter(([, id]) => items.has(id));
        return buys.flatMap(([bought, id], index) => {
            const target = features.indexOf(id);
            if (target === undefined) return [];
            const before = index === 0 ? 0 : buys[index - 1][0];
            const time = before + Math.floor((bought - before) * draw());
            const owned = buys.slice(0, index).filter(([, , sold]) => sold === 0 || sold > time || sold === bought).map(([, held]) => held);
            const barred = features.barred(owned);
            if (barred.includes(target)) return [];
            const worth = worthAt(player, time);
            const ours = worth + sum(allies.map(ally => worthAt(ally, time)));
            const theirs = sum(enemies.map(enemy => worthAt(enemy, time)));
            const state = {
                hero: player.hero, allies: allies.map(({ hero }) => hero), enemies: enemies.map(({ hero }) => hero), owned,
                allyItems: allies.flatMap(ally => heldAt(ally, time)), enemyItems: enemies.flatMap(enemy => heldAt(enemy, time)),
                abilities: slots.map(slot => player.skills.filter(([at, skill]) => skill === slot && at <= time).length),
                time, worth, souls: Math.max(0, worth - sum(owned.map(held => items.get(held).cost))), lead: (ours - theirs) / (ours + theirs),
                standing: worth * match.players.length / (ours + theirs) - 1
            };
            return [{ target, win: Number(player.team === match.winner), state, barred }];
        });
    });
}

function record({ target, win, inputs, barred }) {
    const words = new Uint32Array(HEADER + Math.ceil(inputs.length / 2));
    words.set([inputs.length, target, win]);
    for (const index of barred) words[3 + (index >>> 5)] |= 1 << (index & 31);
    inputs.forEach((input, index) => { words[HEADER + (index >>> 1)] |= input << (index & 1 ? 16 : 0); });
    return words;
}

module.exports = { slim, decisions, mixed, record, worthAt, EVERY };

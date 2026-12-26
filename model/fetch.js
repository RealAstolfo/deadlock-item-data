"use strict";
const fs = require("node:fs");
const path = require("node:path");
const Samples = require("./samples.js");

const API = "https://api.deadlock-api.com/v1/";
const DAY = 86400;
const WINDOW = 7200;
const LIMIT = 1000;
const MIN_BADGE = 101;
const LOBBY_BADGE = 91;
const TOP_RANK = 115;
const LEARN_BADGE = 61;
const MIN_GAMES = 30;
const MIN_NEW_GAMES = 5;
const BUILDS_AT_ONCE = 25;

const query = (from, to) => `{matches(where:{start_time:{gte:${from},lt:${to}},average_badge:{gte:${LOBBY_BADGE}},game_mode:{eq:"Normal"}},order_by:START_TIME,order_direction:ASC,limit:${LIMIT},offset:0){start_time duration_s winning_team match_outcome not_scored average_badge players{team hero_id hero_build_id abandon_match_time_s player_rank_initial_display_rank items{game_time_s item_id sold_time_s} stats{time_stamp_s net_worth}}}}`;

async function answer(text, ask, wait) {
    for (;;) {
        const found = await ask(text);
        if (found.status !== 429) {
            if (!found.ok) throw new Error(`server answered \`${found.status}\``);
            const { data, errors } = await found.json();
            if (errors !== undefined) throw new Error(`query refused: ${errors[0].message}`);
            return data;
        }
        const seconds = Number(found.headers.get("retry-after"));
        if (!(seconds > 0)) throw new Error("rate limit without `retry-after`");
        await wait(seconds);
    }
}

async function matches({ dir, from, to, catalog, ask, wait, told = () => {} }) {
    for (let day = from; day < to; day += DAY) {
        const name = new Date(day * 1000).toISOString().slice(0, 10);
        const file = path.join(dir, `${name}.jsonl`);
        if (fs.existsSync(file)) continue;
        const kept = [];
        let seen = 0;
        for (let start = day; start < day + DAY; start += WINDOW) {
            const { matches: found } = await answer(query(start, start + WINDOW), ask, wait);
            if (found.length >= LIMIT) throw new Error(`window from \`${start}\` holds more than \`${LIMIT}\` matches`);
            seen += found.length;
            kept.push(...found.map(raw => Samples.slim(raw, catalog)).filter(match => match !== null && (match.badge >= MIN_BADGE || match.players.some(({ rank }) => rank >= TOP_RANK))));
        }
        fs.writeFileSync(`${file}.partial`, kept.map(match => `${JSON.stringify(match)}\n`).join(""));
        fs.renameSync(`${file}.partial`, file);
        told({ day: name, seen, kept: kept.length });
    }
}

async function results({ hero, badge, from, to, load, wait }) {
    for (;;) {
        const found = await load(`${API}analytics/hero-build-stats?hero_ids=${hero}&min_average_badge=${badge}&min_unix_timestamp=${from}&max_unix_timestamp=${to}&min_matches=1`);
        if (found.status !== 429) {
            if (!found.ok) throw new Error(`server answered \`${found.status}\` for builds of hero \`${hero}\``);
            return (await found.json()).map(({ hero_build_id: build, wins, matches: games, players }) => ({ build, hero, wins, games, players }));
        }
        const seconds = Number(found.headers.get("retry-after"));
        if (!(seconds > 0)) throw new Error("rate limit without `retry-after`");
        await wait(seconds);
    }
}

const buildQuery = ids => `{${ids.map(id => `b${id}:hero_builds(where:{build_id:${id},only_latest:true},limit:1,offset:0){hero_build{hero_id publish_timestamp details{mod_categories{optional mods{ability_id}}}}}`).join(" ")}}`;

async function builds({ heroes, from, split, to, load, ask, wait }) {
    const older = [];
    const newer = [];
    const top = [];
    for (const hero of heroes) {
        older.push(...await results({ hero, badge: LEARN_BADGE, from, to: split, load, wait }));
        newer.push(...(await results({ hero, badge: LEARN_BADGE, from: split, to, load, wait })).filter(({ games }) => games >= MIN_NEW_GAMES));
        top.push(...await results({ hero, badge: MIN_BADGE, from: split, to, load, wait }));
    }
    const known = new Set(older.map(({ build }) => build));
    const wanted = [...new Set([...older.filter(({ games }) => games >= MIN_GAMES), ...[...newer, ...top].filter(({ build }) => !known.has(build))].map(({ build }) => build))];
    const contents = new Map();
    for (let at = 0; at < wanted.length; at += BUILDS_AT_ONCE) {
        const ids = wanted.slice(at, at + BUILDS_AT_ONCE);
        const data = await answer(buildQuery(ids), ask, wait);
        for (const id of ids) {
            const [found] = data[`b${id}`];
            if (found === undefined || found.hero_build.publish_timestamp === null) continue;
            const { hero_id: hero, publish_timestamp: made, details } = found.hero_build;
            contents.set(id, { hero, made, items: details.mod_categories.filter(({ optional }) => optional !== true).flatMap(({ mods }) => mods.map(({ ability_id: item }) => item)) });
        }
    }
    return { older: older.filter(({ games }) => games >= MIN_GAMES), newer, top, known, contents };
}

async function assets(name) {
    const found = await fetch(`${API}assets/${name}`);
    if (!found.ok) throw new Error(`server answered \`${found.status}\` for \`${name}\``);
    return found.json();
}

function catalogOf(heroes, items, abilities) {
    const ids = new Map(abilities.map(ability => [ability.class_name, ability.id]));
    return {
        heroes: heroes.filter(hero => hero.player_selectable).map(hero => ({ id: hero.id, name: hero.name, abilities: [1, 2, 3, 4].map(slot => {
            const id = ids.get(hero.items[`signature${slot}`]);
            if (id === undefined) throw new Error(`missing ability \`${slot}\` of \`${hero.name}\``);
            return id;
        }) })),
        items: items.map(item => ({ id: item.id, name: item.name, class_name: item.class_name, cost: item.cost, item_tier: item.item_tier, shopable: item.shopable && (item.upgrades ?? []).length > 0, disabled: item.disabled === true, component_items: item.component_items ?? [] }))
    };
}

const catalog = async () => catalogOf(await assets("heroes"), await assets("items/by-type/upgrade"), await assets("items/by-type/ability"));

const live = {
    load: address => fetch(address),
    ask: text => fetch(`${API}graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: text }) }),
    wait: seconds => new Promise(done => setTimeout(done, seconds * 1000)),
    told: ({ day, seen, kept }) => console.log(`day \`${day}\` matches \`${seen}\` kept \`${kept}\``)
};

module.exports = { builds, matches, query, catalogOf, catalog, live, LIMIT, TOP_RANK };

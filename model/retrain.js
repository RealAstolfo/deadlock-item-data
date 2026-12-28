"use strict";
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const Fetch = require("./fetch.js");
const Judge = require("./judge.js");
const Meta = require("./meta.js");
const Pack = require("./pack.js");
const Sales = require("./sales.js");
const Samples = require("./samples.js");
const Shards = require("./shards.js");
const Wins = require("./wins.js");

const DAY = 86400;
const SETTINGS = { shards: 16, levels: 4, batch: 64, copies: 10, wins: 2, step: 0.02, temper: 1, threads: os.availableParallelism() };
const RECIPE = { least: 101, wide: 1, top: Fetch.TOP_RANK, extra: 20 };

const readMatches = files => files.flatMap(file => fs.readFileSync(file, "utf8").trim().split("\n")).filter(line => line !== "").map(line => JSON.parse(line));

async function train({ program, shards, out, meta, settings }) {
    const { levels, batch, copies, wins, step, temper, threads } = settings;
    const rounds = part => Math.floor(meta[part].samples / batch);
    if (rounds("train") < 1 || rounds("tune") < 1) throw new Error(`too few samples: \`${meta.train.samples}\` and \`${meta.tune.samples}\``);
    const args = [path.join(shards, "train"), path.join(shards, "tune"), out, levels, meta.train.depth, meta.tune.depth, batch, rounds("train"), rounds("tune"), copies, wins, step, temper];
    const child = spawn(program, [...args.map(String), "+RTS", "--threads", String(threads), "--gpu", "off"], { stdio: ["ignore", "inherit", "inherit"] });
    const [code] = await once(child, "exit");
    if (code !== 0) throw new Error(`trainer exited with \`${code}\``);
    const file = fs.readFileSync(`${out}.${copies + wins}`);
    return new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
}

function carried(old, { heroes, items }) {
    const row = hero => old === null ? -1 : old.heroes.indexOf(hero);
    const read = (key, hero, item) => row(hero) < 0 || !old.items.includes(item) ? 0 : old[key][row(hero)][old.items.indexOf(item)];
    const table = key => heroes.map(hero => items.map(item => read(key, hero, item)));
    return { gains: table("gains"), shares: table("shares"), sales: old?.sales === undefined ? undefined : table("sales") };
}

function sold({ base, old, bend, told, least, older, newest }) {
    const rowsOf = files => files.flatMap(file => readMatches([file]).filter(({ badge }) => badge >= least).flatMap(match => Sales.swaps(match, base)));
    const [rows, unseen] = [older, newest].map(rowsOf);
    const before = old !== null && old.sales !== undefined ? carried(old, base).sales : base.heroes.map(() => base.costs.map(cost => -cost));
    if (rows.length === 0 || unseen.length === 0) {
        told(`kept the old sales, found \`${rows.length}\` and \`${unseen.length}\` swaps`);
        return { judged: { publish: false, after: 0, was: 0 }, sales: before };
    }
    const fresh = Sales.packed(Sales.learn({ bend, rows, vocabulary: base }));
    const [after, was] = [fresh, before].map(table => Sales.share(unseen, (hero, item) => table[hero][item]));
    const publish = after > was;
    told(`${publish ? "published the sales" : "kept the old sales"}, matched \`${(100 * after).toFixed(1)}\` percent against \`${(100 * was).toFixed(1)}\` on \`${unseen.length}\` swaps`);
    return { judged: { publish, after, was }, sales: publish ? fresh : before };
}

function explored({ old, base, days, source, least, told }) {
    const { offmeta, trial } = old === null ? { offmeta: { ends: Meta.ENDS, points: 0, heroes: {} }, trial: null } : old;
    const matches = function* (after) {
        for (const day of days) if (day > after) yield* readMatches([path.join(source, `${day}.jsonl`)]).filter(({ badge }) => badge >= least);
    };
    return Meta.advance({ offmeta, trial, day: days.at(-1), matches, vocabulary: base, told });
}

async function valued({ base, old, now, winDays, winJudgeDays, bend, told, builds }) {
    const to = Math.floor(now / DAY) * DAY;
    const split = to - winJudgeDays * DAY;
    const { older, newer, top, known, contents } = await builds({ heroes: base.heroes, from: split - winDays * DAY, split, to });
    const rowsOf = stats => Wins.join({ stats, contents, vocabulary: base });
    const found = Wins.learn({ bend, rows: rowsOf(older), vocabulary: base, now: split });
    const [broad, best] = [newer, top].map(stats => Wins.judge({ found, rows: rowsOf(stats), seen: known, now: to }));
    const publish = Wins.decide({ broad, top: best });
    told(`${publish ? "published the win values" : "kept the old win values"}, sureness \`${broad.sureness.toFixed(1)}\` on \`${broad.games}\` games of unseen builds, slope \`${best.slope.toFixed(2)}\` on \`${best.games}\` games of the highest ranks`);
    return { judged: { publish, broad, top: best }, values: publish ? Wins.packed(found) : { gains: carried(old, base).gains, shares: carried(old, base).shares } };
}

async function run({ work, out, now, days, judgeDays, winDays, winJudgeDays, program, bend, winBend, saleBend, settings, recipe, told, catalog, matches, builds }) {
    const source = path.join(work, "matches");
    const shards = path.join(work, "shards");
    fs.mkdirSync(source, { recursive: true });
    const to = Math.floor(now / DAY) * DAY;
    const names = Array.from({ length: days }, (_, day) => new Date((to - (days - day) * DAY) * 1000).toISOString().slice(0, 10));
    for (const name of fs.readdirSync(source)) if (!names.includes(name.replace(/\.jsonl$/, ""))) fs.rmSync(path.join(source, name));
    const items = await catalog();
    fs.writeFileSync(path.join(source, "catalog.json"), JSON.stringify(items));
    await matches({ dir: source, from: to - days * DAY, to, catalog: items });
    const meta = await Shards.build({ source, out: shards, shards: settings.shards, tuneDays: judgeDays, testDays: 0, copies: Samples.mixed(recipe) });
    told(`training on \`${meta.train.matches}\` matches`);
    const values = await train({ program, shards, out: path.join(work, "weights"), meta, settings });
    const judged = meta.tune.days;
    const costs = new Map(items.items.map(({ id, cost }) => [id, cost]));
    const file = { made: judged.at(-1), ...Pack.pack(values, { ...meta.vocabulary, costs: meta.vocabulary.items.map(id => costs.get(id)) }) };
    const newest = readMatches(judged.map(name => path.join(source, `${name}.jsonl`)));
    const measure = found => Judge.score({ file: found, bend, catalog: items, matches: newest, copies: Samples.mixed({ ...recipe, wide: 0, extra: 1 }) });
    const fresh = measure(file);
    const published = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : null;
    const { publish, reason } = Judge.better(fresh, published === null ? null : measure(published));
    told(`${publish ? "published" : "kept the old model"}, ${reason}`);
    const base = publish ? file : published;
    const wins = await valued({ base, old: published, now, winDays, winJudgeDays, bend: winBend, told, builds });
    const daily = days => days.map(name => path.join(source, `${name}.jsonl`));
    const sales = sold({ base, old: published, bend: saleBend, told, least: recipe.least, older: daily(meta.train.days), newest: daily(judged) });
    const { changed, offmeta, trial } = explored({ old: published, base, days: names, source, least: recipe.least, told });
    if (publish || wins.judged.publish || sales.judged.publish || changed) {
        fs.writeFileSync(`${out}.partial`, JSON.stringify({ ...base, ...wins.values, sales: sales.sales, offmeta, trial }));
        fs.renameSync(`${out}.partial`, out);
    }
    return { published: publish, wins: wins.judged, sales: sales.judged, reason, judged, fresh: { ...fresh, share: fresh.hits / fresh.n } };
}

async function main([work, out]) {
    if (out === undefined) throw new Error("expected `work out`");
    const build = path.join(__dirname, "..", "build");
    const [bend, winBend, saleBend] = await Promise.all(["suggest", "wins", "sales"].map(async name => (await import(pathToFileURL(path.join(build, `${name}.mjs`)))).default));
    await run({
        work, out, now: Date.now() / 1000, days: 30, judgeDays: 2, winDays: 45, winJudgeDays: 15, program: path.join(build, "train"), bend, winBend, saleBend, settings: SETTINGS, recipe: RECIPE, told: console.log,
        catalog: Fetch.catalog, matches: options => Fetch.matches({ ...options, ...Fetch.live }), builds: options => Fetch.builds({ ...options, ...Fetch.live })
    });
}

module.exports = { run };
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(`error: ${error.message}`); process.exitCode = 1; });

"use strict";
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const vm = require("node:vm");
const Samples = require("./samples.js");

const OUTPUTS = 160;
const INPUTS = 1024;

const context = vm.createContext({});
vm.runInContext(`${fs.readFileSync(path.join(__dirname, "..", "src", "features.js"), "utf8")}\nglobalThis.Features = Features;`, context);
const { Features } = context;

function random(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), state | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffle(list, draw) {
    for (let at = list.length - 1; at > 0; at--) {
        const other = Math.floor(draw() * (at + 1));
        [list[at], list[other]] = [list[other], list[at]];
    }
    return list;
}

async function collect(files, count, catalog, features, draw, copies) {
    const shards = Array.from({ length: count }, () => []);
    let matches = 0;
    for (const file of files) {
        for await (const line of readline.createInterface({ input: fs.createReadStream(file) })) {
            matches += 1;
            for (const { target, win, state, barred } of Samples.decisions(JSON.parse(line), catalog, features, draw, copies)) {
                shards[Math.floor(draw() * count)].push(Samples.record({ target, win, inputs: features.encode(state), barred }));
            }
        }
    }
    return { matches, shards };
}

function write(dir, { matches, shards }, days, draw) {
    fs.mkdirSync(dir, { recursive: true });
    const samples = Math.min(...shards.map(({ length }) => length));
    if (samples === 0) throw new Error(`no samples for \`${dir}\``);
    const sizes = shards.map((shard, index) => {
        const kept = shuffle(shard, draw).slice(0, samples);
        const words = new Uint32Array(2 + kept.reduce((total, { length }) => total + length, 0));
        words.set([words.length, samples]);
        let at = 2;
        for (const record of kept) {
            words.set(record, at);
            at += record.length;
        }
        fs.writeFileSync(path.join(dir, `${index}.bin`), new Uint8Array(words.buffer));
        return words.length;
    });
    return { days, matches, samples, depth: Math.ceil(Math.log2(Math.max(...sizes))) };
}

async function build({ source, out, shards, tuneDays, testDays, copies }) {
    const catalog = JSON.parse(fs.readFileSync(path.join(source, "catalog.json"), "utf8"));
    const vocabulary = Features.vocabulary(catalog);
    const features = Features.create(vocabulary);
    if (vocabulary.items.length > OUTPUTS) throw new Error(`too many items for the network: ${vocabulary.items.length}`);
    if (features.size > INPUTS) throw new Error(`too many inputs for the network: ${features.size}`);
    const days = fs.readdirSync(source).filter(name => name.endsWith(".jsonl")).map(name => name.slice(0, -6)).sort();
    const trainDays = days.length - tuneDays - testDays;
    if (trainDays < 1) throw new Error(`too few days: ${days.length}`);
    const draw = random(1);
    const part = async (name, chosen) => write(path.join(out, name), await collect(chosen.map(day => path.join(source, `${day}.jsonl`)), shards, catalog, features, draw, copies), chosen, draw);
    const train = await part("train", days.slice(0, trainDays));
    const tune = await part("tune", days.slice(trainDays, trainDays + tuneDays));
    const meta = { inputs: features.size, vocabulary, train, tune, test: { days: days.slice(trainDays + tuneDays) } };
    fs.writeFileSync(path.join(out, "meta.json"), JSON.stringify(meta));
    return meta;
}

module.exports = { build, Features };

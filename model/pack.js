"use strict";
const fs = require("node:fs");
const path = require("node:path");

const source = ["features", "network"].map(name => fs.readFileSync(path.join(__dirname, "..", "src", `${name}.js`), "utf8")).join("\n");
const { Features, Network } = new Function(`${source}\nreturn { Features, Network };`)();

const LEVELS = 127;

function pack(values, vocabulary) {
    const { size } = Features.create(vocabulary);
    const scales = [];
    const bytes = [];
    for (const { at, length } of Network.rows(size, vocabulary.items.length)) {
        const row = Array.from({ length }, (_, i) => values[at + i]);
        if (!row.every(Number.isFinite)) throw new Error(`invalid weight in the row at \`${at}\``);
        const scale = Number((Math.max(...row.map(Math.abs), 1e-9) / LEVELS).toPrecision(4));
        scales.push(scale);
        for (const value of row) bytes.push(Math.max(-LEVELS, Math.min(LEVELS, Math.round(value / scale))) + 128);
    }
    while (bytes.length % 3 !== 0) bytes.push(0);
    let weights = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const word = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
        for (const shift of [18, 12, 6, 0]) weights += Network.DIGITS[word >> shift & 63];
    }
    return { ...vocabulary, scales, weights };
}

module.exports = { pack, Features, Network };

"use strict";
const Network = (() => {
    const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const WIDTH = 64;
    const OUT_AT = 65536;
    const BIAS_AT = 77824;
    const DIRECT_AT = 78016;
    const OUTPUTS = 161;
    const RESULT_AT = 128;
    const HEADER = 8;
    const SIZE = 1 << 18;
    const WORDS = 256;
    const SCORE_ZERO = 1000;
    const SCORE_STEPS = 10000;

    const rows = (inputs, items) => [
        ...Array.from({ length: inputs }, (_, input) => ({ at: input * WIDTH, length: WIDTH })),
        ...Array.from({ length: items }, (_, item) => ({ at: OUT_AT + item * WIDTH, length: WIDTH })),
        { at: BIAS_AT, length: items },
        ...Array.from({ length: inputs }, (_, input) => ({ at: DIRECT_AT + input * OUTPUTS, length: items }))
    ];

    function bytes(text) {
        const values = new Map([...DIGITS].map((digit, value) => [digit, value]));
        const found = [];
        for (let i = 0; i < text.length; i += 4) {
            const word = values.get(text[i]) << 18 | values.get(text[i + 1]) << 12 | values.get(text[i + 2]) << 6 | values.get(text[i + 3]);
            found.push(word >> 16, word >> 8 & 255, word & 255);
        }
        return found;
    }

    function unpack({ scales, weights }, inputs, items) {
        const list = rows(inputs, items);
        const total = list.reduce((sum, { length }) => sum + length, 0);
        const packed = bytes(weights);
        if (packed.length < total) throw new Error(`weights hold \`${packed.length}\` of \`${total}\` values`);
        const values = Array(SIZE).fill(0);
        let next = 0;
        list.forEach(({ at, length }, row) => {
            for (let i = 0; i < length; i++) values[at + i] = Math.fround((packed[next++] - 128) * scales[row]);
        });
        return values;
    }

    function create(bend, file, Features) {
        const features = Features.create(file);
        let values = unpack(file, features.size, file.items.length);
        let words = Array(WORDS).fill(0);
        let scratch = Array(RESULT_AT * 4).fill(0);

        function rate(state) {
            const inputs = features.encode(state);
            words.fill(0);
            inputs.forEach((input, i) => { words[HEADER + (i >>> 1)] |= input << (i & 1 ? 16 : 0); });
            const found = bend.scores(inputs.length, words, values, scratch);
            words = found.fst;
            values = found.snd.fst;
            scratch = found.snd.snd;
            const scores = scratch.slice(RESULT_AT, RESULT_AT + file.items.length);
            const barred = new Set(features.barred(state.owned));
            const high = Math.max(...scores);
            const total = scores.reduce((sum, score, item) => barred.has(item) ? sum : sum + Math.exp(score - high), 0);
            return new Map(file.items.map((id, item) => [id, scores[item] - high - Math.log(total)]));
        }

        function pick(options) {
            const whole = score => Math.max(0, Math.round((score + SCORE_ZERO) * SCORE_STEPS));
            const list = options.reduceRight((tail, option) => ({ $: "Con", head: { $: "Option", ...option, score: whole(option.score) }, tail }), { $: "Nil" });
            const choice = bend.pick(list);
            return choice.$ === "Nothing" ? null : choice.option.item;
        }

        const heroRows = new Map(file.heroes.map((id, row) => [id, row]));
        const itemRows = new Map(file.items.map((id, row) => [id, row]));

        function edge(hero, item) {
            if (!heroRows.has(hero)) throw new Error(`unknown hero \`${hero}\``);
            const [row, column] = [heroRows.get(hero), itemRows.get(item)];
            return { points: file.gains[row][column] / 100, share: file.shares[row][column] / 100 };
        }

        const sale = (hero, item) => {
            if (!heroRows.has(hero)) throw new Error(`unknown hero \`${hero}\``);
            return file.sales[heroRows.get(hero)][itemRows.get(item)] / 100;
        };

        return { rate, pick, edge, sale };
    }

    return { create, rows, DIGITS };
})();

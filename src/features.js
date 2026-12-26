"use strict";
const Features = (() => {
    const LEVELS = 5;
    const ABILITIES = 4;
    const SIDE_STEPS = 8;

    const inShop = item => item.shopable && item.disabled !== true && item.item_tier >= 1 && item.item_tier <= 4;
    const ascending = (a, b) => a - b;

    function vocabulary({ heroes, items }) {
        const byName = new Map(items.map(item => [item.class_name, item]));
        const partsOf = item => (item.component_items ?? []).flatMap(name => {
            const part = byName.get(name);
            if (part === undefined) throw new Error(`unknown component \`${name}\``);
            return [part.id, ...partsOf(part)];
        });
        const shop = items.filter(inShop);
        return {
            heroes: heroes.map(({ id }) => id).sort(ascending),
            items: shop.map(({ id }) => id).sort(ascending),
            parts: Object.fromEntries(shop.map(item => [item.id, partsOf(item)]))
        };
    }

    function create({ heroes, items, parts }) {
        const heroAt = new Map(heroes.map((id, index) => [id, index]));
        const itemAt = new Map(items.map((id, index) => [id, index]));
        const groups = [];
        let size = 0;
        const group = (length, describe) => {
            const from = size;
            groups.push({ from, length, describe });
            size += length;
            return from;
        };
        const at = {
            always: group(1, () => "always"),
            hero: group(heroes.length, n => `hero ${heroes[n]}`),
            ally: group(heroes.length, n => `ally ${heroes[n]}`),
            enemy: group(heroes.length, n => `enemy ${heroes[n]}`),
            owned: group(items.length, n => `owned ${items[n]}`),
            allyItem: group(items.length, n => `ally item ${items[n]}`),
            enemyItem: group(items.length, n => `enemy item ${items[n]}`),
            ability: group(ABILITIES * LEVELS, n => `ability ${Math.floor(n / LEVELS) + 1} level ${n % LEVELS}`),
            minute: group(45, n => `minute ${n}`),
            worth: group(48, n => `worth ${n}`),
            souls: group(32, n => `souls ${n}`),
            lead: group(SIDE_STEPS * 2 + 1, n => `lead ${n - SIDE_STEPS}`),
            standing: group(SIDE_STEPS * 2 + 1, n => `standing ${n - SIDE_STEPS}`)
        };
        const step = (name, value) => {
            const { from, length } = groups.find(({ from }) => from === at[name]);
            return from + Math.max(0, Math.min(length - 1, Math.floor(value)));
        };
        const known = (from, index, ids) => ids.filter(id => index.has(id)).map(id => from + index.get(id));

        function encode(state) {
            if (!heroAt.has(state.hero)) throw new Error(`unknown hero \`${state.hero}\``);
            return [...new Set([
                at.always,
                at.hero + heroAt.get(state.hero),
                ...known(at.ally, heroAt, state.allies),
                ...known(at.enemy, heroAt, state.enemies),
                ...known(at.owned, itemAt, state.owned),
                ...known(at.allyItem, itemAt, state.allyItems),
                ...known(at.enemyItem, itemAt, state.enemyItems),
                ...state.abilities.map((level, slot) => at.ability + slot * LEVELS + Math.min(LEVELS - 1, level)),
                step("minute", state.time / 60),
                step("worth", state.worth / 1000),
                step("souls", state.souls / 200),
                step("lead", Math.round(state.lead * 40) + SIDE_STEPS),
                step("standing", Math.round(state.standing * 20) + SIDE_STEPS)
            ])].sort(ascending);
        }

        const barred = owned => [...new Set(owned.flatMap(id => [id, ...(parts[id] ?? [])]))].filter(id => itemAt.has(id)).map(id => itemAt.get(id)).sort(ascending);

        function describe(index) {
            const found = groups.find(({ from, length }) => index >= from && index < from + length);
            if (found === undefined) throw new Error(`unknown input \`${index}\``);
            return found.describe(index - found.from);
        }

        return { size, encode, barred, describe, indexOf: id => itemAt.get(id) };
    }

    return { vocabulary, create };
})();

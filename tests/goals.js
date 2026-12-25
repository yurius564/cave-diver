/** The goals of the rules, from games of bench.js: node tests/goals.js <a.jsonl> [b.jsonl ...] */
const fs = require('fs');
const games = process.argv.slice(2).flatMap(file => fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line)));
const sorted = list => list.toSorted((a, b) => a - b);
const at = (list, part) => sorted(list)[Math.min(list.length - 1, Math.floor(list.length * part))];
const sum = list => list.reduce((all, one) => all + one, 0);
const percent = part => `${Math.round(part * 100)}%`.padStart(4);

/** Dives until the core; a game that never got there counts as more than any that did. */
const divesOf = game => (game.end === 'won' ? game.dives : Infinity);

function show(bot, list) {
    const won = list.filter(({ end }) => end === 'won');
    const lengths = list.flatMap(game => game.lengths);
    const dives = sum(list.map(game => game.dives));
    const bought = list.map(game => new Set(game.bought.map(one => one.dives)).size / game.dives);
    const first = list.map(game => game.bought[0]?.dives ?? 99);
    console.log([
        bot.padEnd(8), `${won.length}/${list.length}`.padStart(6),
        `dives ${at(list.map(divesOf), 0.5)} (${at(list.map(divesOf), 0.1)}-${at(list.map(divesOf), 0.9)})`.padEnd(24),
        `minutes ${won.length ? Math.round(at(won.map(({ clock }) => clock), 0.5) / 60) : '-'}`.padEnd(12),
        `a dive ${(at(lengths, 0.5) / 60).toFixed(1)}, 1 in 10 over ${(at(lengths, 0.9) / 60).toFixed(1)}`.padEnd(32),
        `faint ${percent(sum(list.map(game => game.faints)) / dives)}`,
        `buys in ${percent(at(bought, 0.5))}, first ${at(first, 0.5)}`
    ].join('  '));
}

function showHurts(bot, list) {
    const all = {};
    const met = {};
    for(const game of list) {
        for(const [kind, count] of Object.entries(game.hurts)) all[kind] = (all[kind] ?? 0) + count;
        for(const [kind, count] of Object.entries(game.met)) met[kind] = (met[kind] ?? 0) + count;
    }
    const total = sum(Object.values(all));
    const dives = sum(list.map(game => game.dives));
    const parts = Object.entries(all).toSorted((a, b) => b[1] - a[1]).map(([kind, count]) => `${kind}${percent(count / total)}`);
    console.log(`hearts lost by ${bot}: ${(total / dives).toFixed(1)} a dive:`, parts.join(', '));
    console.log('  met in a dive:', Object.entries(met).map(([kind, count]) => `${kind} ${(count / dives).toFixed(1)}`).join(', '));
}

const bots = [...new Set(games.map(({ bot }) => bot))];
for(const bot of bots) show(bot, games.filter(game => game.bot === bot));
const [main] = bots;
showHurts(main, games.filter(({ bot }) => bot === main));
const steps = {};
for(const { bought } of games.filter(({ bot }) => bot === main)) {
    const levels = {};
    for(const { name, dives } of bought) {
        levels[name] = (levels[name] ?? 0) + 1;
        const key = `${name}${levels[name]}`;
        (steps[key] ??= []).push(dives);
    }
}
const line = Object.entries(steps).toSorted((a, b) => at(a[1], 0.5) - at(b[1], 0.5));
console.log('bought in dive:', line.map(([key, list]) => `${key} ${at(list, 0.5)} (${list.length})`).join(', '));

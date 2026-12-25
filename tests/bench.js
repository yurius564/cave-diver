/** Bots on the same caves: node tests/bench.js <out.jsonl> --bots thinker,full --runs 60 --seed 200000 --jobs 6
 *  One line for each game; tests/goals.js makes the table of them. Bots: thinker, careful, dearest, full, random, never,
 *  sell (thinker that sells everything), keep (thinker that sells nothing). Settings: see choice-game.js and risk.js. */
const { fork } = require('child_process');
const fs = require('fs');

// care: how often a bot misses a danger, beside the usual person
const BOTS = {
    thinker: { rule: 'thinker' },
    careful: { care: 0.5 },
    dearest: { rule: 'dearest' },
    full: { rule: 'full', isLazy: true },
    random: {},
    never: {},
    sell: { rule: 'thinker', store: 'sell' },
    keep: { rule: 'thinker', store: 'keep' }
};
const MOST_STEPS = 40000;

/** The option with the best end, each tried out to the end of the dive. */
function rankBest(game, state) {
    let best = null;
    for(const option of [null, ...game.options(state)]) {
        const copy = game.clone(state);
        game.reseed(copy);
        game.choose(copy, option);
        if(!game.over(copy)) game.play(copy);
        const worth = game.value(copy);
        if(!best || worth > best.worth) best = { option, worth };
    }
    return best.option;
}

function choiceOf(game, bot, state, random) {
    if(bot === 'careful') return rankBest(game, state);
    if(bot === 'never') return null;
    const all = game.options(state);
    if(bot === 'random') return all[Math.floor(random() * all.length)];
    return game.habits[BOTS[bot].rule](state, all);
}

function playGame(game, bot, seed) {
    const { Cave } = require('./load.js');
    const random = Cave.rng(seed * 7919);
    const state = game.start(seed, BOTS[bot]);
    state.isLazy = BOTS[bot].isLazy ?? false;
    const takes = {};
    let steps = 0;
    while(!game.over(state) && steps < MOST_STEPS) {
        steps++;
        if(!game.choosing(state)) {
            game.play(state);
            continue;
        }
        const asked = state.cave.things[state.asked.index];
        const name = asked.find ?? asked.kind;
        const option = choiceOf(game, bot, state, random);
        takes[name] ??= [0, 0];
        takes[name][0]++;
        if(option && !option.leave) takes[name][1]++;
        game.choose(state, option);
    }
    return reportOf(state, { bot, seed, steps, takes, end: game.over(state) ?? 'stuck' });
}

function reportOf(state, more) {
    const clocks = [...state.log.map(({ clock }) => clock), state.clock];
    const lengths = clocks.slice(1).map((clock, at) => Math.round(clock - clocks[at])).filter(seconds => seconds > 5);
    const { dives, earned, faints, bought, hurts, coins, gear, deepest } = state;
    return {
        ...more, dives, earned, faints, bought, hurts, coins, gear, deepest, lengths,
        met: state.risk.met,
        clock: Math.round(state.clock),
        house: state.house.counts
    };
}

function main() {
    const args = process.argv.slice(2);
    const get = (name, other) => {
        const at = args.indexOf(`--${name}`);
        return at < 0 ? other : args[at + 1];
    };
    const seed = Number(get('seed', 200000));
    const seeds = Array.from({ length: Number(get('runs', 60)) }, (none, at) => seed + at);
    const tasks = get('bots', 'thinker').split(',').flatMap(bot => seeds.map(one => ({ bot, seed: one })));
    const [out] = args;
    fs.writeFileSync(out, '');
    for(let job = 0; job < Math.min(Number(get('jobs', 6)), tasks.length); job++) {
        const child = fork(__filename, ['--child']);
        const next = () => {
            const task = tasks.shift();
            if(task) child.send(task);
            else child.disconnect();
        };
        child.on('message', result => {
            fs.appendFileSync(out, `${JSON.stringify(result)}\n`);
            next();
        });
        next();
    }
}

if(process.argv[2] === '--child') {
    const game = require('./choice-game.js');
    process.on('message', ({ bot, seed }) => process.send(playGame(game, bot, seed)));
}
else main();

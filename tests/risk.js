/** The dangers for the bots of `walker.js`: a person who sees them waits, leaps and goes on, and now and then does not
 *  notice one in time. How often a danger hurts somebody who does not notice it was measured with the body (blind.js). */
const { CELL, DANGERS, FINDS } = require('./load.js');

// one number each: how late a person answers a sign, in seconds, and the part of the dangers not noticed in time
const PEOPLE = {
    react: Number(process.env.REACT ?? 0.35),
    miss : Number(process.env.MISS ?? 0.12)
};
// hurt out of all who did not notice: measured, but whirl and floor are estimates (nobody walks there by chance)
const BLIND = { thorns: 0.71, embers: 0.66, stone: 0.3, icicle: 0.33, vent: 0.34, gust: 0.17, whirl: 0.5, floor: 0.3 };
// seconds a danger costs somebody who notices it: waiting for a stone or a calm, a careful leap
const WAIT = { thorns: 0.2, embers: 0.3, stone: 0.7, icicle: 0.7, vent: 0.45, gust: 0.5, whirl: 1, floor: 0.2 };
const FEAR = 8;                  // seconds of detour somebody takes rather than lose a heart for sure
const FULL_SIGHT = 8;            // tiles of light with which nothing is seen too late

const isOff = kind => (process.env.WITHOUT ?? '').split(',').includes(kind) || process.env.WITHOUT === 'all';

/** The dangers met on each cell: also beside and over thorns, where the leap goes. Kept with the cave. */
function dangersOf(cave) {
    if(cave.met) return cave.met;
    cave.met = new Map();
    cave.dangers.forEach((danger, index) => {
        const { kind, x, y, width, height } = danger;
        if(isOff(kind)) return;
        const isPatch = kind === 'thorns' || kind === 'embers';
        const from = isPatch ? y - 2 : y;
        for(let row = from; row < y + height; row++) {
            for(let column = x; column < x + width; column++) {
                const cell = row * cave.width + column;
                if(!cave.met.has(cell)) cave.met.set(cell, []);
                cave.met.get(cell).push(index);
            }
        }
    });
    return cave.met;
}

/** The dangers of one move, with the cells a leap passes. */
function metOn(cave, from, to) {
    const met = dangersOf(cave);
    const list = [];
    const isLeap = Math.abs(to.x - from.x) > 1;
    const side = Math.sign(to.x - from.x);
    for(let x = from.x; ; x += side) {
        const row = x === from.x ? from.y : to.y;
        for(const index of met.get(row * cave.width + x) ?? []) if(!list.includes(index)) list.push(index);
        if(x === to.x) break;
    }
    // wind matters in the air only
    const isInAir = isLeap || from.y > to.y || to.y - from.y > 1;
    return list.filter(index => cave.dangers[index].kind !== 'gust' || isInAir);
}

/** What the dangers of a move cost on the map, in bare seconds. */
function delayOf(cave, from, to) {
    return metOn(cave, from, to).reduce((sum, index) => {
        const { kind, width, height } = cave.dangers[index];
        // a danger is met on several moves of one way: each pays a part
        const parts = kind === 'thorns' || kind === 'embers' ? 1 : Math.max(1, Math.min(width, height));
        return sum + (WAIT[kind] + FEAR * PEOPLE.miss * BLIND[kind]) / parts;
    }, 0);
}

/** How well this dive sees a danger: 1 with enough light, more in the dark. */
function blurOf(dive, { at }) {
    const isLit = dive.cave.thingsNear(at.x, at.y).some(index => dive.cave.things[index].kind === 'glow');
    if(isLit) return 1;
    return Math.max(1, FULL_SIGHT / (dive.lampReach / CELL));
}

function holdOf(dive, kind) {
    if(kind === 'whirl') return dive.load.floats ? 0 : 1 - dive.valueOf('fins');
    if(kind === 'gust') return dive.load.rides ? 1 : 0;
    return 1;
}

/** Meets the dangers of a move; returns the seconds of waiting. Each is met once until somebody is away from it. */
function meetDangers(dive, from, to) {
    const { risk } = dive;
    if(risk.dive !== dive.dives) Object.assign(risk, { dive: dive.dives, spent: new Set(), helmet: 0, close: new Set() });
    const met = metOn(dive.cave, from, to);
    let seconds = 0;
    for(const index of met) {
        const danger = dive.cave.dangers[index];
        if(risk.close.has(index) || risk.spent.has(index)) continue;
        seconds += WAIT[danger.kind];
        if(['stone', 'icicle', 'floor'].includes(danger.kind)) risk.spent.add(index);
        risk.met[danger.kind] = (risk.met[danger.kind] ?? 0) + 1;
        if(isHit(dive, danger)) strike(dive, danger);
    }
    const around = dangersOf(dive.cave).get(to.y * dive.cave.width + to.x) ?? [];
    risk.close = new Set([...met, ...around]);
    return seconds;
}

function isHit(dive, danger) {
    const { kind } = danger;
    if(dive.isTrial) return false;
    const { risk } = dive;
    const care = risk.care ?? 1;
    // a slow answer is late when the sign is shorter
    const answer = PEOPLE.react * (0.5 + risk.random() * 1.5);
    const isLate = DANGERS[kind].warn !== undefined && answer > DANGERS[kind].warn;
    const isMissed = risk.random() < PEOPLE.miss * care * blurOf(dive, danger);
    return (isLate || isMissed) && risk.random() < BLIND[kind] * holdOf(dive, kind);
}

/** The same as `Hazards.strike`, on the map: blown somebody lies below, embers throw back. */
function strike(dive, danger) {
    const { kind } = danger;
    const { risk } = dive;
    const isFalling = kind === 'stone' || kind === 'icicle';
    if(isFalling && risk.helmet < dive.valueOf('helmet')) {
        risk.helmet++;
        return;
    }
    if(isFalling) dive.lose(({ name }) => FINDS[name].habit?.breaksAt !== undefined, 'broken');
    if(kind === 'embers') dive.lose(({ name }) => FINDS[name].habit?.melts !== undefined, 'melted');
    dive.hurt(1, kind);
}

const newRisk = (random, care) => ({ random, care, dive: -1, spent: new Set(), helmet: 0, close: new Set(), met: {} });

module.exports = { PEOPLE, BLIND, WAIT, delayOf, meetDangers, newRisk };

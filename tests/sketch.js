/** Little caves from drawings, for the tests: # rock, ~ water, H ladder, ^ thorns, the rest is open. */
const { Cave, CAVE, Diver, Dive, CELL } = require('./load.js');

const STILL = { x: 0, y: 0, jump: false, pressed: false };
const line = (letter, count) => letter.repeat(count);

/** A cave of nothing but the drawing. */
function sketch(rows) {
    const cave = Object.create(Cave.prototype);
    const letters = [...rows.join('')];
    const map = letter => Uint8Array.from(letters, one => (one === letter ? 1 : 0));
    Object.assign(cave, {
        width: rows[0].length,
        height: rows.length,
        climb: new Map(),
        cells: map('#'),
        water: map('~'),
        blocked: map('^'),
        rising: map('|'),
        dangers: []
    });
    letters.forEach((letter, cell) => { if(letter === 'H') cave.climb.set(cell, 'ladder'); });
    return cave;
}

const made = new Map();

/** A copy of the cave of a seed: every cave is made once, and no test sees what another one did to it. */
function caveOf(seed) {
    if(!made.has(seed)) made.set(seed, new Cave(seed));
    const cave = made.get(seed);
    const copy = Object.assign(Object.create(Cave.prototype), cave, { near: null, moves: null });
    for(const name of ['cells', 'water', 'blocked', 'rising']) copy[name] = cave[name].slice();
    for(const name of ['things', 'dangers', 'hollows', 'sealed']) copy[name] = [...cave[name]];
    copy.climb = new Map(cave.climb);
    return copy;
}

const diveOf = seed => new Dive(seed, caveOf(seed));

/** A dive in a drawn cave, some way below the grass, with nothing in it but these dangers (places as in the drawing). */
function diveIn(rows, x, y, { dangers = [], layer = 0 } = {}) {
    const dive = diveOf(3);
    const { cave } = dive;
    const top = layer === 0 ? CAVE.surface + 10 : Cave.layerTop(layer) + 4;
    const left = 40;
    Object.assign(cave, { things: [], near: null, dangers: [], hollows: [], moves: null });
    cave.climb.clear();
    for(const list of [cave.water, cave.blocked, cave.rising]) list.fill(0);
    rows.forEach((row, down) => [...row].forEach((letter, right) => {
        const cell = (top + down) * cave.width + left + right;
        cave.cells[cell] = letter === '#' ? 1 : 0;
        cave.water[cell] = letter === '~' ? 1 : 0;
        cave.rising[cell] = letter === '|' ? 1 : 0;
        if(letter === 'H') cave.climb.set(cell, 'ladder');
    }));
    cave.dangers = dangers.map(danger => moved(danger, left, top, cave.width));
    dive.look = () => {};
    dive.putDiver({ x: left + x, y: top + y });
    dive.hazards = new dive.hazards.constructor(dive);
    dive.isUnder = true;
    dive.left = left;
    dive.top = top;
    return dive;
}

/** A danger of the drawing at its place in the cave. hollow: { x, y, width, height } of the drawing. */
function moved(danger, left, top, width) {
    const { x, y, hollow } = danger;
    const at = danger.at ?? { x, y: y + (danger.height ?? 1) - 1 };
    const cells = [];
    for(let row = 0; hollow && row < 2; row++) {
        for(let column = 0; column < danger.width; column++) cells.push((top + y + 1 + row) * width + left + x + column);
    }
    return {
        width: 1, height: 1, offset: 0, ...danger,
        x: x + left,
        y: y + top,
        at: { x: at.x + left, y: at.y + top },
        ...(hollow ? { hollow: { kind: 'floor', cells } } : {})
    };
}

/** Plays keys on a whole dive and gathers its events. keys: an object, or a function of the second. */
function play(dive, seconds, keys) {
    const events = [];
    for(let step = 0; step < Math.round(seconds * 60); step++) {
        dive.update(1 / 60, typeof keys === 'function' ? keys(step / 60, dive) : keys);
        events.push(...dive.events.splice(0));
    }
    return events;
}

const standing = (cave, x, y) => new Diver(cave, (x + 0.5) * CELL, (y + 1) * CELL);

module.exports = { STILL, line, sketch, caveOf, diveOf, diveIn, play, standing };

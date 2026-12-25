/** How often does each danger hurt somebody who does not notice it? A walker with late fingers (hands.js) goes along
 *  ways that lead through a danger and does nothing about it. node tests/blind.js <seed> [late] */
const { Cave, CELL, DANGERS, DangerPlacer, Dive } = require('./load.js');
const { waysOf, cellOf, pathBy, loadOf } = require('./walker.js');
const { Hands } = require('./hands.js');

const STEP = 1 / 60;
const TRIES = 4;                 // ways through each danger
const FAR = 9;                   // tiles from the danger to both ends of a way
const PATIENCE = 5;

const spotOf = (cave, cell) => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) });

/** The way goes through the danger, over it, or under it. */
function leadsThrough(cave, danger, path) {
    const { x, y, width, height } = danger;
    return path.some((cell, at) => {
        const to = spotOf(cave, cell);
        const from = at > 0 ? spotOf(cave, path[at - 1]) : to;
        const isRow = to.y >= y && to.y < y + height;
        const isOver = Math.max(from.x, to.x) >= x && Math.min(from.x, to.x) < x + width;
        return DangerPlacer.covers(danger, to.x, to.y) || (isRow && isOver);
    });
}

/** Places on both sides of a danger, with a way through it. */
function routesThrough(cave, danger, ways, random) {
    const { at } = danger;
    const near = [...ways.out.keys()].filter(cell => {
        const { x, y } = spotOf(cave, cell);
        const far = Math.abs(x - at.x) + Math.abs(y - at.y);
        return far >= 5 && far <= (danger.kind === 'whirl' ? FAR * 2 : FAR) && cave.isSolid(x, y + 1) && !cave.isWater(x, y);
    });
    const routes = [];
    for(let attempt = 0; attempt < 40 && routes.length < TRIES && near.length > 1; attempt++) {
        const [start, goal] = [0, 0].map(() => near[Math.floor(random() * near.length)]);
        if(start === goal) continue;
        const path = pathBy(ways.to(goal), start);
        if(!path || path.length > 40 || !leadsThrough(cave, danger, path)) continue;
        routes.push({ start: spotOf(cave, start), goal, bare: ways.to(goal).seconds[start] });
    }
    return routes;
}

/** Did this danger hurt on the way? Null when the walker got lost. */
function walkBlind(dive, danger, { start, goal, bare }, late, random) {
    const { cave } = dive;
    const hands = new Hands(cave, start, goal, late, random);
    dive.putDiver(start);
    hands.diver = dive.diver;
    dive.hurts = {};
    dive.rest();
    dive.hazards.reset();
    dive.hazards.time = random() * 10;
    // the walker moves the body itself: the dangers come before and after it
    const { update } = hands.diver;
    hands.diver.update = (dt, keys) => {
        dive.hazards.push();
        update.call(hands.diver, dt, keys);
        const fall = hands.diver.events.find(({ harm }) => harm > 0);
        if(fall) dive.fallHard(fall.harm);
        dive.hazards.update(dt);
        dive.air = dive.maxAir;
    };
    for(let now = 0; now < bare * PATIENCE + 1; now += STEP) {
        hands.update(now);
        if(dive.hurts[danger.kind] > 0) return true;
        if(hands.cell === goal) return false;
    }
    return null;
}

const seed = Number(process.argv[2] ?? 1);
const late = Number(process.argv[3] ?? 0.12);
const dive = new Dive(seed);
const { cave } = dive;
const random = Cave.rng(seed);
const ways = waysOf(cave, { ...loadOf([]), rides: false });
const counts = Object.fromEntries(Object.keys(DANGERS).map(kind => [kind, { hurt: 0, passed: 0, lost: 0 }]));
for(const danger of cave.dangers) {
    for(const route of routesThrough(cave, danger, ways, random)) {
        const result = walkBlind(dive, danger, route, late, random);
        const name = result === null ? 'lost' : result ? 'hurt' : 'passed';
        counts[danger.kind][name]++;
    }
}
console.log(JSON.stringify(counts));

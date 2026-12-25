/** node tests/bot.js [seeds] [first]: a bot plays with keys, as a person would. It goes down to the first vault,
 *  takes the treasure and climbs back to the camp, finding its way on the map of moves of the cave. */
const { Cave, Dive, CELL, CAVE } = require('./load.js');

const STEP = 1 / 60;
const MINUTES = 12;

/** The shortest list of places from a tile to the goal, by the moves the cave counts on. */
function pathOf(cave, from, goal, bad = new Set()) {
    return searchPath(cave, from, goal, false, bad) ?? searchPath(cave, from, goal, true, bad);
}

/** Leaps over gaps are left out at first: like a careful person, it walks and climbs where it can. */
function searchPath(cave, from, goal, canLeap, bad) {
    const start = from.y * cave.width + from.x;
    const end = goal.y * cave.width + goal.x;
    const before = new Map([[start, null]]);
    const queue = [from];
    while(queue.length > 0) {
        const spot = queue.shift();
        if(spot.y * cave.width + spot.x === end) break;
        for(const next of cave.waysFrom(spot.x, spot.y)) {
            const cell = next.y * cave.width + next.x;
            const isLeap = next.y === spot.y && Math.abs(next.x - spot.x) > 1;
            const move = `${spot.y * cave.width + spot.x}>${cell}`;
            if(before.has(cell) || (isLeap && !canLeap) || bad.has(move)) continue;
            before.set(cell, spot.y * cave.width + spot.x);
            queue.push(next);
        }
    }
    if(!before.has(end)) return null;
    const path = [];
    for(let cell = end; cell !== null; cell = before.get(cell)) {
        path.unshift({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
    }
    return path;
}

class Bot {
    constructor(dive) {
        this.dive = dive;
        this.sinceJump = 99;
        this.backing = 0;
        this.bad = new Set();            // moves that went wrong once: tried no more
        this.move = null;
        this.path = null;
        this.at = null;
    }

    /** The keys for this moment, on the way to the goal. */
    keys(goal) {
        const { diver, cave } = this.dive;
        const tile = diver.tile;
        const cell = tile.y * cave.width + tile.x;
        const isSettled = diver.state !== 'air' && cave.isPlace(tile.x, tile.y);
        if(isSettled && cell !== this.at) {
            this.at = cell;
            this.path = pathOf(cave, tile, goal, this.bad);
            this.move = this.path?.[1] ? `${cell}>${this.path[1].y * cave.width + this.path[1].x}` : null;
        }
        this.sinceJump++;
        const next = this.path?.[1];
        if(!next) return { x: 0, y: 0, jump: false, pressed: false };
        return this.toward(tile, next);
    }

    toward(tile, next) {
        const { diver, cave } = this.dive;
        const goalX = (next.x + 0.5) * CELL;
        const dx = goalX - diver.x;
        const x = Math.abs(dx) > 1.5 ? Math.sign(dx) : 0;
        const rise = tile.y - next.y;
        if(diver.state === 'climb') {
            if(rise !== 0 && next.x === tile.x) return this.press(0, rise > 0 ? -1 : 1, false);
            // up and aside: climb as high as the climb goes, then jump off it
            const goesHigher = cave.climbAt(tile.x, tile.y - 1) !== null;
            if(rise > 0 && goesHigher) return this.press(0, -1, false);
            const goesLower = cave.climbAt(tile.x, tile.y + 1) !== null;
            if(rise < 0 && goesLower) return this.press(0, 1, false);
            return this.press(x, 0, rise > 0);
        }
        if(diver.state === 'swim') {
            const sink = rise < 0 ? 1 : 0;
            return this.press(x, rise > 0 ? -1 : sink, rise > 0);
        }
        const isClimbNext = cave.climbAt(next.x, next.y) !== null && next.x === tile.x;
        if(isClimbNext && rise !== 0) return this.press(0, rise > 0 ? -1 : 1, false);
        const isFar = Math.abs(next.x - tile.x) > 1 && rise === 0;
        if(isFar) return this.leap(tile, Math.sign(next.x - tile.x));
        return this.press(x, 0, rise > 0);
    }

    /** A fall that hurt: that move is not tried again. */
    learn() {
        if(this.move) this.bad.add(this.move);
        this.at = null;
    }

    /** Over a gap: back up a little, run, and jump from the edge. */
    leap(tile, side) {
        const { diver } = this.dive;
        if(this.backing > 0) {
            this.backing--;
            return this.press(-side, 0, false);
        }
        const { cave } = this.dive;
        const isFast = Math.sign(diver.vx) === side && Math.abs(diver.vx) > 65;
        const behind = tile.x - side;
        const hasRoom = cave.isSolid(behind, tile.y + 1) && !cave.isSolid(behind, tile.y);
        if(!isFast && hasRoom && diver.state === 'stand' && Math.abs(diver.vx) < 5) {
            this.backing = 14;
            return this.press(-side, 0, false);
        }
        const edge = (tile.x + (side > 0 ? 1 : 0)) * CELL;
        const isAtEdge = Math.abs(diver.x - edge) < 4;
        const isReady = isFast || !hasRoom;
        return this.press(side, 0, isReady && isAtEdge);
    }

    press(x, y, wantsJump) {
        const pressed = wantsJump && this.sinceJump > 12 && this.dive.diver.state !== 'air';
        if(pressed) this.sinceJump = 0;
        return { x, y, jump: wantsJump, pressed };
    }
}

function play(seed) {
    const dive = new Dive(seed);
    dive.gear.tank = 3;
    dive.rest();
    const bot = new Bot(dive);
    const isFirst = ({ kind, treasure }) => kind === 'treasure' && treasure === 0;
    const vault = dive.cave.things.find(isFirst);
    const home = dive.home;
    let faints = 0;
    for(let step = 0; step < MINUTES * 60 * 60; step++) {
        // after a faint the treasure is back in its vault: go and get it again
        const goal = dive.carried.length > 0 ? home : vault;
        dive.update(STEP, bot.keys(goal));
        for(const { type, harm } of dive.events.splice(0)) {
            if(harm > 0) bot.learn();
            if(type === 'faint') faints++;
        }
        const seconds = Math.round(step * STEP);
        if(dive.museum.length > 0) return { seed, isBack: true, seconds, faints };
    }
    const { x, y } = dive.diver.tile;
    return { seed, isBack: false, at: `${x},${y}`, carried: dive.carried.length, faints };
}

const seeds = Number(process.argv[2] ?? 8);
const first = Number(process.argv[3] ?? 1);
const results = [];
for(let seed = first; seed < first + seeds; seed++) results.push(play(seed * 6007));
for(const result of results) console.log(JSON.stringify(result));
const back = results.filter(({ isBack }) => isBack).length;
console.log(`${back} of ${results.length} dives came back with the treasure`);
process.exitCode = back === results.length ? 0 : 1;

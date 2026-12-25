/** How much longer does a real body take than the map of moves says? A walker plays keys on `Diver` along the paths
 *  of the map, with late fingers, and is timed against the bare moves. Only time on the move counts: rest costs little.
 *  node tests/hands.js <seed> [routes] [late]: late = most seconds a finger comes late */
const { Cave, CAVE, Diver, CELL } = require('./load.js');
const { waysOf, cellOf, pathBy, loadOf } = require('./walker.js');

const STEP = 1 / 60;
const PATIENCE = 6;              // times the bare time, then the route counts as not found
const AGAIN = 0.3;               // seconds before a jump is pressed a second time
const SETTLED = 1.5;             // pixels from the middle of a tile

/** Plays keys toward the next place of a path. */
class Hands {
    constructor(cave, start, goal, late, random) {
        this.cave = cave;
        this.random = random;
        this.late = late;
        this.diver = new Diver(cave, (start.x + 0.5) * CELL, (start.y + 1) * CELL);
        this.toGoal = waysOf(cave, loadOf([])).to(goal);
        this.waiting = [];               // keys on their way to the finger
        this.held = { x: 0, y: 0, jump: false };
        this.last = '';
        this.sinceJump = 9;
        this.onFeet = 0;
        this.wasHeld = false;
        this.place = null;
        this.sinceMove = 0;
        this.wander = 0;
    }

    get cell() {
        return cellOf(this.cave, this.diver.tile);
    }

    /** What a person who knows the way wants to press now. */
    wish() {
        const { diver, cave } = this;
        const { x, y } = diver.tile;
        if(diver.state === 'air') return this.steer();
        const next = this.toGoal.before[this.cell];
        if(next < 0) return this.held;
        this.next = { x: next % cave.width, y: Math.floor(next / cave.width) };
        this.from = { x, y };
        const side = Math.sign(this.next.x - x);
        const rise = y - this.next.y;
        const off = (x + 0.5) * CELL - diver.x;
        if(side === 0) return this.along(rise, off);
        if(diver.state === 'climb') {
            // a jump off a ladder is low: climb to the height of the goal first
            const goesOn = rise > 0 && cave.climbAt(x, y - 1) !== null;
            const isOff = rise > 0 || Math.abs(this.next.x - x) > 1;
            return goesOn ? { x: 0, y: -1, jump: false } : { x: side, y: 0, jump: isOff };
        }
        if(diver.state === 'swim') return { x: side, y: -Math.sign(rise), jump: rise > 0 };
        const isLeap = Math.abs(this.next.x - x) > 1;
        const isAtEdge = off * side < 0;
        return { x: side, y: 0, jump: rise > 0 || (isLeap && isAtEdge) };
    }

    /** Up or down a ladder, or through water: get under it first. */
    along(rise, off) {
        const { diver, cave } = this;
        const { x, y } = diver.tile;
        const isFree = diver.state === 'stand';
        const hold = diver.holdAt(rise > 0 ? 0 : 8);
        const canHold = hold !== null && !diver.isBlocked(hold.x, diver.y);
        if(isFree && !canHold && Math.abs(off) > SETTLED) return { x: Math.sign(off), y: 0, jump: false };
        const isBelowClimb = rise > 0 && cave.climbAt(x, y) === null;
        return { x: 0, y: -Math.sign(rise), jump: isBelowClimb };
    }

    /** In the air: over the middle of the place it wants to land on. */
    steer() {
        if(!this.next) return { x: 0, y: 0, jump: false };
        const goal = (this.next.x + 0.5) * CELL;
        const off = goal - this.diver.x;
        const isOnClimb = this.cave.climbAt(this.next.x, this.next.y) !== null;
        const canGrab = isOnClimb && Math.abs(off) < 4;
        const isRising = this.next.y < this.from.y;
        const x = Math.abs(off) > SETTLED ? Math.sign(off) : 0;
        return { x, y: canGrab ? -1 : 0, jump: isRising || this.held.jump };
    }

    /** The finger is late by a different time for every change. */
    press(now) {
        const wish = this.wish();
        const name = `${wish.x},${wish.y},${wish.jump}`;
        if(name !== this.last) {
            this.last = name;
            this.waiting.push({ at: now + this.random() * this.late, wish });
        }
        while(this.waiting.length > 0 && this.waiting[0].at <= now) this.held = this.waiting.shift().wish;
    }

    /** One step of time; true when it moved. */
    update(now) {
        this.press(now);
        this.sinceJump += STEP;
        this.onFeet = this.diver.state === 'air' ? 0 : this.onFeet + STEP;
        // one press for each jump; when nothing came of it, again after a moment
        const isNew = this.held.jump && !this.wasHeld;
        const canPress = isNew || (this.held.jump && this.onFeet > AGAIN && this.sinceJump > AGAIN);
        this.wasHeld = this.held.jump;
        if(canPress) this.sinceJump = 0;
        const keys = this.unstick({ ...this.held, pressed: canPress });
        this.diver.update(STEP, keys);
        this.diver.events.length = 0;
        return this.diver.isMoving;
    }

    /** At the same place for a second: a few steps any way, then again. */
    unstick(keys) {
        this.sinceMove = this.cell === this.place ? this.sinceMove + STEP : 0;
        this.place = this.cell;
        if(this.sinceMove > 1.2) {
            this.wander = 0.35;
            this.side = this.random() < 0.5 ? -1 : 1;
            this.sinceMove = 0;
        }
        this.wander -= STEP;
        if(this.wander <= 0) return keys;
        return { x: this.side, y: 0, jump: true, pressed: keys.pressed };
    }
}

/** Seconds on the move and at rest for one route, or null when it gives up. */
function walk(cave, start, goal, bare, late, random) {
    const hands = new Hands(cave, start, goal, late, random);
    let moving = 0;
    let resting = 0;
    for(let now = 0; now < bare * PATIENCE; now += STEP) {
        if(hands.update(now)) moving += STEP;
        else resting += STEP;
        if(hands.cell === goal) return { moving, resting };
    }
    const { x, y } = hands.diver.tile;
    return { isLost: true, at: { x, y }, next: hands.next, state: hands.diver.state };
}

/** Ways between any two places, 5 to 15 bare seconds long. */
function routesOf(cave, count, random) {
    const cells = [...cave.goodPlaces()].filter(cell => {
        const spot = { x: cell % cave.width, y: Math.floor(cell / cave.width) };
        return spot.y > CAVE.surface + 2 && cave.isSolid(spot.x, spot.y + 1) && !cave.isWater(spot.x, spot.y);
    });
    const ways = waysOf(cave, loadOf([]));
    const routes = [];
    while(routes.length < count) {
        const goal = cells[Math.floor(random() * cells.length)];
        const { seconds } = ways.spread(ways.back, goal);
        const near = cells.filter(cell => seconds[cell] > 5 && seconds[cell] < 15);
        if(near.length === 0) continue;
        const cell = near[Math.floor(random() * near.length)];
        const start = { x: cell % cave.width, y: Math.floor(cell / cave.width) };
        const path = pathBy(ways.to(goal), cell);
        routes.push({ start, goal, bare: seconds[cell], moves: path.length });
    }
    return routes;
}

if(require.main === module) {
    const seed = Number(process.argv[2] ?? 1);
    const count = Number(process.argv[3] ?? 30);
    const late = Number(process.argv[4] ?? 0.12);
    const cave = new Cave(seed);
    const random = Cave.rng(seed);
    const results = routesOf(cave, count, random).map(({ start, goal, bare }) => {
        return { bare, ...walk(cave, start, goal, bare, late, random) };
    });
    console.log(JSON.stringify({ seed, late, results }));
}
module.exports = { Hands, walk, routesOf };

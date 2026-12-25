/** Walks a dive over the map of moves (`Cave.waysFrom`), with the measured time of each move, and lets the rules of
 *  `Dive` do the rest: air, ice, fires, dives. The hands are left out, so bots that use it are judged by their choices. */
const { Cave, CELL, AIR_USE, REST_MELT, FIRE, FINDS, HELPS, MOVES, WIND, loadOf } = require('./load.js');
const { delayOf, meetDangers } = require('./risk.js');

// seconds of each move, measured with the real body (rules.test.js checks them)
const TIME = { walk: 0.108, climb: 0.154, swim: 0.143, jump: 0.45, leap: 0.72, out: 0.7, edge: 0.15, fall: 0.065 };
const SLIDE = 1.15;              // times as long on ice, for steps that slip: a guess
const NO_GEAR = { fins: 0, suit: 0 };
const NONE = -1;

// what a person adds to the bare moves. detour: times as long on the move, for wrong turns and missed jumps;
// pause: seconds at rest for each bare second, to look and to think. hands.js and lamp.js estimate the first
const PERSON = {
    detour: Number(process.env.DETOUR ?? 1.6),
    pause:  Number(process.env.PAUSE ?? 0.9)
};

// seconds of melting for each bare second
const MELT_TIME = PERSON.detour + PERSON.pause * REST_MELT;

/** Seconds of one move between two places, for a swimmer with these fins. */
function secondsOf(cave, from, to, fins = 0) {
    const cell = from.y * cave.width + from.x;
    const isRise = from.x === to.x && cave.rising?.[cell] === 1 && cave.climbAt(from.x, from.y) === null;
    if(isRise) return CELL / (to.y < from.y ? WIND.lift : WIND.down);
    const isSwim = cave.isWater(from.x, from.y) && cave.isWater(to.x, to.y);
    const bare = bareSeconds(cave, from, to);
    if(isSwim) return bare / (1 + fins);
    return Cave.layerAt(from.y).grip ? bare * SLIDE : bare;
}

function bareSeconds(cave, from, to) {
    const rise = from.y - to.y;
    const far = Math.abs(to.x - from.x);
    const isWet = cave.isWater(from.x, from.y);
    if(far > 1) return TIME.leap;
    if(far === 0) return isWet ? TIME.swim : TIME.climb;
    if(rise > 0) return isWet && !cave.isWater(to.x, to.y) ? TIME.out : TIME.jump;
    if(rise === 0) return isWet ? TIME.swim : TIME.walk;
    return TIME.edge - rise * TIME.fall;
}

/** Cells by cost, the lowest first. */
class Heap {
    constructor() {
        this.cells = [];
        this.costs = [];
    }

    get size() {
        return this.cells.length;
    }

    push(cell, cost) {
        let at = this.cells.length;
        while(at > 0) {
            const parent = Math.floor((at - 1) / 2);
            if(this.costs[parent] <= cost) break;
            this.cells[at] = this.cells[parent];
            this.costs[at] = this.costs[parent];
            at = parent;
        }
        this.cells[at] = cell;
        this.costs[at] = cost;
    }

    pop() {
        const top = this.cells[0];
        const cell = this.cells.pop();
        const cost = this.costs.pop();
        if(this.cells.length > 0) this.sinkFromTop(cell, cost);
        return top;
    }

    sinkFromTop(cell, cost) {
        const count = this.cells.length;
        let at = 0;
        while(at * 2 + 1 < count) {
            let child = at * 2 + 1;
            if(child + 1 < count && this.costs[child + 1] < this.costs[child]) child++;
            if(this.costs[child] >= cost) break;
            this.cells[at] = this.cells[child];
            this.costs[at] = this.costs[child];
            at = child;
        }
        this.cells[at] = cell;
        this.costs[at] = cost;
    }
}

/** The moves of one cave for one kind of load, there and back. */
class Ways {
    constructor(cave, load, gear = NO_GEAR) {
        this.cave = cave;
        this.gear = gear;
        this.out = new Map();
        this.back = new Map();
        this.kept = new Map();
        for(const cell of cave.allPlaces(load)) this.addMoves(cell, load);
    }

    addMoves(cell, load) {
        const { width } = this.cave;
        const from = { x: cell % width, y: Math.floor(cell / width) };
        const moves = this.cave.waysFrom(from.x, from.y, load).map(to => {
            const seconds = secondsOf(this.cave, from, to, this.gear.fins) + delayOf(this.cave, from, to);
            const isKept = this.cave.isWater(to.x, to.y) || Cave.layerAt(to.y).isCold;
            const dry = isKept ? 0 : seconds;
            return { cell: to.y * width + to.x, seconds, air: seconds * this.airAt(to), dry: dry * MELT_TIME };
        });
        this.out.set(cell, moves);
        for(const move of moves) {
            if(!this.back.has(move.cell)) this.back.set(move.cell, []);
            this.back.get(move.cell).push({ ...move, cell });
        }
    }

    /** Air for each bare second there, before what the pack adds. On the grass it costs next to nothing. */
    airAt({ x, y }) {
        const { move, rest } = this.cave.isWater(x, y) ? AIR_USE.water : AIR_USE.cave;
        const isOutside = y < 14;
        const use = move * PERSON.detour + rest * PERSON.pause;
        const { air, isHarsh } = Cave.layerAt(y);
        const factor = isHarsh ? 1 + (air - 1) * (1 - this.gear.suit) : air;
        return isOutside ? 0.01 : use * factor;
    }

    /** The cheapest ways in air: cost, seconds and dry seconds of every cell, and the cell before it.
     *  Goes no further than the limit of seconds. */
    spread(moves, start, limit = Infinity) {
        const size = this.cave.width * this.cave.height;
        const known = limit < Infinity ? this.scratch(size) : Ways.arrays(size);
        const { cost, seconds, dry, before, done } = known;
        cost.fill(Infinity);
        before.fill(NONE);
        done.fill(0);
        const heap = new Heap();
        cost[start] = 0;
        seconds[start] = 0;
        dry[start] = 0;
        heap.push(start, 0);
        while(heap.size > 0) {
            const cell = heap.pop();
            if(done[cell]) continue;
            done[cell] = 1;
            if(seconds[cell] > limit) continue;
            for(const move of moves.get(cell) ?? []) {
                const next = cost[cell] + move.air;
                if(done[move.cell] || next >= cost[move.cell]) continue;
                cost[move.cell] = next;
                seconds[move.cell] = seconds[cell] + move.seconds;
                dry[move.cell] = dry[cell] + move.dry;
                before[move.cell] = cell;
                heap.push(move.cell, next);
            }
        }
        return known;
    }

    static arrays(size) {
        return {
            cost: new Float32Array(size),
            seconds: new Float32Array(size),
            dry: new Float32Array(size),
            before: new Int32Array(size),
            done: new Uint8Array(size)
        };
    }

    /** For short looks around that nobody keeps: the same arrays each time. */
    scratch(size) {
        Ways.shared ??= Ways.arrays(size);
        return Ways.shared;
    }

    from(cell, limit) {
        return this.spread(this.out, cell, limit);
    }

    /** From every cell to this one; `before` is the next cell on the way. Kept, for goals that stay. */
    to(cell) {
        if(!this.kept.has(cell)) this.kept.set(cell, this.spread(this.back, cell));
        return this.kept.get(cell);
    }
}

let keptCave = null;                 // bots play one cave after the other: only the last one is kept
const keptWays = new Map();
const MOST_WAYS = 14;                // kinds of load and gear at once: each takes some memory

/** gear: { fins, suit } as parts, see gear.js */
function waysOf(cave, load, gear = NO_GEAR) {
    if(keptCave !== cave) {
        keptWays.clear();
        keptCave = cave;
    }
    const doors = cave.opened ?? 0;
    const key = [load.up, load.safeFall, load.sinks, load.floats, load.rides, gear.fins, gear.suit, doors].join();
    if(!keptWays.has(key)) {
        if(keptWays.size >= MOST_WAYS) keptWays.delete(keptWays.keys().next().value);
        keptWays.set(key, new Ways(cave, load, gear));
    }
    return keptWays.get(key);
}

const gearOf = dive => ({ fins: dive.valueOf('fins'), suit: dive.valueOf('suit') });

/** The moves of somebody with this load and the gear of the dive. */
const waysFor = (dive, load = dive.load) => waysOf(dive.cave, load, gearOf(dive));

const cellOf = (cave, { x, y }) => y * cave.width + x;
const cellHere = dive => cellOf(dive.cave, dive.diver.tile);

/** The cells on the way from one place to a goal, by a spread of `Ways.to(goal)`. Null when the load bars it. */
function pathBy(toGoal, cell) {
    if(toGoal.cost[cell] === Infinity) return null;
    const path = [];
    for(let at = toGoal.before[cell]; at !== NONE; at = toGoal.before[at]) path.push(at);
    return path;
}

const BEAM = 8;                      // ways kept in each round of the plan
const ROUNDS = 20;                   // fires on one way, at most

/** Can a goal be reached with this much air, and by which fires? Goes straight there when the air is enough; with
 *  `isGreedy` it looks for the way that leaves the most air instead.
 *  trip: { cell, air, given, load } */
function planTo(dive, goal, trip, isGreedy = false) {
    const ways = waysFor(dive, trip.load);
    const rate = trip.load.air;
    const toGoal = ways.to(goal);
    const first = { ...trip, fires: [], spare: trip.air - toGoal.cost[trip.cell] * rate };
    let best = first;
    let states = [first];
    for(let round = 0; round < ROUNDS && (isGreedy || best.spare <= 0); round++) {
        states = states.flatMap(state => nextFires(dive, state, { ways, toGoal, rate, fires: trip.load.fires }));
        states = bestOfEach(states);
        if(states.length === 0) break;
        if(states[0].spare > best.spare) best = states[0];
    }
    return { isFine: best.spare > 0, air: best.spare, fires: best.fires, given: best.given, cell: goal };
}

/** The best plans, one for each fire they end at: the same fires in another order are no other plan. */
function bestOfEach(states) {
    const best = new Map();
    for(const state of states) {
        if(!(best.get(state.cell)?.spare >= state.spare)) best.set(state.cell, state);
    }
    return [...best.values()].sort((a, b) => b.spare - a.spare).slice(0, BEAM);
}

/** Every fire that can be reached from there and still has air to give. */
function nextFires(dive, state, { ways, toGoal, rate, fires }) {
    const next = [];
    for(const { fire, index } of dive.cave.fires) {
        const share = fire.kind === 'bell' ? HELPS.bells.share : FIRE.share * fires;
        const cell = cellOf(dive.cave, fire);
        const left = state.air - ways.to(cell).cost[state.cell] * rate;
        if(!(left > 0)) continue;
        const before = state.given.get(index) ?? 0;
        const gain = Math.min(dive.maxAir * share - before, dive.maxAir - left);
        if(gain <= 1) continue;
        const air = left + gain;
        const given = new Map(state.given).set(index, before + gain);
        next.push({ cell, air, given, fires: [...state.fires, index], spare: air - toGoal.cost[cell] * rate });
    }
    return next;
}

/** One move, with everything the rules make of the time it takes: dangers, on the move, then at rest. */
function step(dive, cell) {
    const { width } = dive.cave;
    const to = { x: cell % width, y: Math.floor(cell / width) };
    const from = dive.diver.tile;
    const seconds = secondsOf(dive.cave, from, to, dive.valueOf('fins')) + meetDangers(dive, from, to);
    dive.diver.x = (to.x + 0.5) * CELL;
    dive.diver.y = (to.y + 1) * CELL;
    dive.clock += seconds * (PERSON.detour + PERSON.pause);
    const { dives } = dive;
    dive.diver.isMoving = true;
    dive.pass(seconds * PERSON.detour);
    if(dive.dives !== dives || dive.depth < 2 || PERSON.pause === 0) return;
    dive.diver.isMoving = false;
    dive.pass(seconds * PERSON.pause);
}

module.exports = { TIME, PERSON, secondsOf, waysOf, waysFor, cellOf, cellHere, pathBy, planTo, step, FINDS, MOVES, loadOf };

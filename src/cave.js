/** Makes the cavern from a seed: halls joined by galleries and drops, lakes, and ladders and ropes wherever you could
 *  not get back otherwise. Every open place can be reached from the mine mouth and left again. */

const CAVE = { width: 200, height: 372, surface: 12, halls: 128 };

/** Nine layers on the way down, each with its own rock and one small rule.
 *  hall: sizes in tiles; isBuilt: with straight walls; way: gallery radius; lakes: how many halls may fill up; basins: lakes in the floor; air: how fast it goes; lamp: its reach;
 *  isHarsh: a suit helps against its air; grip: how well the feet hold; isCold: ice does not melt;
 *  glow: part of the usual glowing caps; ores: how often each kind lies there. */
const LAYERS = [
    { name: 'roots', hall: { w: [6, 15], h: [3, 7] }, way: 2, lakes: 2, air: 1, lamp: 1, glow: 1, ores: { coal: 7, copper: 3 } },
    { name: 'lakes', hall: { w: [8, 16], h: [4, 8] }, way: 2, lakes: 4, basins: 9, air: 1, lamp: 1, glow: 1, ores: { coal: 4, copper: 7 } },
    { name: 'narrows', hall: { w: [4, 8], h: [2, 3] }, way: 1.5, lakes: 1, air: 1.1, lamp: 1, glow: 1, ores: { copper: 4, silver: 5 } },
    { name: 'drafts', hall: { w: [6, 11], h: [7, 11] }, way: 2, lakes: 1, air: 1.1, lamp: 1, glow: 1, ores: { copper: 2, silver: 7 } },
    {
        name: 'gas', hall: { w: [6, 13], h: [3, 6] }, way: 2, lakes: 2, air: 1.8, lamp: 1, glow: 1, isHarsh: true,
        ores: { silver: 5, gold: 5 }
    },
    {
        name: 'frost', hall: { w: [6, 14], h: [3, 6] }, way: 2, lakes: 3, air: 1.4, lamp: 1, glow: 0.6, isHarsh: true,
        grip: 0.25, isCold: true, ores: { gold: 6, cobalt: 4 }
    },
    { name: 'dark', hall: { w: [6, 14], h: [3, 6] }, way: 2, lakes: 2, air: 1.3, lamp: 0.6, glow: 1, ores: { gold: 4, cobalt: 6 } },
    {
        name: 'ruins', hall: { w: [6, 13], h: [3, 4] }, way: 2, lakes: 1, air: 1.2, lamp: 1, glow: 0.6, isBuilt: true,
        ores: { gold: 3, gem: 5, ruby: 1 }
    },
    {
        name: 'ember', hall: { w: [5, 12], h: [3, 6] }, way: 1.5, lakes: 1, air: 1.5, lamp: 1, glow: 0.6, isHarsh: true,
        ores: { gem: 6, ruby: 4 }
    }
];
const MOST_WATER = 700;          // cells of a lake
const BASIN = { wide: [7, 15], deep: [4, 7], usual: 2 };      // a lake in the floor of a hall, in tiles; how many
const CLIMB = 34;                // tiles of the longest ladder or rope
const LONG_CLIMB = 60;           // where no other one fits
const SMALL_PART = 60;           // places: less than that may be filled up again
const ROCK = 1;
const AIR = 0;

// how many things lie in a cave
const PLENTY = { ores: [34, 32, 36, 36, 36, 36, 36, 34, 34], caps: 150, bundles: 16 };
// where the fires of a layer are, as parts of its height and of the width of the cave
const FIRES = [{ down: 0.3, side: 0.2 }, { down: 0.3, side: 0.8 }, { down: 0.8, side: 0.5 }];
// a treasure waits in a walled room every three layers. room: inside size in tiles
const VAULT = { layers: [1, 4, 7], room: { w: 9, h: 4 }, tries: 400 };

class Cave {
    constructor(seed) {
        this.seed = seed;
        this.content = CONTENT;
        this.random = Cave.rng(seed);
        this.width = CAVE.width;
        this.height = CAVE.height;
        this.cells = new Uint8Array(this.width * this.height).fill(ROCK);
        this.water = new Uint8Array(this.width * this.height);       // 1: full of water
        this.climb = new Map();                                      // cell -> 'ladder' or 'rope'
        this.halls = [];
        this.vaults = [];
        this.blocked = new Uint8Array(this.width * this.height);     // 1: thorns or embers, nowhere to stand
        this.rising = new Uint8Array(this.width * this.height);      // 1: wind that lifts you
        this.dangers = [];
        this.hollows = [];                                           // rock that opens later: { kind, cells }
        this.shafts = [];                                            // gaps in a floor: { x, y, deep }
        this.isWorst = false;                                        // for the proof: every danger at its worst
        this.walls = new Set();                                      // cells of the vault walls
        this.rooms = new Set();                                      // open cells inside the vaults
        this.dig();
        this.smooth();
        this.openMouth();
        this.fillLakes();
        this.joinAll();
        this.features = new Features(this);
        this.features.digShafts();
        this.carveVaults();
        this.features.carve();
        this.things = [];
        this.placeThings();
    }

    static rng(seed) {
        let state = seed % 2147483646 + 1;
        return () => {
            state = state * 48271 % 2147483647;
            return state / 2147483647;
        };
    }

    int(from, to) {
        return from + Math.floor(this.random() * (to - from + 1));
    }

    //#region [Cells]
    at(x, y) {
        if(y < 0) return AIR;
        if(x < 0 || x >= this.width || y >= this.height) return ROCK;
        return this.cells[y * this.width + x];
    }

    isSolid(x, y) {
        return this.at(x, y) === ROCK;
    }

    isWater(x, y) {
        return x >= 0 && y >= 0 && x < this.width && y < this.height && this.water[y * this.width + x] === 1;
    }

    climbAt(x, y) {
        return this.climb.get(y * this.width + x) ?? null;
    }

    set(x, y, kind) {
        if(x > 1 && x < this.width - 2 && y >= 0 && y < this.height - 3) this.cells[y * this.width + x] = kind;
    }
    //#endregion

    //#region [Digging]
    dig() {
        const first = { x: Math.floor(this.width / 2), y: CAVE.surface + 9, w: 9, h: 4 };
        this.halls.push(first);
        for(let attempt = 0; attempt < 1400 && this.halls.length < CAVE.halls; attempt++) {
            const y = this.int(CAVE.surface + 12, this.height - 14);
            const { w, h } = Cave.layerAt(y).hall;
            const hall = {
                x: this.int(16, this.width - 17),
                y,
                w: this.int(w[0], w[1]),
                h: this.int(h[0], h[1])
            };
            const isFree = this.halls.every(other => {
                return Math.abs(other.x - hall.x) > other.w + hall.w - 2 || Math.abs(other.y - hall.y) > other.h + hall.h + 3;
            });
            if(isFree) this.halls.push(hall);
        }
        for(const hall of this.halls) this.digHall(hall);
        this.joinHalls();
    }

    /** An oval with a rough edge and a flatter floor. */
    digHall({ x, y, w, h }) {
        if(Cave.layerAt(y).isBuilt) {
            for(let dy = -h; dy <= h; dy++) for(let dx = -w; dx <= w; dx++) this.set(x + dx, y + dy, AIR);
            return;
        }
        for(let dy = -h; dy <= h; dy++) {
            for(let dx = -w; dx <= w; dx++) {
                const floor = dy > 0 ? dy * 1.35 : dy;
                const reach = (dx / w) ** 2 + (floor / h) ** 2;
                if(reach < 0.82 + this.random() * 0.25) this.set(x + dx, y + dy, AIR);
            }
        }
    }

    /** Every hall to the nearest one that is joined already, and some more, so there are ways around. */
    joinHalls() {
        const joined = [this.halls[0]];
        const rest = this.halls.slice(1);
        const far = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.6);
        while(rest.length > 0) {
            let best = null;
            for(const a of joined) for(const b of rest) if(!best || far(a, b) < best.far) best = { a, b, far: far(a, b) };
            this.digWay(best.a, best.b);
            joined.push(best.b);
            rest.splice(rest.indexOf(best.b), 1);
        }
        for(const a of this.halls) {
            const near = this.halls.filter(b => b !== a && far(a, b) < 44);
            if(near.length > 1 && this.random() < 0.45) this.digWay(a, near[this.int(0, near.length - 1)]);
        }
    }

    /** A gallery that wanders a bit: level stretches and steep ones take turns. */
    digWay(from, to) {
        let { x, y } = from;
        const widest = Cave.layerAt(Math.max(from.y, to.y)).way;
        const radius = this.random() < 0.4 ? widest : 1.5;
        for(let step = 0; step < 400 && (Math.abs(to.x - x) > 1 || Math.abs(to.y - y) > 1); step++) {
            const isSteep = Math.abs(to.y - y) > Math.abs(to.x - x) * (0.6 + this.random());
            const { isBuilt } = Cave.layerAt(y);
            // old galleries run straight: level first, then down
            const isDown = isBuilt ? Math.abs(to.x - x) <= 1 : isSteep;
            if(isDown) y += Math.sign(to.y - y);
            else x += Math.sign(to.x - x);
            if(!isBuilt && this.random() < 0.12) y += this.random() < 0.5 ? 1 : -1;
            y = Math.max(CAVE.surface + 5, y);
            for(let dy = -2; dy <= 2; dy++) {
                for(let dx = -2; dx <= 2; dx++) if(Math.hypot(dx, dy) <= radius + 0.4) this.set(x + dx, y + dy, AIR);
            }
        }
    }

    /** Rooms with straight walls, dug into the rock beside a place you can reach, through a short tunnel. */
    carveVaults() {
        const ground = [...this.goodPlaces()].map(cell => ({ x: cell % this.width, y: Math.floor(cell / this.width) }));
        for(const index of VAULT.layers) {
            const floors = ground.filter(({ x, y }) => {
                const isFloor = this.isSolid(x, y + 1) && !this.isWater(x, y) && !this.climbAt(x, y);
                return isFloor && Cave.layerIndexAt(y) === index;
            });
            const spot = this.vaultSpot(floors);
            if(!spot) continue;
            this.carveRoom(spot);
            this.vaults.push({ layer: index, x: spot.x, y: spot.y });
        }
        if(this.vaults.length > 0) this.joinAll();
    }

    /** A floor where a tunnel of a few tiles to one side meets nothing but rock. */
    vaultSpot(floors, { w, h } = VAULT.room) {
        for(let attempt = 0; attempt < VAULT.tries && floors.length > 0; attempt++) {
            const from = floors[this.int(0, floors.length - 1)];
            const side = this.random() < 0.5 ? -1 : 1;
            const tunnel = this.int(3, 8);
            const near = from.x + side * (tunnel + 1);
            const left = side > 0 ? near : near - w + 1;
            const room = { left, top: from.y - h + 1 };
            if(!this.isAllRock(left - 2, room.top - 2, w + 4, h + 4)) continue;
            return { x: left + Math.floor(w / 2), y: from.y, left, from, side };
        }
        return null;
    }

    isAllRock(left, top, width, height) {
        for(let y = Math.floor(top); y < top + height; y++) {
            for(let x = Math.floor(left); x < left + width; x++) {
                const cell = y * this.width + x;
                const isFree = this.isSolid(x, y) && !this.walls.has(cell) && !this.rooms.has(cell);
                if(!isFree || x < 3 || x > this.width - 4 || y > this.height - 5) return false;
            }
        }
        return true;
    }

    /** The room, its walls, and the tunnel to the floor it starts from: three tiles high. */
    carveRoom({ left, y, from, side }) {
        const { w, h } = VAULT.room;
        for(let dy = -h; dy <= 1; dy++) {
            for(let dx = -1; dx <= w; dx++) {
                const isInside = dy > -h && dy <= 0 && dx >= 0 && dx < w;
                const cell = (y + dy) * this.width + left + dx;
                if(isInside) {
                    this.set(left + dx, y + dy, AIR);
                    this.rooms.add(cell);
                }
                else this.walls.add(cell);
            }
        }
        for(let x = from.x + side; x !== left + (side > 0 ? 0 : w - 1); x += side) {
            for(let dy = -2; dy <= 0; dy++) this.set(x, y + dy, AIR);
        }
    }

    /** Rounds the rock off: lonely stones go, holes of one cell close. */
    smooth() {
        for(let round = 0; round < 2; round++) {
            const next = this.cells.slice();
            for(let y = CAVE.surface; y < this.height - 3; y++) {
                for(let x = 2; x < this.width - 2; x++) {
                    let rocks = 0;
                    for(let dy = -1; dy <= 1; dy++) for(let dx = -1; dx <= 1; dx++) rocks += this.at(x + dx, y + dy);
                    if(rocks >= 6) next[y * this.width + x] = ROCK;
                    if(rocks <= 3) next[y * this.width + x] = AIR;
                }
            }
            this.cells = next;
        }
    }

    /** The sky, the grass, and the mouth of the mine with the first way down. */
    openMouth() {
        const { surface } = CAVE;
        for(let y = 0; y < surface; y++) {
            for(let x = 0; x < this.width; x++) this.cells[y * this.width + x] = x < 2 || x > this.width - 3 ? ROCK : AIR;
        }
        const middle = this.halls[0].x;
        this.mouth = { x: middle + 5, y: surface - 1 };
        for(let y = surface; y <= this.halls[0].y; y++) {
            // the grass closes around the ladder: only its own column is open at the top
            const isCollar = y < surface + 2;
            for(let x = middle; x <= middle + 3; x++) {
                const isLadder = x === middle + 1;
                this.set(x, y, isCollar && !isLadder ? ROCK : AIR);
            }
        }
        const bottom = this.floorBelow(middle + 1, this.halls[0].y);
        for(let y = surface - 1; y <= bottom; y++) this.climb.set(y * this.width + middle + 1, 'ladder');
    }

    /** The row over the floor of the first open place under this rock. */
    floorUnder(x, y) {
        let at = y;
        while(at < this.height && this.isSolid(x, at)) at++;
        return at < this.height ? this.floorBelow(x, at) : Infinity;
    }

    floorBelow(x, y) {
        let at = y;
        while(!this.isSolid(x, at + 1)) at++;
        return at;
    }
    //#endregion

    //#region [Lakes]
    /** Water lies still: everything joined below its level is full. */
    fillLakes() {
        for(const layer of LAYERS) {
            const halls = this.halls.slice(1).filter(hall => Cave.layerAt(hall.y) === layer);
            if(halls.length === 0) continue;
            this.digBasins(halls, layer.basins ?? BASIN.usual);
            this.fillLakesIn(halls, layer);
        }
    }

    /** Lakes sunk into the floors of halls: the water stands level with the ground beside it. */
    digBasins(halls, wanted) {
        let left = wanted;
        for(let attempt = 0; attempt < wanted * 60 && left > 0; attempt++) {
            const hall = halls[this.int(0, halls.length - 1)];
            const wide = this.int(BASIN.wide[0], BASIN.wide[1]);
            const deep = this.int(BASIN.deep[0], BASIN.deep[1]);
            const from = hall.x + this.int(-hall.w, hall.w - wide);
            if(this.digBasin(from, wide, deep, hall.y)) left--;
        }
    }

    digBasin(from, wide, deep, row) {
        const columns = Array.from({ length: wide }, (none, at) => from + at);
        if(columns.some(x => this.isSolid(x, row))) return false;
        const floors = columns.map(x => this.floorBelow(x, row));
        const top = Math.max(...floors) + 1;
        if(top - Math.min(...floors) > 3 || top + deep > this.height - 6) return false;
        for(let y = top; y <= top + deep + 1; y++) {
            for(let x = from - 2; x < from + wide + 2; x++) if(!this.isSolid(x, y)) return false;
        }
        columns.forEach((x, at) => {
            // shallow at the shores
            const side = Math.min(at, wide - 1 - at);
            const down = Math.min(deep, 2 + side * 2);
            for(let y = floors[at] + 1; y < top + down; y++) {
                this.set(x, y, AIR);
                if(y >= top) this.water[y * this.width + x] = 1;
            }
        });
        return true;
    }

    fillLakesIn(halls, { lakes: wanted, deep = [2, 5] }) {
        let lakes = 0;
        for(let attempt = 0; attempt < 200 && lakes < wanted; attempt++) {
            const hall = halls[this.int(0, halls.length - 1)];
            const x = hall.x + this.int(-Math.floor(hall.w / 2), Math.floor(hall.w / 2));
            if(this.isSolid(x, hall.y)) continue;
            const bottom = this.floorBelow(x, hall.y);
            const lake = this.lakeUpTo(x, bottom, this.int(deep[0], deep[1]));
            if(!lake) continue;
            for(const cell of lake) this.water[cell] = 1;
            lakes++;
        }
    }

    /** The deepest lake up to so many tiles that does not flood half the cave. */
    lakeUpTo(x, bottom, most) {
        if(this.isWater(x, bottom)) return null;
        for(let deep = most; deep >= 2; deep--) {
            const lake = this.lakeFrom(x, bottom, bottom - deep);
            if(lake) return lake;
        }
        return null;
    }

    lakeFrom(x, y, level) {
        const cells = new Set([y * this.width + x]);
        const queue = [{ x, y }];
        while(queue.length > 0) {
            const spot = queue.pop();
            for(const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                const next = { x: spot.x + dx, y: spot.y + dy };
                const cell = next.y * this.width + next.x;
                if(next.y < level || this.isSolid(next.x, next.y) || cells.has(cell)) continue;
                cells.add(cell);
                queue.push(next);
                if(cells.size > MOST_WATER) return null;
            }
        }
        return cells.size > 24 ? cells : null;
    }
    //#endregion

    //#region [Ways]
    /** Somewhere to be: on the ground, on a ladder or in the water, with room for a head. */
    isPlace(x, y, load = CALM) {
        if(x < 2 || x > this.width - 3 || this.isSolid(x, y) || this.isSolid(x, y - 1)) return false;
        const cell = y * this.width + x;
        if(this.blocked[cell] === 1) return false;
        if(load.rides && this.rising[cell] === 1) return true;
        return this.isSolid(x, y + 1) || this.climbAt(x, y) !== null || this.isWater(x, y);
    }

    /** Where you can get from a place in one move, with what is in the pack (`loadOf`). */
    waysFrom(x, y, load = CALM) {
        const ways = [];
        const add = (nx, ny) => { if(this.isPlace(nx, ny, load)) ways.push({ x: nx, y: ny }); };
        const isFree = (nx, ny) => !this.isSolid(nx, ny) && !this.isSolid(nx, ny - 1);
        const isLifted = load.rides && this.rising[y * this.width + x] === 1;
        const isHeld = isLifted || this.climbAt(x, y) !== null;
        const isInWater = this.isWater(x, y);
        const { sinks, floats } = this.pullAt(x, y, load);
        if(isHeld || isInWater) {
            if(!(sinks && isInWater) && isFree(x, y - 1)) add(x, y - 1);
            const isKeptUp = floats && isInWater;
            if(!isKeptUp && isFree(x, y + 1)) add(x, y + 1);
        }
        if(this.climbAt(x, y - 1) && isFree(x, y - 1)) add(x, y - 1);
        if(this.climbAt(x, y + 1)) add(x, y + 1);
        if(isInWater && !isHeld && this.isDrifting(x, y, { sinks, floats }, isFree)) return ways;
        const reach = this.jumpReach(x, y, { ...load, sinks });
        const isInAir = isLifted && !this.isSolid(x, y + 1) && this.climbAt(x, y) === null;

        for(const side of [-1, 1]) {
            this.addWalk(x, y, side, load.safeFall, isFree, add);
            // nothing to jump off in the wind
            if(!isInAir) this.addJumps(x, y, side, reach, load.across, isFree, add);
        }
        return ways;
    }

    /** What the pack does in the water; a whirl at its worst pulls down like iron. */
    pullAt(x, y, load) {
        if(!this.isWorst || !this.dangerAt('whirl', x, y)) return load;
        return { sinks: !load.floats, floats: false };
    }


    /** The danger of a kind whose cells hold this one. */
    dangerAt(kind, x, y) {
        return this.dangers.find(danger => danger.kind === kind && DangerPlacer.covers(danger, x, y)) ?? null;
    }

    /** Iron pulls down to the floor of a lake and cork up to its surface: no other move on the way. */
    isDrifting(x, y, load, isFree) {
        if(load.sinks) return !this.isSolid(x, y + 1);
        return load.floats && this.isWater(x, y - 1) && isFree(x, y - 1);
    }

    jumpReach(x, y, load) {
        if(!this.isWater(x, y)) return load.up;
        if(load.sinks) return 1;
        return this.isSolid(x, y + 1) ? load.up : load.outOfWater;
    }

    /** One step aside, or over an edge: down as far as it does not hurt, or into water. */
    addWalk(x, y, side, safeFall, isFree, add) {
        if(!isFree(x + side, y)) return;
        for(let fall = 0; fall <= safeFall; fall++) {
            if(!isFree(x + side, y + fall)) return;
            if(this.isPlace(x + side, y + fall)) {
                add(x + side, y + fall);
                return;
            }
        }
    }

    addJumps(x, y, side, reach, across, isFree, add) {
        for(let up = 1; up <= reach; up++) {
            if(!isFree(x, y - up)) return;
            if(isFree(x + side, y - up)) add(x + side, y - up);
        }
        // over a gap: the whole way has to be free, two tiles higher too
        if(this.isWater(x, y)) return;
        for(let far = 1; far <= across + 1; far++) {
            if(!isFree(x + side * far, y) || !isFree(x + side * far, y - 2)) return;
            if(far > 1) add(x + side * far, y);
        }
    }

    /** The moves from a cell as a list of cells. Kept until the cave changes near it (`forget`). */
    movesOf(cell) {
        this.moves ??= new Array(this.width * this.height);
        let list = this.moves[cell];
        if(!list) {
            const ways = this.waysFrom(cell % this.width, Math.floor(cell / this.width));
            list = ways.map(({ x, y }) => y * this.width + x);
            this.moves[cell] = list;
        }
        return list;
    }

    /** A climb between these rows changes only the moves that begin or end near it. */
    forget(x, top, bottom) {
        if(!this.moves) return;
        for(let row = top - MOVES.safeFall - 2; row <= bottom + MOVES.up + 2; row++) {
            for(let column = x - MOVES.across - 2; column <= x + MOVES.across + 2; column++) {
                this.moves[row * this.width + column] = undefined;
            }
        }
    }

    /** Everything that can be reached from a cell, the nearest first: { list, has } with 1 for each cell in `has`. */
    follow(start, nextOf) {
        const has = new Uint8Array(this.width * this.height);
        const list = [start];
        has[start] = 1;
        for(let at = 0; at < list.length; at++) {
            for(const cell of nextOf(list[at])) {
                if(has[cell] === 1) continue;
                has[cell] = 1;
                list.push(cell);
            }
        }
        return { list, has };
    }

    /** The places from which a cell can be reached: the moves are followed backwards. Returns the same as `follow`. */
    followBack(start, places) {
        // for every cell a chain of the moves that lead to it: first, then next by next
        const first = new Int32Array(this.width * this.height).fill(-1);
        const next = [];
        const from = [];
        for(const cell of places) {
            for(const to of this.movesOf(cell)) {
                next.push(first[to]);
                from.push(cell);
                first[to] = from.length - 1;
            }
        }
        const has = new Uint8Array(this.width * this.height);
        const list = [start];
        has[start] = 1;
        for(let at = 0; at < list.length; at++) {
            for(let move = first[list[at]]; move >= 0; move = next[move]) {
                const cell = from[move];
                if(has[cell] === 1) continue;
                has[cell] = 1;
                list.push(cell);
            }
        }
        return { list, has };
    }

    allPlaces(load = CALM) {
        const places = [];
        for(let y = 0; y < this.height; y++) {
            for(let x = 2; x < this.width - 2; x++) if(this.isPlace(x, y, load)) places.push(y * this.width + x);
        }
        return places;
    }

    /** The places that can be reached from the mine mouth and left again: { list, has }. */
    goodCells(places = this.allPlaces()) {
        const start = this.mouth.y * this.width + this.mouth.x;
        const out = this.follow(start, cell => this.movesOf(cell));
        const home = this.followBack(start, places);
        const list = out.list.filter(cell => home.has[cell] === 1);
        const has = new Uint8Array(this.width * this.height);
        for(const cell of list) has[cell] = 1;
        return { list, has };
    }

    goodPlaces() {
        this.moves = null;
        return new Set(this.goodCells().list);
    }

    /** The places somebody could not get to or not leave. With `isWorst` every danger is at its worst: floors gone,
     *  whirls that let nobody up. Vents and gusts have a still time that is long enough to pass (see the tests). */
    cutPlaces(isWorst = false) {
        this.moves = null;
        this.isWorst = isWorst;
        const floors = this.hollows.filter(({ kind }) => kind === 'floor');
        if(isWorst) floors.forEach(floor => this.openHollow(floor));
        const places = this.allPlaces();
        const { has } = this.goodCells(places);
        const cut = places.filter(cell => has[cell] === 0);
        if(isWorst) floors.forEach(floor => this.closeHollow(floor));
        this.isWorst = false;
        this.moves = null;
        return cut;
    }

    openHollow({ cells }) {
        for(const cell of cells) this.cells[cell] = AIR;
    }

    closeHollow({ cells }) {
        for(const cell of cells) this.cells[cell] = ROCK;
    }

    /** Adds ladders and ropes until every place can be reached and left again. What stays cut off becomes rock. */
    joinAll() {
        this.moves = null;
        for(let round = 0; round < 260; round++) {
            const places = this.allPlaces();
            const good = this.goodCells(places);
            const cut = places.filter(cell => good.has[cell] === 0);
            if(cut.length === 0) return;
            if(this.hangOne(cut, good) || this.hangOne(cut, good, LONG_CLIMB)) continue;
            // a corner that nobody gets out of becomes rock, a whole part of the cave gets a gallery
            if(cut.length < SMALL_PART) this.closeOff(cut, good);
            else this.digLink(cut, good);
        }
    }

    /** The shortest climb between a place that is cut off and one that is not. */
    hangOne(cut, good, longest = CLIMB) {
        let best = null;
        for(const cell of cut) {
            const x = cell % this.width;
            const y = Math.floor(cell / this.width);
            for(const side of [-1, 0, 1]) {
                const climb = this.climbBetween(x + side, y, good, longest);
                if(climb && (!best || climb.length < best.length)) best = climb;
            }
        }
        if(!best) return false;
        const kind = best.length > 9 && this.random() < 0.6 ? 'rope' : 'ladder';
        for(let y = best.top; y <= best.bottom; y++) this.climb.set(y * this.width + best.x, kind);
        this.forget(best.x, best.top, best.bottom);
        return true;
    }

    /** A free column beside the spot that leads up or down to a good place. */
    climbBetween(x, y, good, longest) {
        if(this.isSolid(x, y) || this.isSolid(x, y - 1)) return null;
        const isGoodBeside = at => [-1, 0, 1].some(side => good.has[at * this.width + x + side] === 1);
        for(let up = 0; up < longest && !this.isSolid(x, y - up - 1); up++) {
            if(up > 0 && isGoodBeside(y - up)) return { x, top: y - up, bottom: this.floorBelow(x, y), length: up };
        }
        for(let down = 1; down < longest && !this.isSolid(x, y + down); down++) {
            if(isGoodBeside(y + down)) return { x, top: y, bottom: this.floorBelow(x, y + down), length: down };
        }
        return null;
    }

    /** A gallery from a place that is cut off to the nearest one that is not. */
    digLink(cut, good) {
        const spotOf = cell => ({ x: cell % this.width, y: Math.floor(cell / this.width) });
        const goals = good.list.filter(cell => cell > (CAVE.surface + 6) * this.width).map(spotOf);
        let best = null;
        for(const from of cut.filter((none, at) => at % 5 === 0).map(spotOf)) {
            for(const to of goals) {
                const far = Math.hypot(from.x - to.x, from.y - to.y);
                if(!best || far < best.far) best = { from, to, far };
            }
        }
        this.digWay(best.from, best.to);
        this.moves = null;
    }

    closeOff(cut, good) {
        const keep = new Set();
        for(const cell of good.list) {
            for(let dy = -3; dy <= 1; dy++) for(let dx = -1; dx <= 1; dx++) keep.add(cell + dy * this.width + dx);
        }
        for(const cell of cut) {
            for(const part of [cell, cell - this.width]) if(!keep.has(part) && part > CAVE.surface * this.width) this.cells[part] = ROCK;
        }
        this.moves = null;
    }
    //#endregion

    //#region [Things]
    /** 0 at the grass, 1 at the bottom. */
    static depthOf(y) {
        return Math.max(0, (y - CAVE.surface) / (CAVE.height - CAVE.surface));
    }

    static layerIndexAt(y) {
        const index = Math.floor(Cave.depthOf(y) * LAYERS.length);
        return Math.max(0, Math.min(LAYERS.length - 1, index));
    }

    static layerAt(y) {
        return LAYERS[Cave.layerIndexAt(y)];
    }

    /** The first row of a layer. */
    static layerTop(index) {
        const rows = CAVE.height - CAVE.surface;
        return CAVE.surface + Math.ceil(index / LAYERS.length * rows);
    }

    placeThings() {
        const { width } = this;
        const spotOf = cell => ({ x: cell % width, y: Math.floor(cell / width) });
        const isGround = ({ x, y }) => y > CAVE.surface + 4 && this.isSolid(x, y + 1) && !this.climbAt(x, y);
        const taken = [];
        const isFar = (spot, gap) => taken.every(other => Math.hypot(other.x - spot.x, other.y - spot.y) >= gap);
        const put = (kind, spot, gap) => {
            if(!spot || !isFar(spot, gap)) return false;
            taken.push(spot);
            this.things.push({ kind, x: spot.x, y: spot.y });
            return true;
        };
        const pick = list => list[Math.floor(this.random() * list.length)];

        const before = [...this.goodPlaces()].map(spotOf).filter(isGround);
        this.placeCore(before, put);
        this.placeTreasures(put);
        this.placeCamps(before, put);
        new DangerPlacer(this).placeAll();
        // what lies on a floor that may be gone would hang in the air
        const isSteady = ({ x, y }) => !this.dangerAt('floor', x, y) && !this.isBesideDanger(x, y);
        const good = [...this.goodPlaces()].map(spotOf).filter(isSteady);
        const ground = good.filter(isGround);
        this.features.place({ good, ground, put, pick });
        // before the ores and mushrooms: a full layer has fewer of those
        this.placeMoles(ground, put, pick);
        this.mixFinds(good, put, pick);
        this.beds = null;
        this.placeOres(ground, put, pick);
        for(let attempt = 0; attempt < 2000 && this.countOf('glow') < PLENTY.caps; attempt++) {
            const spot = pick(ground);
            if(this.random() < Cave.layerAt(spot.y).glow) put('glow', spot, 4);
        }
        for(let attempt = 0; attempt < 900 && this.countOf('bundle') < PLENTY.bundles; attempt++) put('bundle', pick(ground), 4);
        this.moves = null;
    }

    /** Nothing lies on or right beside thorns, embers or a vent: nobody is lured into them. */
    isBesideDanger(x, y) {
        return this.dangers.some(({ kind, at, width }) => {
            const isLasting = kind === 'thorns' || kind === 'embers' || kind === 'vent';
            const isClose = x >= at.x - 1 && x <= at.x + width && Math.abs(y - at.y) <= 1;
            return isLasting && isClose;
        });
    }

    /** As far down as it goes, and far from the middle. */
    placeCore(ground, put) {
        const farOf = ({ x, y }) => Math.abs(x - this.mouth.x) + y * 2;
        const deepest = ground.filter(({ y }) => Cave.layerIndexAt(y) === LAYERS.length - 1);
        deepest.sort((a, b) => farOf(b) - farOf(a));
        put('core', deepest[0] ?? ground.at(-1), 0);
    }

    placeOres(ground, put, pick) {
        PLENTY.ores.forEach((count, layer) => {
            const here = ground.filter(({ y }) => Cave.layerIndexAt(y) === layer);
            let left = count;
            for(let attempt = 0; attempt < 500 && left > 0; attempt++) {
                // closer together where the layer is full
                if(!put('ore', pick(here), attempt < 250 ? 5 : 3)) continue;
                this.things.at(-1).ore = this.oreIn(LAYERS[layer]);
                left--;
            }
        });
    }

    /** The finds of every kind in mixed order, so that none is left over when a layer gets full. */
    mixFinds(good, put, pick) {
        const list = Object.keys(FINDS).flatMap(name => {
            return layersOf(name).flatMap((count, layer) => Array.from({ length: count }, () => ({ name, layer })));
        });
        for(let at = list.length - 1; at > 0; at--) {
            const other = Math.floor(this.random() * (at + 1));
            [list[at], list[other]] = [list[other], list[at]];
        }
        for(const { name, layer } of list) this.placeOne(name, this.spotsFor(FINDS[name].bed, layer, good), put, pick);
    }

    placeOne(name, spots, put, pick) {
        for(let attempt = 0; attempt < 400 && spots.length > 0; attempt++) {
            // where a layer is full they may lie closer together
            if(!put('find', pick(spots), attempt < 200 ? 4 : 2)) continue;
            this.things.at(-1).find = name;
            return;
        }
    }

    /** Where a find can lie in a layer: on dry ground or on the floor of a lake. */
    spotsFor(bed, layer, good) {
        this.beds ??= new Map();
        const key = `${bed}${layer}`;
        if(!this.beds.has(key)) this.beds.set(key, good.filter(({ x, y }) => {
            const isRight = y > CAVE.surface + 10 && Cave.layerIndexAt(y) === layer && this.isSolid(x, y + 1);
            const isDry = !this.isWater(x, y) && !this.climbAt(x, y);
            return isRight && (bed === 'water' ? this.isWater(x, y) : isDry);
        }));
        return this.beds.get(key);
    }

    /** One treasure on the floor of every vault that can still be reached. */
    placeTreasures(put) {
        const good = this.goodPlaces();
        this.vaults.forEach((vault, index) => {
            const isReached = good.has(vault.y * this.width + vault.x);
            if(!isReached || this.isWater(vault.x, vault.y)) return;
            if(put('treasure', vault, 0)) this.things.at(-1).treasure = index;
        });
    }

    placeMoles(ground, put, pick) {
        for(let layer = MOLE.from; layer < LAYERS.length; layer++) {
            const spots = ground.filter(({ x, y }) => Cave.layerIndexAt(y) === layer && !this.isWater(x, y));
            for(let attempt = 0; attempt < 300; attempt++) if(put('mole', pick(spots), 4)) break;
        }
    }

    /** Places in `things` of what lies within a tile of a cell: asked for at every step, so it is kept. */
    thingsNear(x, y) {
        this.near ??= this.indexThings();
        return this.near.get(y * this.width + x) ?? [];
    }

    indexThings() {
        const near = new Map();
        this.things.forEach((thing, index) => {
            for(let dy = -1; dy <= 1; dy++) {
                for(let dx = -1; dx <= 1; dx++) {
                    const cell = (thing.y + dy) * this.width + thing.x + dx;
                    if(!near.has(cell)) near.set(cell, []);
                    near.get(cell).push(index);
                }
            }
        });
        return near;
    }

    countOf(kind) {
        return this.things.filter(thing => thing.kind === kind).length;
    }

    /** A fire to breathe at in every part of the cave, so no way to the next one is too long. */
    placeCamps(ground, put) {
        for(let index = 0; index < LAYERS.length; index++) {
            for(const { down, side } of FIRES) {
                const row = (index + down) / LAYERS.length;
                const wanted = { x: this.width * side, y: CAVE.surface + row * (this.height - CAVE.surface) };
                const isFlat = ({ x, y }) => [-1, 1].every(dx => this.isPlace(x + dx, y) && this.isSolid(x + dx, y + 1)) && !this.isWater(x, y);
                const near = ground.filter(isFlat).sort((a, b) => {
                    return Math.hypot(a.x - wanted.x, a.y - wanted.y) - Math.hypot(b.x - wanted.x, b.y - wanted.y);
                });
                put('camp', near[0], 16);
            }
        }
    }

    oreIn({ ores }) {
        const open = Object.entries(ores);
        let at = this.random() * open.reduce((sum, [, weight]) => sum + weight, 0);
        for(const [name, weight] of open) {
            at -= weight;
            if(at <= 0) return name;
        }
        return open[0][0];
    }
    //#endregion
}

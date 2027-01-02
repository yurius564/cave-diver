/** The dangers of the cave: what each kind is, how many lie in each layer, and where a cave puts them.
 *  Nothing hunts. Every danger is a place that can be seen before it acts, and none of them closes a way for good. */

/** layers: how many in each layer, first the mild ones over the layer it belongs to, then a few in all below.
 *  home: the layer it belongs to; gap: tiles to the next danger; warn: seconds between the sign and the harm. */
const DANGERS = {
    thorns: { layers: [3, 1, 1, 1, 1, 1, 10, 4, 4], home: 6, gap: 6 },
    whirl : { layers: [1, 7, 1, 1, 1, 1, 1, 1, 1], home: 1, gap: 6, pull: 46 },
    stone : { layers: [0, 2, 14, 10, 10, 9, 9, 9, 9], home: 2, gap: 5, warn: 0.7, reach: 7 },
    gust  : { layers: [0, 0, 2, 14, 6, 5, 5, 5, 5], home: 3, gap: 7, calm: 2.2, warn: 0.7, blow: 1.3, push: 560 },
    vent  : { layers: [0, 0, 0, 2, 16, 8, 8, 7, 7], home: 4, gap: 6, calm: 2.4, warn: 0.7, blow: 1.1 },
    icicle: { layers: [0, 0, 0, 0, 3, 22, 9, 7, 6], home: 5, gap: 2, warn: 0.6, reach: 5 },
    floor : { layers: [0, 0, 0, 0, 0, 0, 2, 15, 10], home: 7, gap: 7, warn: 0.6 },
    embers: { layers: [0, 0, 0, 0, 0, 0, 0, 5, 18], home: 8, gap: 6 }
};

// where none may be, in tiles: under the mine mouth, around a fire, around the end of a climb, around the core
const KEEP_OFF = { mouth: 8, fire: 4, climb: 2, core: 3, wind: 1 };
// a crumbling floor: how wide, and how deep the hollow under it
const PIT = { least: 3, most: 7, deep: 2 };
const STEAM = 3;                 // tiles a vent blows up
const HANG = { least: 4, most: 11 };       // open tiles under a stone or icicle
const GAP = { least: 8, most: 22, wide: 3 };       // a drop beside an edge: deep enough to hurt
const MILD = 0.6;                // a mild danger lies under this part of its layer
const DETOUR_CELLS = 900;         // places looked at for a way around a danger

/** Puts the dangers into a cave and proves that every place can still be reached and left. */
class DangerPlacer {
    constructor(cave) {
        this.cave = cave;
        this.places = cave.goodCells().list.map(cell => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) }));
        this.ends = this.climbEnds();
        this.main = this.mainWay();
        // the cave as it is, and with every danger at its worst and all doors open: the rock and the moves of each
        this.states = [
            { isWorst: false, cells: cave.cells, moves: new Array(cave.cells.length) },
            { isWorst: true, cells: cave.cells.slice(), moves: new Array(cave.cells.length) }
        ];
        this.rooms = cave.hollows.filter(({ kind }) => kind === 'room');
        for(const { cells } of this.rooms) for(const cell of cells) this.states[1].cells[cell] = AIR;
    }

    /** Does a cell lie in the reach of a danger? */
    static covers({ x, y, width, height }, column, row) {
        return column >= x && column < x + width && row >= y && row < y + height;
    }

    placeAll() {
        // the danger a layer is known for comes first, then the few of the others
        const spots = new Map(Object.keys(DANGERS).map(kind => [kind, this.spotsOf(kind)]));
        for(const [kind, { layers, home }] of Object.entries(DANGERS)) {
            this.placeIn(kind, home, layers[home], spots.get(kind));
        }
        for(const [kind, { layers, home }] of Object.entries(DANGERS)) {
            layers.forEach((count, layer) => {
                if(layer !== home) this.placeIn(kind, layer, count, spots.get(kind));
            });
        }
        this.prove();
    }

    placeIn(kind, layer, count, spots) {
        const { cave } = this;
        const { home, gap } = DANGERS[kind];
        const isMild = layer === home - 1;
        const top = isMild ? Cave.layerTop(layer) + (Cave.layerTop(layer + 1) - Cave.layerTop(layer)) * MILD : 0;
        const here = spots.filter(({ x, y }) => Cave.layerIndexAt(y) === layer && y >= top && !cave.ruins.isHost(x, y));
        let left = count;
        while(left > 0 && here.length > 0) {
            // every spot gets one try
            const [spot] = here.splice(Math.floor(cave.random() * here.length), 1);
            const isFar = cave.dangers.every(other => {
                const least = other.kind === kind ? gap : 3;
                return Math.abs(other.at.x - spot.x) >= least || Math.abs(other.at.y - spot.y) >= 4;
            });
            if(!isFar) continue;
            const danger = this.make(kind, spot, isMild);
            if(!danger) continue;
            const isIn = this.add(danger) || (danger.width === 2 && this.add({ ...danger, width: 1 }));
            if(isIn) left--;
        }
    }

    //#region [Around]
    /** Rows where ladders and ropes begin and end. */
    climbEnds() {
        const { cave } = this;
        const ends = [];
        for(const cell of cave.climb.keys()) {
            const isEnd = !cave.climb.has(cell - cave.width) || !cave.climb.has(cell + cave.width);
            if(isEnd) ends.push({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
        }
        return ends;
    }

    /** The shortest way from the mouth to the core. */
    mainWay() {
        const { cave } = this;
        const core = cave.things.find(({ kind }) => kind === 'core');
        const start = cave.mouth.y * cave.width + cave.mouth.x;
        const before = new Map([[start, null]]);
        cave.follow(start, cell => {
            const next = cave.movesOf(cell);
            for(const to of next) if(!before.has(to)) before.set(to, cell);
            return next;
        });
        const way = [];
        for(let cell = core.y * cave.width + core.x; cell !== null; cell = before.get(cell) ?? null) {
            way.push({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
        }
        return way;
    }

    /** May a danger be here, from column to column? */
    isAllowed(from, to, y, climb = KEEP_OFF.climb) {
        const { cave } = this;
        if(y < CAVE.surface + KEEP_OFF.mouth + 2) return false;
        const near = (spot, gap) => {
            return spot.x >= from - gap && spot.x <= to + gap && Math.abs(spot.y - y) <= gap;
        };
        if(this.ends.some(end => near(end, climb))) return false;
        return !cave.things.some(({ kind, x, y: row }) => {
            const gap = kind === 'camp' ? KEEP_OFF.fire : KEEP_OFF.core;
            return near({ x, y: row }, gap);
        });
    }

    isFloor(x, y) {
        const { cave } = this;
        return cave.isPlace(x, y) && cave.isSolid(x, y + 1) && !cave.climbAt(x, y) && !cave.isWater(x, y);
    }

    /** A level floor without water or ladders, with so many open rows over it. */
    isLevel(from, to, y, rows) {
        const { cave } = this;
        for(let x = from; x <= to; x++) {
            if(!this.isFloor(x, y)) return false;
            for(let up = 1; up < rows; up++) if(cave.isSolid(x, y - up) || cave.climbAt(x, y - up)) return false;
        }
        return true;
    }
    //#endregion

    //#region [Spots]
    /** All places where a kind could be; the size is settled later. */
    spotsOf(kind) {
        const fits = {
            thorns: ({ x, y }) => this.isLevel(x - 1, x + 1, y, 3) && this.isAside({ x, y }),
            embers: ({ x, y }) => this.isLevel(x - 1, x + 2, y, 3),
            vent  : ({ x, y }) => this.isLevel(x - 1, x + 1, y, STEAM),
            stone : spot => this.ceilingOver(spot) !== null,
            icicle: spot => this.ceilingOver(spot) !== null,
            whirl : spot => this.whirlAt(spot) !== null,
            gust  : spot => this.gapAt(spot) !== null,
            floor : ({ x, y }) => this.isOverRock(x, y)
        };
        const climb = kind === 'gust' ? KEEP_OFF.wind : KEEP_OFF.climb;
        return this.places.filter(spot => fits[kind](spot) && this.isAllowed(spot.x, spot.x, spot.y, climb));
    }

    /** In the first layer thorns grow in side halls only. */
    isAside({ x, y }) {
        if(Cave.layerIndexAt(y) > 0) return true;
        return !this.main.some(spot => Math.abs(spot.x - x) <= 5 && Math.abs(spot.y - y) <= 5);
    }

    /** The lowest rock over a floor, when there is enough air between. */
    ceilingOver({ x, y }) {
        const { cave } = this;
        if(!this.isFloor(x, y)) return null;
        let top = y;
        while(!cave.isSolid(x, top - 1) && y - top < HANG.most) top--;
        const open = y - top + 1;
        const isClear = open >= HANG.least && open < HANG.most;
        if(!isClear) return null;
        for(let row = top; row <= y; row++) if(cave.climbAt(x, row) || cave.isWater(x, row)) return null;
        return top;
    }

    /** Three columns of deep water over a lake floor. The surface stays calm: one can swim over it. */
    whirlAt({ x, y }) {
        const { cave } = this;
        if(!cave.isWater(x, y) || !cave.isSolid(x, y + 1)) return null;
        let top = y;
        while(cave.isWater(x, top - 1)) top--;
        if(y - top < 2) return null;
        for(const side of [-1, 1]) {
            for(let row = top; row <= y; row++) if(!cave.isWater(x + side, row) || cave.climbAt(x + side, row)) return null;
        }
        return top + 1;
    }

    /** An edge with a drop beside it. */
    gapAt({ x, y }) {
        const { cave } = this;
        if(!this.isFloor(x, y)) return null;
        for(const side of [-1, 1]) {
            if(cave.isSolid(x + side, y) || cave.isSolid(x + side, y - 1)) continue;
            let bottom = y;
            while(!cave.isSolid(x + side, bottom + 1) && bottom - y <= GAP.most) bottom++;
            const deep = bottom - y;
            const isDry = !cave.isWater(x + side, bottom);
            if(isDry && deep >= GAP.least && deep <= GAP.most) return { side, deep };
        }
        return null;
    }

    isOverRock(x, y) {
        return this.isFloor(x, y) && [2, 3, 4].every(down => this.cave.isSolid(x, y + down));
    }
    //#endregion

    //#region [Making]
    /** A danger with its size, or null when it does not fit: at is its place on the floor; x, y, width and height are
     *  the cells it acts in. */
    make(kind, at, isMild) {
        const { x, y } = at;
        const base = { kind, at: { x, y }, offset: this.cave.random() };
        switch(kind) {
            case 'thorns':
            case 'embers': return this.makePatch(base, isMild);
            case 'stone':
            case 'icicle': {
                const top = this.ceilingOver(at);
                return { ...base, x, y: top, width: 1, height: y - top + 1 };
            }
            case 'vent': return { ...base, x, y: y - STEAM + 1, width: 1, height: STEAM };
            case 'whirl': {
                const top = this.whirlAt(at);
                return { ...base, x: x - 1, y: top, width: 3, height: y - top + 1 };
            }
            case 'gust': return this.makeGust(base);
            default: return this.makeFloor(base);
        }
    }

    /** One tile wide, or two where there is room to leap over them. */
    makePatch(base, isMild) {
        const { x, y } = base.at;
        const isWide = !isMild && this.isLevel(x - 1, x + 2, y, 3) && this.isAllowed(x, x + 1, y);
        return { ...base, x, y, width: isWide ? 2 : 1, height: 1 };
    }

    /** The air over a drop and the last tiles of the ground beside it: the wind blows toward the drop. */
    makeGust(base) {
        const { x, y } = base.at;
        const { side, deep } = this.gapAt(base.at);
        const left = side > 0 ? x - 2 : x - GAP.wide;
        return { ...base, x: left, y: y - 3, width: GAP.wide + 3, height: deep + 4, side };
    }

    /** A thin floor over a hollow: rock until it breaks. */
    makeFloor(base) {
        const { cave } = this;
        const { x, y } = base.at;
        const wanted = PIT.least + Math.floor(base.offset * (PIT.most - PIT.least + 1));
        for(let width = wanted; width >= PIT.least; width--) {
            const last = x + width - 1;
            if(!this.isLevel(x - 1, last + 1, y, 3) || !this.isAllowed(x, last, y)) continue;
            if(!this.isRockUnder(x - 1, last + 1, y)) continue;
            const cells = [];
            for(let row = y + 1; row <= y + PIT.deep; row++) {
                for(let column = x; column <= last; column++) cells.push(row * cave.width + column);
            }
            return { ...base, x, y, width, height: 1, hollow: { kind: 'floor', cells } };
        }
        return null;
    }

    isRockUnder(from, to, y) {
        const { cave } = this;
        for(let row = y + 1; row <= y + PIT.deep + 1; row++) {
            for(let x = from; x <= to; x++) {
                const cell = row * cave.width + x;
                const isKept = cave.walls.has(cell) || cave.rooms.has(cell) || row > cave.height - 5;
                if(!cave.isSolid(x, row) || isKept) return false;
            }
        }
        return true;
    }

    /** What a danger changes in the cave: thorns and embers are nowhere to stand. */
    settle(danger, isThere = true) {
        const { cave } = this;
        const { kind, x, y, width, hollow } = danger;
        const isPatch = kind === 'thorns' || kind === 'embers';
        for(let column = x; isPatch && column < x + width; column++) cave.blocked[y * cave.width + column] = isThere ? 1 : 0;
        if(!hollow) return;
        if(isThere) cave.hollows.push(hollow);
        else cave.hollows.splice(cave.hollows.indexOf(hollow), 1);
    }
    //#endregion

    //#region [Proof]
    /** Puts a danger in when every move it takes away can still be made some other way close by, in both states. */
    add(danger) {
        const { cave } = this;
        const known = this.states.map(state => this.inState(state, () => this.movesAround(danger)));
        cave.dangers.push(danger);
        this.settle(danger);
        this.dig(danger, AIR);
        const isFine = this.states.every((state, at) => this.inState(state, () => this.keepsWays(danger, known[at])));
        if(isFine) return true;
        cave.dangers.pop();
        this.settle(danger, false);
        this.dig(danger, ROCK);
        for(const state of this.states) this.inState(state, () => this.forgetAround(danger));
        return false;
    }

    /** At its worst a crumbling floor is gone. */
    dig({ hollow }, kind) {
        for(const cell of hollow?.cells ?? []) this.states[1].cells[cell] = kind;
    }

    inState(state, work) {
        const { cave } = this;
        const { cells } = cave;
        Object.assign(cave, { cells: state.cells, moves: state.moves, isWorst: state.isWorst });
        const result = work();
        Object.assign(cave, { cells, moves: null, isWorst: false });
        return result;
    }

    /** The cells around a danger from which a move may be touched by it. */
    cellsAround({ x, y, width, height, hollow }) {
        const { cave } = this;
        const cells = [];
        const deep = hollow ? PIT.deep : 0;
        for(let row = y - MOVES.safeFall - 2; row <= y + height + deep + MOVES.up + 1; row++) {
            for(let column = x - MOVES.across - 2; column <= x + width + MOVES.across + 1; column++) {
                if(row >= 0 && row < cave.height && column > 1 && column < cave.width - 2) cells.push(row * cave.width + column);
            }
        }
        return cells;
    }

    forgetAround(danger) {
        for(const cell of this.cellsAround(danger)) this.cave.moves[cell] = undefined;
    }

    isPlace(cell) {
        const { cave } = this;
        return cave.isPlace(cell % cave.width, Math.floor(cell / cave.width));
    }

    movesAround(danger) {
        const places = this.cellsAround(danger).filter(cell => this.isPlace(cell));
        return places.map(cell => ({ cell, moves: this.cave.movesOf(cell) }));
    }

    /** Every move of before is still there or has a way around it, and a new place is reached and left again. */
    keepsWays(danger, known) {
        const { cave } = this;
        this.forgetAround(danger);
        const old = new Set(known.map(({ cell }) => cell));
        const start = known.find(({ cell }) => this.isPlace(cell))?.cell;
        const isKept = known.every(({ cell, moves }) => {
            if(!this.isPlace(cell)) return true;
            const now = cave.movesOf(cell);
            const lost = moves.filter(to => this.isPlace(to) && !now.includes(to));
            return lost.length === 0 || this.reaches(cell, lost);
        });
        if(!isKept || !this.passesLost(known)) return false;
        const fresh = this.cellsAround(danger).filter(cell => !old.has(cell) && this.isPlace(cell));
        return fresh.length === 0 || (this.reaches(start, fresh) && fresh.every(cell => this.reaches(cell, [start])));
    }

    /** Whoever could go through a place that is gone still gets to where it led. */
    passesLost(known) {
        const gone = known.filter(({ cell }) => !this.isPlace(cell));
        const isGone = new Set(gone.map(({ cell }) => cell));
        const after = new Set(gone.flatMap(({ moves }) => moves).filter(cell => !isGone.has(cell)));
        const before = known.filter(({ cell, moves }) => !isGone.has(cell) && moves.some(to => isGone.has(to)));
        return before.every(({ cell }) => this.reaches(cell, [...after].filter(to => to !== cell)));
    }

    /** Can all these cells be reached from one, without going far? */
    reaches(from, goals) {
        const left = new Set(goals);
        const seen = new Set([from]);
        const queue = [from];
        for(let at = 0; at < queue.length && queue.length < DETOUR_CELLS && left.size > 0; at++) {
            for(const cell of this.cave.movesOf(queue[at])) {
                if(seen.has(cell)) continue;
                seen.add(cell);
                queue.push(cell);
                left.delete(cell);
            }
        }
        return left.size === 0;
    }

    /** The whole cave once more, doors closed and open. If something is cut off after all, no danger stays. */
    prove() {
        const { cave } = this;
        const holds = () => [false, true].every(isWorst => cave.cutPlaces(isWorst).length === 0);
        const isFineClosed = holds();
        this.rooms.forEach(room => cave.openHollow(room));
        const isFineOpen = holds();
        this.rooms.forEach(room => cave.closeHollow(room));
        if(isFineClosed && isFineOpen) return;
        for(const danger of this.cave.dangers.splice(0)) this.settle(danger, false);
    }
    //#endregion
}

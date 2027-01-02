/** Small ruins that somebody left in the caves, one or two of a kind in some layers. They stand in the finished cave, each
 *  piece on the ground that is there. Only the library is a room of its own, dug with the halls. Time was hard on all of
 *  them: every ruin has some faults, and no two are alike. */

/** What a letter stands for. isSolid: a wall; color: on the map. */
const RUIN_TILES = {
    '.': {},
    '#': { isSolid: true },
    H: { isLadder: true },
    B: { isSolid: true, color: '#d8d2bc' },     // bricks
    W: { isSolid: true, color: '#e0aa6a' },     // boards to stand on
    b: { color: '#c8c2ae' },                    // stone that stands behind
    s: { color: '#8c8878' },                    // steps and rubble
    w: { color: '#d08a4e' },                    // beams, posts and shelves
    o: { color: '#d8685a' },                    // books
    c: { color: '#e8d4a8' },                    // cloth
    i: { color: '#aab4d0' },                    // iron
    l: { color: '#8ed081' },                    // leaves
    t: { color: '#8a5638' },                    // a trunk
    v: { color: '#5faa62' },                    // grass
    g: { color: '#f2a0c8' },                    // flowers
    f: { color: '#ff9a4a' },                    // fire and lamps
    $: { color: '#ffe070' }                     // a treasure
};

/** layer: where it is; hall: half the size of the natural halls that are kept for it; wide: columns of ground it takes; room: open tiles over its middle; rough: how far the ground may go
 *  up and down in all; aside: so far from the middle of the cave; faults: what time did to it, a few of them or `flaws`. */
const RUIN_KINDS = [
    {
        name: 'Garden', layer: 0, hall: {
            w: [12, 15], h: [6, 7],
        }, wide: [17, 23], room: 7, rough: 4, aside: 40,
        faults: ['loose fence', 'fallen leaves', 'picked bed'], flaws: 1
    },
    {
        name: 'Mineshaft', layer: 2, hall: {
            w: [15, 20], h: [2, 3],
        }, wide: [22, 34], room: 3, most: 8, rough: 9,
        faults: ['broken post', 'fallen beam', 'lost rails', 'tipped cart', 'rubble', 'lost frame']
    },
    {
        name: 'Lost camp', layer: 4, hall: {
            w: [12, 15], h: [4, 5],
        }, wide: [17, 22], room: 4, rough: 6,
        faults: ['torn cloth', 'fallen tent', 'cold fire', 'spilled crates', 'lost tent']
    },
    {
        name: 'Sunken ruin', layer: 5, hall: {
            w: [11, 13], h: [4, 5],
        }, wide: [9, 18], room: 4, rough: 8, isWet: true,
        faults: ['stumps', 'broken arch', 'fallen pillar', 'rubble']
    },
    {
        name: 'Shrine', layer: 6, hall: {
            w: [11, 14], h: [6, 7],
        }, wide: [15, 21], room: 8, rough: 5,
        faults: ['broken horn', 'torn wing', 'lost tail', 'cracked steps', 'fallen lamp', 'dark lamps']
    },
    {
        name: 'Library', layer: 7, isRoom: true,
        faults: ['holes in the wall', 'lost boards', 'fallen shelf', 'lost books', 'rubble'],
        rows: [
            'BBBBBBBBBBB..BBBBBBBBBB',
            'B.....................B',
            'Bwow.wow.....owo.wow..B',
            'Bowo.oww..H..wow.owo$.B',
            'BWWWWWWWWWHWWWWWWWWW..B',
            '..........H............',
            '.wow.owo..H..wow.wow...',
            '.owo.wow..H..owo.oww...',
            '.wow.oow..H..wwo.wow...',
            '.oww.wow.fH..wow.owo...',
            'BBBBBBBBBBBBBBBBBBBBBBB'
        ]
    }
];
// tiles; how often a place is looked for
const RUIN_GAP = { twins: 50, edge: 8, halls: 4, tries: 600 };
// in the drawing of the library
const SHELVES = { columns: [1, 5, 13, 17], rows: [{ row: 2, high: 2 }, { row: 6, high: 4 }] };
const SITES = 40;                // so many places are compared, and the best one is taken
const FAULTS = { least: 2, most: 3 };
// how many of the treasures are chests to open; the others are only to look at
const CHESTS = 0.5;
const SHORE = 4;                 // tiles of rock or air between a lake and a ruin that is not in it

class Ruins {
    constructor(cave, number) {
        this.cave = cave;
        // of its own: the rest of the cave does not depend on it
        this.random = Cave.rng(number + 4177);
        this.list = [];
        this.pieces = [];                // of the ruin that is drawn right now, for its picture
        this.hosts = [];                 // natural halls that are kept for a ruin
        this.counts = new Map();         // name -> how many there should be
        this.tiles = new Map();          // cell -> letter of everything that was drawn
        this.kept = new Set();           // rock and walls of the rooms, which nothing digs through
    }

    //#region [Chance]
    int(from, to) {
        return from + Math.floor(this.random() * (to - from + 1));
    }

    isLucky(chance) {
        return this.random() < chance;
    }

    shuffled(list) {
        return list.map(one => ({ one, order: this.random() }))
            .sort((a, b) => a.order - b.order)
            .map(({ one }) => one);
    }

    someFaults({ faults, flaws }) {
        return new Set(
            this.shuffled(faults).slice(0, flaws ?? this.int(FAULTS.least, FAULTS.most))
        );
    }

    /** One of the finds that lie in this layer; those there are many of come more often. */
    someFind(layer, isWet) {
        const isFit = name => FINDS[name].bed === 'ground' || isWet;
        const names = Object.keys(FINDS).filter(name => layersOf(name)[layer] > 0 && isFit(name));
        let left = this.random() * names.reduce((sum, name) => sum + layersOf(name)[layer], 0);
        return names.find(name => (left -= layersOf(name)[layer]) < 0) ?? names[0];
    }
    //#endregion

    //#region [Rooms]
    /** Before the other halls: the rooms, and for each of the other ruins a hall like any other, where the ground stays
     *  whole: galleries come in at its sides, and no fire or danger gets in the way. */
    placeHalls(halls) {
        for(const kind of RUIN_KINDS) {
            const count = this.int(1, 2);
            this.counts.set(kind.name, count);
            // one more hall than ruins: the best ground is taken
            let left = kind.isRoom ? count : count + 1;
            for(let attempt = 0; attempt < RUIN_GAP.tries && left > 0; attempt++) {
                const spot = kind.isRoom ? this.randomRoom(kind) : this.randomHost(kind);
                if(!this.isFree(spot, halls)) continue;
                (kind.isRoom ? this.list : this.hosts).push(spot);
                halls.push(spot.hall);
                left--;
            }
        }
    }

    randomHost({ name, layer, hall: { w, h }, aside = 0, isWet = false }) {
        const size = { w: this.int(...w), h: this.int(...h) };
        const least = Math.max(Cave.layerTop(layer) + size.h + 2, CAVE.surface + 16);
        const y = this.int(least, Cave.layerTop(layer + 1) - size.h - (isWet ? 12 : 4));
        const middle = this.cave.width / 2;
        const far = this.int(aside + 4, middle - size.w - 6);
        const x = middle + (this.isLucky(0.5) ? far : -far);
        const hall = { x, y, ...size, isHost: true, isWet };
        return {
            name, layer, left: x - size.w, top: y - size.h, width: size.w * 2 + 1,
            height: size.h * 2 + 1, hall,
        };
    }

    /** Rooms and halls that no lake may come near. */
    get dryPlaces() {
        return [...this.list, ...this.hosts.filter(({ hall }) => !hall.isWet)];
    }

    keepsDry(x, y) {
        return this.dryPlaces.some(({ left, top, width, height }) => {
            const isBeside = x < left - SHORE || x >= left + width + SHORE;
            return !isBeside && y >= top - SHORE && y < top + height + SHORE;
        });
    }

    /** Every open tile of those places and close to them. */
    dryCells() {
        const { cave } = this;
        const cells = [];
        for(const { left, top, width, height } of this.dryPlaces) {
            for(let y = top - SHORE; y < top + height + SHORE; y++) {
                for(let x = left - SHORE; x < left + width + SHORE; x++) {
                    if(!cave.isSolid(x, y)) cells.push(y * cave.width + x);
                }
            }
        }
        return cells;
    }

    /** Is this on the ground that is kept for a ruin? */
    isHost(x, y) {
        return this.hosts.some(({ left, top, width, height, hall }) => {
            const edge = Math.round(width * 0.15);
            const bottom = top + height + (hall.isWet ? 8 : 3);
            return x >= left + edge && x < left + width - edge && y >= top && y < bottom;
        });
    }

    countOf({ name }) {
        return this.list.filter(ruin => ruin.name === name).length;
    }

    randomRoom({ name, layer, rows, faults }) {
        const width = rows[0].length;
        const height = rows.length;
        const left = this.int(18, this.cave.width - 18 - width);
        const top = this.int(Cave.layerTop(layer) + 4, Cave.layerTop(layer + 1) - height - 4);
        const hall = {
            x: left + Math.floor(width / 2), y: top + height - 3, w: Math.ceil(
                width / 2
            ), h: Math.ceil(height / 2), isRuin: true
        };
        return {
            name,
            layer,
            left,
            top,
            width,
            height,
            hall,
            isFlipped: this.isLucky(0.5),
            faults: this.someFaults({ faults }),
        };
    }

    isFree({ name, left, top, width, height }, halls) {
        const gap = RUIN_GAP.halls;
        const isAlone = halls.every(({ x, y, w, h }) => {
            const isBeside = x + w + gap < left || x - w - gap > left + width;
            return isBeside || y + h + gap < top || y - h - gap > top + height;
        });
        return isAlone && this.isFarFromTwins(name, left + width / 2);
    }

    isFarFromTwins(name, middle) {
        const twins = [...this.list, ...this.hosts].filter(ruin => ruin.name === name);
        return twins.every(twin => Math.abs(twin.left + twin.width / 2 - middle) >= RUIN_GAP.twins);
    }

    buildRooms() {
        for(const room of this.list) this.buildRoom(room);
    }

    buildRoom(room) {
        const { name, left, top, width, isFlipped, faults } = room;
        const { cave } = this;
        const kind = RUIN_KINDS.find(one => one.name === name);
        const rows = kind.rows.map(row => [...row]);
        const fallen = this.ageLibrary(rows, faults);
        room.pieces = this.shelvesOf(room, fallen);
        rows.forEach((row, down) => {
            if(isFlipped) row.reverse();
            row.forEach((letter, across) => {
                const cell = (top + down) * cave.width + left + across;
                const { isSolid, isLadder } = RUIN_TILES[letter];
                cave.cells[cell] = isSolid ? ROCK : AIR;
                cave.water[cell] = 0;
                if(isLadder) cave.climb.set(cell, 'ladder');
                if(isSolid) this.kept.add(cell);
                this.tiles.set(cell, letter);
                const spot = { x: left + across, y: top + down };
                if(letter === '$') room.pieces.push({ kind: 'treasure', ...spot });
                if(letter === 'f') room.pieces.push({ kind: 'candle', ...spot });
                if(letter === 's') room.pieces.push({ kind: 'rubble', spots: [spot] });
            });
        });
    }

    /** The shelves as they stood: { x, y: the left upper tile, wide, high }; one of them perhaps lies on the floor. */
    shelvesOf({ left, top, width, isFlipped }, fallen) {
        const shelves = [];
        for(const { row, high } of SHELVES.rows) {
            for(const column of SHELVES.columns) {
                const across = isFlipped ? width - column - 3 : column;
                const isFallen = high === 4 && column === fallen;
                shelves.push({
                    kind: 'shelf', x: left + across, y: top + row, wide: 3, high, isFallen,
                });
            }
        }
        return shelves;
    }

    /** Answers the column of the shelf that fell over, or null. */
    ageLibrary(rows, faults) {
        let fallen = null;
        const last = rows.length - 1;
        const spotsOf = letters => rows.flatMap((row, y) => {
            return row.map((letter, x) => ({ letter, x, y })).filter(
                ({ letter }) => letters.includes(letter)
            );
        });
        const swap = (spots, count, letter) => {
            for(const { x, y } of this.shuffled(spots).slice(0, count)) rows[y][x] = letter;
        };
        // bare rock shows where a brick is gone; higher up there is a hole
        swap(spotsOf('B').filter(({ y }) => y === last), this.int(3, 8), '#');
        if(faults.has('holes in the wall'))
            swap(spotsOf('B').filter(({ y }) => y < last), this.int(5, 10), '.');
        if(faults.has('lost boards')) swap(spotsOf('W'), this.int(3, 7), '.');
        if(faults.has('lost books')) swap(spotsOf('o'), this.int(8, 18), '.');
        if(faults.has('fallen shelf')) {
            const left = this.shuffled(SHELVES.columns)[0];
            fallen = left;
            for(let y = 6; y < last; y++) for(let x = left; x < left + 3; x++) rows[y][x] = '.';
            for(let x = left - 1; x < left + 4; x++)
                rows[last - 1][x] = this.isLucky(0.5) ? 'w' : 'o';
        }
        if(faults.has('rubble')) {
            const free = spotsOf('.').filter(
                ({ x, y }) => y === last - 1 || (y === 3 && rows[4][x] === 'W')
            );
            swap(free, this.int(3, 6), 's');
        }
        return fallen;
    }
    //#endregion

    //#region [Places in the finished cave]
    /** When all else is there: one or two of each kind, where the ground has room for them. Each step tells how much is
     *  done, 0 to 1. */
    *dressing() {
        for(const room of this.list) this.fillChests(room);
        for(const kind of RUIN_KINDS.filter(({ isRoom }) => !isRoom)) {
            yield RUIN_KINDS.indexOf(kind) / RUIN_KINDS.length;
            const starts = this.shuffled(this.startsIn(kind));
            const hosts = this.hosts.filter(({ name }) => name === kind.name);
            this.hosts = this.hosts.filter(({ name }) => name !== kind.name);
            const inHosts = starts.filter(({
                x, y
            }) => hosts.some(({ left, top, width, height }) => {
                return x >= left && x < left + width && y >= top && y < top + height + 8;
            }));
            // where no hall stayed whole: any other place, and at last rough ground
            const rougher = {
                ...kind,
                rough: kind.rough + 4,
                room: Math.max(3, kind.room - 2),
                most: Infinity,
                wide: [kind.wide[0] - 2, kind.wide[0]]
            };
            // small enough for nearly every cave
            const narrow = kind.wide[0] - 2;
            const smallest = {
                ...rougher, rough: kind.rough + 8, room: Math.max(3, kind.room - 3), wide: [
                    narrow, narrow,
                ], isAnywhere: true
            };
            const tries = [
                [kind, inHosts], [kind, starts], [rougher, inHosts], [rougher, starts],
                [smallest, starts],
            ];
            tries.forEach(([one, places], round) => {
                const wanted = round < 2 ? this.counts.get(kind.name) : 1;
                let isFound = true;
                while(isFound && this.countOf(kind) < wanted)
                    isFound = this.putRuin(one, this.bestGround(one, places));
            });
            // nowhere without a lake close by: then it lies at the bottom of one
            if(this.countOf(kind) === 0 && !kind.isWet) this.sink(smallest);
        }
    }

    /** Some of the treasures of a ruin are chests. What is in one can be taken, so it needs firm ground. */
    fillChests({ layer, pieces }) {
        const { cave } = this;
        for(const piece of pieces.filter(({ kind }) => kind === 'treasure')) {
            const { x, y } = piece;
            const isFirm = cave.isSolid(x, y + 1)
                && !cave.dangerAt('floor', x, y)
                && !cave.isBesideDanger(x, y);
            // each one is opened by itself
            const isAlone = cave.things.every(
                thing => thing.kind !== 'chest' || Math.hypot(thing.x - x, thing.y - y) > 4
            );
            const isNear = spot => Math.hypot(spot.x - x, spot.y - y) < 2;
            const isByMole = cave.things.some(thing => thing.kind === 'mole' && isNear(thing));
            if(!isFirm || !isAlone || isByMole || !this.isLucky(CHESTS)) continue;
            // no mole comes up beside it later
            cave.burrows = cave.burrows.map(spots => spots.filter(spot => !isNear(spot)));
            piece.kind = 'chest';
            cave.things.push({
                kind: 'chest', x, y, holds: this.someFind(layer, cave.isWater(x, y)),
            });
        }
        // who stands near what is looked up again
        cave.near = undefined;
    }

    sink(kind) {
        const drowned = { ...kind, isWet: true };
        this.putRuin(drowned, this.bestGround(drowned, this.shuffled(this.startsIn(drowned))));
    }

    /** Water near ground that is dry itself: over it, beside it or under it. */
    isByLake(ground) {
        const { cave } = this;
        const rows = ground.map(({ y }) => y);
        const roofs = ground.map(({ y, room }) => y - room);
        for(let y = Math.min(...roofs) - SHORE; y <= Math.max(...rows) + SHORE; y++) {
            for(let x = ground[0].x - SHORE; x <= ground.at(-1).x + SHORE; x++)
                if(cave.isWater(x, y)) return true;
        }
        return false;
    }

    /** Level ground with much room, and no climb in the way. */
    bestGround(kind, starts) {
        let best = null;
        let found = 0;
        for(const start of starts) {
            const ground = this.groundAt(kind, start);
            if(!ground) continue;
            const mark = this.markOf(ground);
            if(!best || mark > best.mark) best = { ground, mark };
            found++;
            if(found === SITES) break;
        }
        return best?.ground ?? null;
    }

    markOf(ground) {
        const rows = ground.map(({ y }) => y);
        const steps = rows.slice(1).filter((y, at) => y !== rows[at]).length;
        const climbs = ground.filter(({ x, y }) => this.cave.climbAt(x, y - 1)).length;
        const room = ground.reduce((sum, one) => sum + Math.min(one.room, 9), 0) / ground.length;
        return room + ground.length / 4 - steps / 2 - climbs * 2;
    }

    /** Floors of the layer where one could begin. */
    startsIn({ layer, isWet = false }) {
        const { cave } = this;
        const starts = [];
        for(let y = Math.max(Cave.layerTop(layer), CAVE.surface + 4); y < Math.min(Cave.layerTop(layer + 1), cave.height - 4); y++) {
            for(let x = RUIN_GAP.edge; x < cave.width - RUIN_GAP.edge; x++) {
                if(this.isGround(x, y) && cave.isWater(x, y) === isWet) starts.push({ x, y });
            }
        }
        return starts;
    }

    isGround(x, y) {
        return !this.cave.isSolid(x, y) && this.cave.isSolid(x, y + 1);
    }

    groundAt(kind, start) {
        const width = this.int(kind.wide[0], kind.wide[1]);
        const middle = start.x + width / 2;
        if(kind.aside && Math.abs(middle - this.cave.width / 2) < kind.aside) return null;
        if(!this.isFarFromTwins(kind.name, middle)) return null;
        const ground = this.groundFrom(start, width, kind);
        if(!ground || !this.isClear(ground, kind.isAnywhere)) return null;
        return !kind.isWet && this.isByLake(ground) ? null : ground;
    }

    putRuin(kind, ground) {
        if(!ground) return false;
        const { name, layer } = kind;
        const faults = this.someFaults(kind);
        const top = Math.min(...ground.map(({ y, room }) => y - Math.min(room, 11)));
        const bottom = Math.max(...ground.map(({ y }) => y));
        this.pieces = [];
        this.drawOn(ground, name, faults);
        const size = { width: ground.length, height: bottom - top + 1 };
        const ruin = { name, layer, left: ground[0].x, top, ...size, faults, pieces: this.pieces };
        this.list.push(ruin);
        this.fillChests(ruin);
        return true;
    }

    /** The ground column by column: { x, y: over the floor, room: open tiles up from there }, or null. */
    groundFrom({ x, y }, width, { room: wanted, most = Infinity, rough, isWet = false }) {
        const { cave } = this;
        const ground = [];
        let row = y;
        for(let column = x; column < x + width; column++) {
            row = [0, -1, 1, -2, 2].map(step => row + step).find(one => this.isGround(column, one));
            if(row === undefined || cave.isWater(column, row) !== isWet) return null;
            ground.push({ x: column, y: row, room: this.roomOver(column, row, isWet) });
        }
        const rows = ground.map(one => one.y);
        if(Math.max(...rows) - Math.min(...rows) > rough) return null;
        // only what stands in the middle needs all the height
        const inner = ground.slice(Math.floor(width * 0.35), Math.ceil(width * 0.65));
        if(ground.some(({ room }) => room < 2) || inner.some(({ room }) => room < wanted))
            return null;
        const usual = ground.filter(({ room }) => room <= most).length;
        return usual >= width * 0.75 ? ground : null;
    }

    roomOver(x, y, isWet) {
        let open = 0;
        while(open < 20
                && !this.cave.isSolid(x, y - open)
                && this.cave.isWater(x, y - open) === isWet)
            open++;
        return open;
    }

    /** Nothing that matters stands here: no fire, trophy, danger or ladder in the middle. isAnywhere: wind and ladders are
     *  no matter. */
    isClear(ground, isAnywhere = false) {
        const { cave } = this;
        const first = ground[0].x;
        const last = ground.at(-1).x;
        const rows = ground.map(({ y }) => y);
        const top = Math.min(...rows) - 3;
        const bottom = Math.max(...rows) + 1;
        const isNear = ({ x, y }) => x >= first - 1 && x <= last + 1 && y >= top && y <= bottom;
        const isTaken = cave.things.some(
            thing => ['camp', 'treasure', 'core', 'mole'].includes(thing.kind) && isNear(thing)
        );
        const isRisky = cave.dangers.some(({ kind, x, y, width, height }) => {
            if(isAnywhere && kind === 'gust') return false;
            return height > 0 && x <= last && x + width > first && y <= bottom && y + height > top;
        });
        const middle = ground.slice(
            Math.floor(ground.length * 0.3), Math.ceil(ground.length * 0.7)
        );
        const isClimbed = !isAnywhere
            && middle.some(({ x, y }) => cave.climbAt(x, y) || cave.climbAt(x, y - 2));
        const isRoom = ground.some(
            ({ x, y }) => cave.rooms.has(y * cave.width + x) || this.tiles.has(y * cave.width + x)
        );
        return !isTaken && !isRisky && !isClimbed && !isRoom;
    }
    //#endregion

    //#region [Drawing]
    drawOn(ground, name, faults) {
        const draw = {
            Garden: () => this.drawGarden(ground, faults),
            Mineshaft: () => this.drawMineshaft(ground, faults),
            'Lost camp': () => this.drawCamp(ground, faults),
            'Sunken ruin': () => this.drawSunkenRuin(ground, faults),
            Shrine: () => this.drawShrine(ground, faults)
        };
        draw[name]();
    }

    /** Only in the open, never in rock or on a ladder. */
    put(x, y, letter) {
        const { cave } = this;
        if(cave.isSolid(x, y) || cave.climbAt(x, y)) return;
        // no fire burns in a lake
        if(letter === 'f' && cave.isWater(x, y)) return;
        this.tiles.set(y * cave.width + x, letter);
    }

    /** A post from the ground up; the answer is its highest tile. */
    post({ x, y, room }, high, letter) {
        const tall = Math.min(high, room);
        for(let up = 0; up < tall; up++) this.put(x, y - up, letter);
        return y - tall + 1;
    }

    /** A piece for the picture of the ruin that is drawn right now. */
    note(kind, data) {
        this.pieces.push({ kind, ...data });
    }

    /** Small stones and pieces on the ground; the answer is where they lie. */
    scatter(ground, count, letter) {
        const spots = this.shuffled(ground).slice(0, count).map(({ x, y }) => ({ x, y }));
        for(const { x, y } of spots) this.put(x, y, letter);
        return spots;
    }

    leaveRubble(ground, count) {
        this.note('rubble', { spots: this.scatter(ground, count, 's') });
    }

    leaveTreasures(ground, count) {
        for(const spot of this.scatter(ground, count, '$')) this.note('treasure', spot);
    }

    /** A tree in the middle, flower beds on both sides, a fence at the ends. */
    drawGarden(ground, faults) {
        const middle = Math.floor(ground.length / 2);
        const isLeftPicked = this.isLucky(0.5);
        ground.forEach(({ x, y }, at) => {
            const isPicked = faults.has('picked bed') && (at < middle) === isLeftPicked;
            const isFlower = this.isLucky(isPicked ? 0.1 : 0.6);
            this.put(x, y, isFlower ? 'g' : 'v');
            this.note('plant', { x, y, isFlower });
        });
        const loose = faults.has('loose fence') ? this.int(0, 1) : -1;
        this.drawFence(ground.slice(0, 5), loose === 0);
        this.drawFence(ground.slice(-5), loose === 1);
        this.drawTree(ground[middle]);
        if(faults.has('fallen leaves')) {
            const spots = this.shuffled(ground.slice(middle - 6, middle + 7))
                .slice(0, 6)
                .map(({ x, y }) => ({ x, y }));
            this.note('litter', { spots });
        }
        this.leaveTreasures(
            [...ground.slice(middle - 4, middle - 1), ...ground.slice(middle + 2, middle + 5)], 1
        );
    }

    /** Posts on every other tile; a loose one has a rail that hangs down. */
    drawFence(ground, isLoose) {
        const posts = [0, 2, 4].map(at => ({ x: ground[at].x, y: ground[at].y, tall: 2 }));
        for(const at of [0, 2, 4]) this.post(ground[at], 2, 'w');
        this.note('fence', { posts, isLoose });
    }

    drawTree(spot) {
        const { x, y, room } = spot;
        const tall = Math.min(room - 3, this.int(5, 7));
        const lean = this.int(-1, 1);
        // some of the trunk always shows
        const high = Math.max(1, Math.min(this.int(2, 3), tall - 2));
        const crown = { x: x + lean, y: y - tall, wide: this.int(4, 6), high };
        const clumps = this.clumpsOf(crown);
        for(let dy = -crown.high - 2; dy <= crown.high + 1; dy++) {
            for(let dx = -crown.wide - 2; dx <= crown.wide + 2; dx++) {
                const spot = { x: crown.x + dx, y: crown.y + dy };
                const isIn = clumps.some(
                    clump => Math.hypot(clump.x - spot.x, clump.y - spot.y) < clump.size
                );
                if(isIn) this.put(spot.x, spot.y, 'l');
            }
        }
        for(let up = 0; up < tall; up++) this.put(up > tall / 2 ? x + lean : x, y - up, 't');
        for(const side of [-1, 1]) {
            this.put(x + side, y, 't');
            // boughs: they show where the leaves are gone
            for(let far = 1; far < crown.wide - 1; far++)
                this.put(crown.x + side * far, crown.y + 1 - Math.floor(far / 2), 't');
        }
        this.note('tree', { x, y, tall, crown, clumps });
    }

    /** What the leaves grow in, in tiles: { x, y: the middle, size: half as wide }. Large ones inside, smaller ones
     *  around them, and little ones at the rim. */
    clumpsOf({ x, y, wide, high }) {
        const clumps = [{ x, y, size: high * 0.9 }];
        // the boughs end in leaves
        for(const side of [-1, 1]) {
            clumps.push({
                x: x + side * wide * 0.5, y: y - high * 0.3, size: 1.5 + this.random() * 0.5,
            });
            clumps.push({
                x: x + side * (wide - 1), y: y - high * 0.5, size: 1.2 + this.random() * 0.7,
            });
        }
        const ring = (count, reach, from, to) => {
            const start = this.random();
            for(let index = 0; index < count; index++) {
                const angle = (start + (index + this.random() * 0.5) / count) * Math.PI * 2;
                const far = reach * (0.85 + this.random() * 0.3);
                const size = from + this.random() * (to - from);
                const clump = {
                    x: x + Math.cos(angle) * wide * far, y: y + Math.sin(angle) * high * far, size,
                };
                // none hangs in the air by itself
                const isHeld = clumps.some(
                    one => Math.hypot(one.x - clump.x, one.y - clump.y) < (one.size + size) * 0.75
                );
                if(isHeld) clumps.push(clump);
            }
        };
        ring(3, 0.4, high * 0.7, high * 0.9);
        ring(this.int(6, 8), 0.72, 1.1, 1.9);
        ring(this.int(5, 8), 0.95, 0.55, 1);

        return clumps;
    }

    /** Frames that hold the roof, as high as it is there, and rails that follow the ground. */
    drawMineshaft(ground, faults) {
        const rails = ground.filter(() => !this.isLucky(faults.has('lost rails') ? 0.4 : 0.06)).map(
            ({ x, y }) => ({ x, y })
        );
        for(const { x, y } of rails) this.put(x, y, 'i');
        this.note('rails', { spots: rails });
        const first = this.int(0, 2);
        const starts = [];
        for(let at = first; at + 3 < ground.length; at += 6) starts.push(at);
        const lost = faults.has('lost frame') ? this.int(0, starts.length - 1) : -1;
        const broken = faults.has('broken post') ? this.int(0, starts.length - 1) : -1;
        const fallen = faults.has('fallen beam') ? this.int(0, starts.length - 1) : -1;
        starts.forEach((at, index) => {
            if(index === lost) return;
            this.drawFrame(ground.slice(at, at + 4), index === broken, index === fallen);
        });
        if(faults.has('rubble')) {
            const at = this.int(0, ground.length - 6);
            this.leaveRubble(ground.slice(at, at + 6), 6);
        }
        this.drawCart(ground, faults.has('tipped cart'));
    }

    drawFrame(ground, isBroken, isFallen) {
        const top = Math.max(...ground.map(({ y, room }) => y - Math.min(room, 5) + 1));
        const posts = [ground[0], ground.at(-1)].map((spot, side) => {
            const high = spot.y - top + 1;
            const left = isBroken && side === 0 ? Math.max(1, Math.floor(high / 3)) : high;
            this.post(spot, left, 'w');
            return { x: spot.x, y: spot.y, high: left, isBroken: left < high };
        });
        ground.forEach(({ x, y }, at) => {
            // one end of a fallen beam lies on the ground
            const row = isFallen ? Math.round(top + (y - top) * at / (ground.length - 1)) : top;
            if(!(isBroken && !isFallen && at < 2)) this.put(x, row, 'w');
        });
        this.note('frame', { posts, top, isBroken, isFallen });
    }

    drawCart(ground, isTipped) {
        const at = this.int(3, ground.length - 6);
        const cart = ground.slice(at, at + 3);
        const low = Math.min(...cart.map(({ y }) => y));
        const row = low - 1;
        this.note('cart', {
            x: cart[0].x, y: low, isTipped, spill: { x: cart[2].x, y: cart[2].y },
        });
        if(isTipped) {
            cart.slice(0, 2).forEach(({ x }) => {
                for(const y of [row - 1, row]) this.put(x, y, 'i');
            });
            this.put(cart[2].x, cart[2].y, '$');
            return;
        }
        cart.forEach(({ x }) => this.put(x, row, 'i'));
        this.put(cart[1].x, row - 1, '$');
    }

    /** Two tents and a fire between them, each on its own piece of ground. */
    drawCamp(ground, faults) {
        const middle = Math.floor(ground.length / 2);
        const [first, second] = this.shuffled([3, ground.length - 4]);
        const isOnlyOne = faults.has('lost tent');
        this.drawTent(
            ground, first, faults.has('torn cloth'), isOnlyOne && faults.has('fallen tent')
        );
        if(isOnlyOne) {
            const spots = this.scatter(ground.slice(second - 2, second + 3), 3, 'w');
            this.note('poles', { spots });
        }
        else this.drawTent(ground, second, faults.has('torn cloth'), faults.has('fallen tent'));
        for(const at of [middle - 1, middle, middle + 1]) this.put(ground[at].x, ground[at].y, 'w');
        const isCold = faults.has('cold fire');
        if(!isCold) this.put(ground[middle].x, ground[middle].y, 'f');
        this.note('embers', { x: ground[middle].x, y: ground[middle].y, isCold });
        const crate = middle + (first < middle ? 3 : -3);
        const { x, y } = ground[crate];
        const isSpilled = faults.has('spilled crates');
        if(isSpilled) {
            const spots = this.scatter(ground.slice(crate - 2, crate + 3), 3, 'w');
            this.put(x, y, '$');
            this.note('crates', { x, y, isSpilled, spots });
            this.note('treasure', { x, y });
            return;
        }
        for(const at of [crate, crate + 1])
            for(const up of [0, 1]) this.put(ground[at].x, ground[at].y - up, 'w');
        this.note('crates', { x, y, isSpilled, beside: ground[crate + 1].y });
    }

    drawTent(ground, at, isTorn, isFallen) {
        const high = isFallen ? 1 : this.int(3, 4);
        const top = ground[at].y - high;
        for(let side = -3; side <= 3; side++) {
            const { x, y } = ground[at + side];
            const roof = Math.min(y, top + Math.round(Math.abs(side) * high / 3));
            for(let row = roof; row <= y; row++) {
                const isDoor = side === 0 && row > top + 1 && !isFallen;
                const isHole = isTorn && this.isLucky(0.3);
                if(!isDoor && !isHole) this.put(x, row, 'c');
            }
        }
        // the pole still stands when the cloth came down
        const pole = ground[at];
        if(isFallen) this.post(ground[at + 1], 3, 'w');
        else this.put(pole.x, top - 1, 'w');
        const feet = ground.slice(at - 3, at + 4).map(({ y }) => y);
        this.note('tent', { x: pole.x, y: pole.y, high, feet, isTorn, isFallen });
    }

    /** Pillars on the bed of a lake, some with an arch between them. */
    drawSunkenRuin(ground, faults) {
        const gap = this.int(3, 4);
        const pillars = [];
        for(let at = 1; at < ground.length - 1; at += gap) {
            const isStump = faults.has('stumps') && pillars.length % 3 !== 0;
            const high = isStump ? this.int(1, 2) : this.int(3, 6);
            const top = this.post(ground[at], high, 'b');
            pillars.push({ at, high, top, isStump });
        }
        let isFirst = true;
        for(let index = 0; index + 1 < pillars.length; index++) {
            const [one, other] = [pillars[index], pillars[index + 1]];
            if(one.isStump || other.isStump || (!isFirst && this.isLucky(0.4))) continue;
            this.drawArch(ground, one, other, faults.has('broken arch'));
            one.isWhole = true;
            other.isWhole = true;
            isFirst = false;
        }
        for(const { at, top, isWhole = false } of pillars)
            this.note('pillar', { x: ground[at].x, y: ground[at].y, top, isWhole });
        if(faults.has('fallen pillar')) {
            const at = this.int(0, ground.length - 4);
            const spots = ground.slice(at, at + 4).map(({ x, y }) => ({ x, y }));
            for(const { x, y } of spots) this.put(x, y, 'b');
            this.note('drums', { spots });
        }
        if(faults.has('rubble')) this.leaveRubble(ground, Math.ceil(ground.length / 4));
        const beds = ground.filter((none, at) => pillars.every(pillar => pillar.at !== at));
        this.leaveTreasures(beds, this.int(2, 3));
    }

    /** As high as the lower of both pillars. */
    drawArch(ground, one, other, isBroken) {
        const row = Math.max(one.top, other.top);
        const gone = isBroken ? this.int(one.at + 1, other.at - 1) : -1;
        for(let at = one.at; at <= other.at; at++) if(at !== gone) this.put(ground[at].x, row, 'b');
        this.note('arch', {
            from: ground[one.at].x,
            to: ground[other.at].x,
            row,
            gone: gone < 0 ? null : ground[gone].x,
        });
    }

    /** A dragon of stone asleep on steps that reach down to the ground, and lamps around it. */
    drawShrine(ground, faults) {
        const middle = Math.floor(ground.length / 2);
        const { x, y } = ground[middle];
        const blocks = [];
        for(let side = -4; side <= 4; side++) {
            const spot = ground[middle + side];
            const top = y - (Math.abs(side) <= 3 ? 1 : 0);
            for(let row = top; row <= spot.y; row++) {
                const isLoose = row > top && Math.abs(side) > 2;
                if(faults.has('cracked steps') && isLoose && this.isLucky(0.5)) continue;
                this.put(spot.x, row, 's');
                blocks.push({ x: spot.x, y: row });
            }
        }
        this.note('steps', { blocks, isCracked: faults.has('cracked steps') });
        this.drawDragon(x, y - 2, faults);
        const lamps = [1, 4, ground.length - 5, ground.length - 2].filter(
            at => Math.abs(at - middle) > 4
        );
        const fallen = faults.has('fallen lamp') ? this.int(0, lamps.length - 1) : -1;
        lamps.forEach((at, index) => {
            const isLit = index !== fallen && (!faults.has('dark lamps') || index === 0);
            this.drawLamp(ground, at, isLit, index === fallen);
        });
        if(faults.has('torn wing') || faults.has('lost tail'))
            this.leaveRubble(ground.slice(middle + 4, middle + 7), 2);
        this.put(ground[middle - 5].x, ground[middle - 5].y, '$');
        this.note('treasure', { x: ground[middle - 5].x, y: ground[middle - 5].y });
    }

    drawLamp(ground, at, isLit, isFallen) {
        const { x, y } = ground[at];
        const tall = this.int(2, 3);
        this.note('lamp', { x, y, tall, isLit, isFallen });
        if(isFallen) {
            for(const spot of ground.slice(at - 1, at + 2)) this.put(spot.x, spot.y, 'i');
            return;
        }
        const top = this.post(ground[at], tall, 'i');
        if(isLit) this.put(x, top, 'f');
    }

    /** facing: 1 with its head at the right, -1 at the left. */
    drawDragon(x, y, faults) {
        const facing = this.isLucky(0.5) ? 1 : -1;
        const rows = [[-3, 3], [-2, 1], [-1, 0]];
        rows.forEach(([from, to], up) => {
            for(let side = from; side <= to; side++) this.put(x + side * facing, y - up, 'b');
        });
        const [
            hasHorn, hasWing, hasTail
        ] = ['broken horn', 'torn wing', 'lost tail'].map(fault => !faults.has(fault));
        this.note('dragon', { x, y, facing, hasHorn, hasWing, hasTail });
    }
    //#endregion

    //#region [Questions]
    /** Would a gallery between these places meet a wall of a room? */
    isBetween(from, to) {
        const { width } = this.cave;
        const reach = 4;
        for(let y = Math.min(from.y, to.y) - reach; y <= Math.max(from.y, to.y) + reach; y++) {
            for(let x = Math.min(from.x, to.x) - reach; x <= Math.max(from.x, to.x) + reach; x++) {
                if(this.kept.has(y * width + x)) return true;
            }
        }
        return false;
    }

    /** Things of the ruins behind a climb. */
    countOn({ x, top, bottom }) {
        let count = 0;
        for(let y = top; y <= bottom; y++)
            if(this.colorAt(y * this.cave.width + x) || this.isHost(x, y)) count++;
        return count;
    }

    /** The letter of a tile in a ruin with walls of its own, without bare rock; else null. */
    letterOfRoom(cell) {
        if(!this.roomCells) {
            const rooms = this.list.filter(({ hall }) => hall);
            const isIn = (x, y) => rooms.some(({ left, top, width, height }) => {
                return x >= left && x < left + width && y >= top && y < top + height;
            });
            const { width } = this.cave;
            const own = [...this.tiles].filter(
                ([one, letter]) => letter !== '#' && isIn(one % width, Math.floor(one / width))
            );
            this.roomCells = new Map(own);
        }
        return this.roomCells.get(cell) ?? null;
    }

    /** The color of a tile on the map: of the thing that is there, or null outside of the ruins. */
    colorAt(cell) {
        const letter = this.tiles.get(cell);
        return letter === undefined ? null : RUIN_TILES[letter].color ?? null;
    }
    //#endregion
}

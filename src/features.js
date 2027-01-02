/** What helps in the cave: wind that lifts, air bells under water, veins of ore, and sealed rooms with a lever. */

const HELPS = {
    // gaps in a level floor, down into the hall below: the wind blows there
    shafts  : { layers: [0, 0, 3, 16, 5, 5, 5, 5, 5], wide: 2, least: 8, most: 22 },
    // columns of wind in each layer, tiles high
    updrafts: { layers: [0, 0, 1, 8, 1, 1, 0, 1, 1], least: 6, most: 16 },
    // air under water: the part of a tank each gives once in a dive
    bells   : { layers: [1, 9, 1, 1, 1, 2, 1, 1, 0], share: 0.25 },
    // ores close together, of the best kinds of the layer
    veins   : { layers: [0, 0, 7, 1, 1, 1, 1, 1, 1], least: 3, most: 5 },
    // rooms behind a door, and how far the lever may be from it
    rooms   : { layers: [0, 0, 0, 0, 0, 0, 0, 3, 0], size: { w: 7, h: 3 }, ores: 5, tries: 300, least: 6, far: 26 }
};

class Features {
    constructor(cave) {
        this.cave = cave;
        this.sealed = [];                    // { door: { x, y }, cells, inside: { left, y } }
    }

    static eachLayer({ layers }, visit) {
        layers.forEach((count, layer) => {
            for(let number = 0; number < count; number++) visit(layer);
        });
    }

    //#region [Before the things]
    carve() {
        this.sealRooms();
        this.raiseWinds();
    }

    /** The way below was open before, so a shaft is a short cut down and never the only way back. */
    digShafts() {
        const { cave } = this;
        const spots = this.shaftSpots();
        Features.eachLayer(HELPS.shafts, layer => {
            const isHere = ({ x, y }) => {
                const isRight = Cave.layerIndexAt(y) === layer;
                return isRight && cave.shafts.every(other => Math.abs(other.x - x) + Math.abs(other.y - y) > 9);
            };
            const open = spots.filter(spot => !spot.isBlind && isHere(spot));
            const here = open.length > 0 ? open : spots.filter(isHere);
            if(here.length === 0) return;
            this.digShaft(here[Math.floor(cave.random() * here.length)]);
        });
        cave.joinAll();
    }

    /** Two tiles wide, straight down. One that ends in the rock gets a gallery to the next hall. */
    digShaft(spot) {
        const { cave } = this;
        const { x, y, deep, isBlind } = spot;
        const bottom = y + deep;
        for(let row = y + 1; row <= bottom; row++) {
            for(let column = x; column < x + HELPS.shafts.wide; column++) cave.set(column, row, AIR);
        }
        cave.shafts.push(spot);
        if(!isBlind) return;
        const wayTo = hall => Math.hypot(hall.x - x, (hall.y - bottom) * 2);
        const halls = cave.halls.filter(hall => hall.y > bottom - 3);
        if(halls.length === 0) return;
        const to = halls.reduce((best, hall) => (wayTo(hall) < wayTo(best) ? hall : best));
        cave.digWay({ x, y: bottom - 1 }, to);
    }

    /** Level floors with rock under them, and under that the open hall: { x, y, deep }. */
    shaftSpots() {
        const { cave } = this;
        const { least, most, wide } = HELPS.shafts;
        const spots = [];
        for(const cell of cave.goodPlaces()) {
            const x = cell % cave.width;
            const y = Math.floor(cell / cave.width);
            if(y < CAVE.surface + 14 || !this.isLevelRock(x - 1, x + wide, y) || cave.ruins.isHost(x, y)) continue;
            const depths = Array.from({ length: wide }, (none, at) => cave.floorUnder(x + at, y + 1) - y);
            const isOpen = depths[0] === depths[1] && depths[0] >= least && depths[0] <= most;
            const isBlind = !isOpen && this.isRockBelow(x - 1, x + wide, y + 1, least + 5) && y < cave.height - 40;
            const deep = isOpen ? depths[0] : least + 1;
            if((isOpen || isBlind) && !this.meetsVault(x, y, deep)) spots.push({ x, y, deep, isBlind });
        }
        return spots;
    }

    isRockBelow(from, to, top, rows) {
        const { cave } = this;
        for(let y = top; y < top + rows; y++) for(let x = from; x <= to; x++) if(!cave.isSolid(x, y)) return false;
        return true;
    }

    /** Would a shaft from here break into a vault? */
    meetsVault(x, y, deep) {
        const { cave } = this;
        const last = Math.min(y + deep, cave.height - 1);
        for(let row = y; row <= last; row++) {
            for(let column = x; column < x + HELPS.shafts.wide; column++) {
                const cell = row * cave.width + column;
                if(cave.walls.has(cell) || cave.rooms.has(cell)) return true;
            }
        }
        return false;
    }

    /** A floor with room for a leap over it, and without ladders. */
    isLevelRock(from, to, y) {
        const { cave } = this;
        for(let x = from; x <= to; x++) {
            const isOutside = !cave.rooms.has(y * cave.width + x);
            const isOverRock = cave.isSolid(x, y + 1) && cave.isSolid(x, y + 2);
            if(!isOutside || !isOverRock || cave.isWater(x, y)) return false;
            for(let up = 0; up < 3; up++) if(cave.isSolid(x, y - up) || cave.climbAt(x, y - up)) return false;
        }
        return true;
    }

    /** Rooms that stay rock until somebody pulls their lever. */
    sealRooms() {
        const { cave } = this;
        const ground = [...cave.goodPlaces()].map(cell => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) }));
        Features.eachLayer(HELPS.rooms, layer => {
            const floors = ground.filter(({ x, y }) => {
                const isFloor = cave.isSolid(x, y + 1) && !cave.isWater(x, y) && !cave.climbAt(x, y);
                return isFloor && Cave.layerIndexAt(y) === layer;
            });
            for(let attempt = 0; attempt < 6; attempt++) {
                const spot = cave.vaultSpot(floors, HELPS.rooms.size);
                if(spot && this.sealRoom(spot)) return;
            }
        });
    }

    sealRoom({ left, y, from, side }) {
        const { cave } = this;
        const { w, h } = HELPS.rooms.size;
        const cells = [];
        const add = (x, row) => cells.push(row * cave.width + x);
        for(let row = y - h + 1; row <= y; row++) for(let x = left; x < left + w; x++) add(x, row);
        const end = left + (side > 0 ? 0 : w - 1);
        for(let x = from.x + side; x !== end; x += side) for(let row = y - 2; row <= y; row++) add(x, row);
        const room = { kind: 'room', cells, door: { x: from.x + side, y }, inside: { left, y } };
        if(cells.some(cell => cave.cells[cell] !== ROCK) || !this.isSound(room)) return false;
        for(const cell of cells) cave.rooms.add(cell);
        this.sealed.push(room);
        cave.hollows.push(room);
        return true;
    }

    /** With the room open nothing is cut off. */
    isSound(room) {
        const { cave } = this;
        cave.openHollow(room);
        const isFine = cave.cutPlaces().length === 0;
        cave.closeHollow(room);
        return isFine;
    }

    /** Wind blows up in open shafts without a ladder. */
    raiseWinds() {
        const { cave } = this;
        const shafts = this.shafts();
        Features.eachLayer(HELPS.updrafts, layer => {
            const here = shafts.filter(({ y, x }) => Cave.layerIndexAt(y) === layer && cave.rising[y * cave.width + x] === 0);
            if(here.length === 0) return;
            const { x, y, top } = here[Math.floor(cave.random() * here.length)];
            for(let row = top; row <= y; row++) {
                for(const column of [x, x + 1]) if(!cave.isSolid(column, row)) cave.rising[row * cave.width + column] = 1;
            }
        });
    }

    /** Floors under two open columns, with a ledge to step onto near the upper end. */
    shafts() {
        const { cave } = this;
        const isOpen = (x, y) => !cave.isSolid(x, y) && !cave.isWater(x, y) && !cave.climbAt(x, y);
        const shafts = [];
        for(let y = CAVE.surface + 12; y < cave.height - 4; y++) {
            for(let x = 3; x < cave.width - 4; x++) {
                if(!cave.isSolid(x, y + 1) || !isOpen(x, y)) continue;
                let top = y;
                while(isOpen(x, top - 1) && isOpen(x + 1, top - 1) && y - top < HELPS.updrafts.most) top--;
                // the head needs a tile too
                top++;
                const ledge = this.ledgeBeside(x, top, y);
                if(ledge !== null && y - ledge >= HELPS.updrafts.least) shafts.push({ x, y, top });
            }
        }
        return shafts;
    }

    /** The highest row between these where somebody can step off to the side. */
    ledgeBeside(x, top, bottom) {
        const { cave } = this;
        for(let row = top; row < bottom; row++) {
            const isLedge = side => cave.isPlace(side, row) && cave.isSolid(side, row + 1);
            if(isLedge(x - 1) || isLedge(x + 2)) return row;
        }
        return null;
    }
    //#endregion

    //#region [Things]
    place({ good, ground, put, pick }) {
        this.placeLevers(ground, put, pick);
        this.placeBells(good, put, pick);
        this.placeVeins(ground, put, pick);
    }

    /** A lever not far from its door, and the ores behind it. A room without a lever stays rock. */
    placeLevers(ground, put, pick) {
        const { cave } = this;
        const { least, far, size, ores } = HELPS.rooms;
        cave.sealed = [];
        for(const room of this.sealed) {
            const { door, inside } = room;
            const wayTo = ({ x, y }) => Math.hypot(x - door.x, y - door.y);
            const near = ground.filter(spot => wayTo(spot) >= least && wayTo(spot) <= far);
            let isPlaced = false;
            for(let attempt = 0; attempt < 60 && !isPlaced && near.length > 0; attempt++) isPlaced = put('lever', pick(near), 2);
            if(!isPlaced) continue;
            const number = cave.sealed.length;
            cave.sealed.push(room);
            cave.things.at(-1).room = number;
            for(let at = 0; at < ores; at++) {
                const spot = { x: inside.left + 1 + Math.floor(at * (size.w - 2) / (ores - 1)), y: inside.y };
                cave.things.push({ kind: 'ore', ...spot, ore: at % 2 === 0 ? 'gem' : 'ruby', room: number });
            }
        }
    }

    placeBells(good, put, pick) {
        const { cave } = this;
        Features.eachLayer(HELPS.bells, layer => {
            const spots = good.filter(({ x, y }) => {
                const isDeep = cave.isWater(x, y) && cave.isWater(x, y - 1) && cave.isWater(x, y - 2);
                return isDeep && Cave.layerIndexAt(y) === layer && cave.isSolid(x, y + 1);
            });
            for(let attempt = 0; attempt < 60 && spots.length > 0; attempt++) if(put('bell', pick(spots), 5)) return;
        });
    }

    placeVeins(ground, put, pick) {
        const { cave } = this;
        const { least, most } = HELPS.veins;
        Features.eachLayer(HELPS.veins, layer => {
            const here = ground.filter(({ x, y }) => Cave.layerIndexAt(y) === layer && !cave.isWater(x, y));
            const ore = Object.entries(LAYERS[layer].ores).at(-1)[0];
            for(let attempt = 0; attempt < 40; attempt++) {
                const middle = pick(here);
                const near = here.filter(({ x, y }) => Math.abs(x - middle.x) <= 5 && Math.abs(y - middle.y) <= 2);
                const spots = near.filter(({ x }) => (x - middle.x) % 2 === 0).slice(0, cave.int(least, most));
                if(spots.length < least || !put('ore', spots[0], 6)) continue;
                cave.things.at(-1).ore = ore;
                for(const { x, y } of spots.slice(1)) cave.things.push({ kind: 'ore', x, y, ore });
                return;
            }
        });
    }
    //#endregion
}

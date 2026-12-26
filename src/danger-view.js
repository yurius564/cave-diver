/** Draws the dangers of the cave and what helps there, from what the rules say about them: over the things, so that
 *  nothing hides a danger, behind the diver and under the dark. Whole pixels only. What a player has to read (the signs before a harm) moves always; what only moves
 *  for its looks stands still when movement is not wanted. */

// how far, in pixels, a picture may stand out of the cells of its danger
const DANGER_REACH = 16;
const FRAME_TIMES = { pool: 220, whirl: 90, flag: 160, steam: 90, bell: 600 };      // ms
const SHIVERS = 8;                 // times a stone changes sides before it falls
const WHIRL = { apart: 6, wide: 10, gap: 5 };             // pixels
const GUST_LINES = { apart: 7, long: 9, gap: 38, speed: 0.16, opacity: 0.4 };       // pixels, and pixels in a ms
const LIFT_LINES = { long: 6, gap: 24, speed: 0.05, columns: [2, 6] };
const VEIN = { reach: 5, rows: 2, least: 3 };         // tiles between ores of one vein, and how many make one
const DOOR_TIME = 500;             // ms a door sinks
const WIND_COLOR = '#eef8f4';

class DangerView {
    constructor(view) {
        this.view = view;
    }

    get ctx() {
        return this.view.ctx;
    }

    /** A new cave, or one that goes on. */
    show(dive) {
        this.dive = dive;
        this.cave = dive.cave;
        this.rock = new Rock(dive.cave);
        this.holes = new Set();              // columns of thin floors that are gone in the picture of the rock
        this.doors = new Map([...dive.openRooms].map(room => [room, -Infinity]));
        this.veins = this.findVeins();
        this.patchFloors();
    }

    /** Everything, over the things of the cave and behind the diver. */
    draw() {
        if(this.dive !== this.view.dive) this.show(this.view.dive);
        this.patchFloors();
        this.drawVeins();
        this.drawLifts();
        this.drawDoors();
        this.drawHelps();
        this.cave.dangers.forEach((danger, index) => {
            if(danger.height === 0 || !this.isNear(danger)) return;
            this[danger.kind](danger, this.dive.hazards.lookOf(index));
        });
    }

    //#region [Helpers]
    isNear({ x, y, width, height }) {
        const { left, top } = this.view;
        const isBeside = (x + width) * CELL > left - DANGER_REACH && x * CELL < left + VIEW.width + DANGER_REACH;
        const isLevel = (y + height + 1) * CELL > top - DANGER_REACH && y * CELL < top + VIEW.height + DANGER_REACH;
        return isBeside && isLevel;
    }

    /** Which of some frames shows now. */
    frame(name, count, shift = 0) {
        return (Math.floor(this.view.idle / FRAME_TIMES[name]) + shift) % count;
    }

    /** A sprite in the middle of a tile, on the floor of a row. */
    stand(name, x, y, options) {
        const { w, h } = ART[name];
        this.view.sprite(name, x * CELL + (CELL - w) / 2, (y + 1) * CELL - h, options);
    }

    /** Is the pixel not in the rock? */
    isOpen(x, y) {
        return !this.cave.isSolid(Math.floor(x / CELL), Math.floor(y / CELL));
    }
    //#endregion

    //#region [Dangers that stay]
    thorns({ x, y, width }) {
        for(let column = x; column < x + width; column++) this.stand('thorns', column, y, { frame: column % 2 });
    }

    embers({ x, y, width }) {
        for(let column = x; column < x + width; column++) {
            this.stand('pool', column, y, { frame: this.frame('pool', 3, column) });
        }
    }

    /** Rings of water that turn and get closer toward the hard points at the lake floor. */
    whirl({ x, y, width, height }) {
        const middle = Math.round((x + width / 2) * CELL);
        const long = height * CELL - 8;
        const turn = Math.floor(this.view.idle / FRAME_TIMES.whirl);
        for(let row = 2; row < long; row += WHIRL.apart) {
            const half = Math.round(WHIRL.wide * (1 - row / long)) + 3;
            this.ring(middle, y * CELL + row, half, turn + row);
        }
        this.stand('reef', x + 1, y + height - 1);
    }

    /** The far side of a ring is dark and lies higher, the near side is light; both have a gap that runs round. */
    ring(middle, y, half, turn) {
        const { ctx } = this;
        const round = half * 4;
        for(let at = -half; at < half; at++) {
            const bend = Math.abs(at) > half * 0.7 ? 0 : 1;
            const isGapFar = (at + half + turn * 2) % round < WHIRL.gap;
            const isGapNear = (round - (at + half) + turn * 2) % round < WHIRL.gap;
            ctx.fillStyle = ZONES[1].rock;
            if(!isGapFar) ctx.fillRect(middle + at, y - bend, 1, 1);
            ctx.fillStyle = WATER.top;
            if(!isGapNear) ctx.fillRect(middle + at, y + bend, 1, bend + 1);
        }
    }
    //#endregion

    //#region [Dangers that fall]
    stone(danger, look) {
        this.falling('stone', 'rubble', danger, look);
    }

    icicle(danger, look) {
        this.falling('icicle', 'shards', danger, look);
    }

    falling(name, rest, { x, at }, { phase, part, top }) {
        if(phase === 'gone') {
            this.stand(rest, at.x, at.y);
            return;
        }
        const shiver = 1 + Math.floor(part * SHIVERS) % 2;
        const frame = { hang: 0, tremble: shiver, fall: 3 }[phase];
        this.view.sprite(name, x * CELL + (CELL - ART[name].w) / 2, top, { frame });
    }

    /** The slabs of a thin floor lie on the picture of the rock; under a slab that broke is the open hollow. */
    floor({ x, y }, { columns }) {
        columns.forEach(({ phase, part }, at) => {
            if(phase === 'gone') return;
            const frame = phase === 'whole' ? 0 : 1 + Math.floor(part * SHIVERS) % 2;
            this.view.sprite('floor', (x + at) * CELL, (y + 1) * CELL, { frame });
        });
    }
    //#endregion

    //#region [Dangers in turns]
    vent({ x, y, height }, { phase, part }) {
        const floor = y + height - 1;
        this.stand('vent', x, floor, { frame: { calm: 0, warn: 1, blow: 2 }[phase] });
        const mouth = (floor + 1) * CELL - 3;
        const left = x * CELL;
        if(phase === 'warn') {
            const rise = Math.round(part * 8);
            this.view.sprite('puff', left + 1, mouth - ART.puff.h - rise, { frame: part < 0.5 ? 0 : 1 });
        }
        if(phase === 'blow') this.view.sprite('steam', left, mouth - ART.steam.h, { frame: this.frame('steam', 3) });
    }

    /** A flag at the edge tells about the wind before it blows; the lines show how far it reaches. */
    gust(danger, { phase }) {
        const { at, side } = danger;
        const swing = this.frame('flag', 2);
        const frame = { calm: 0, warn: 1 + swing, blow: 3 + swing }[phase];
        this.stand('flag', at.x, at.y, { frame, isFlipped: side < 0 });
        if(phase === 'blow') this.gustLines(danger);
    }

    gustLines({ x, y, width, height, side }) {
        const { ctx, view } = this;
        const { apart, long, gap, speed, opacity } = GUST_LINES;
        const from = x * CELL;
        const wide = width * CELL;
        ctx.fillStyle = WIND_COLOR;
        ctx.globalAlpha = opacity;
        for(let row = 3; row < height * CELL; row += apart) {
            const start = Math.floor(view.idle * speed + row * 11) % gap;
            for(let way = start - gap; way < wide; way += gap) this.gustLine(from, wide, side, way, long, y * CELL + row);
        }
        ctx.globalAlpha = 1;
    }

    gustLine(from, wide, side, way, long, y) {
        for(let step = Math.max(0, way); step < Math.min(wide, way + long); step++) {
            const x = side > 0 ? from + step : from + wide - 1 - step;
            if(this.isOpen(x, y)) this.ctx.fillRect(x, y, 1, 1);
        }
    }
    //#endregion

    //#region [What helps]
    /** Wind that carries up: short lines that rise through the shaft. */
    drawLifts() {
        const { ctx, view, cave } = this;
        const { long, gap, speed, columns } = LIFT_LINES;
        const shift = Math.floor(view.idle * speed);
        ctx.fillStyle = WIND_COLOR;
        ctx.globalAlpha = 0.35 + FX.strength / 2;
        view.eachCell((x, y) => {
            if(cave.rising[y * cave.width + x] !== 1) return;
            for(const column of columns) {
                const own = x * 13 + column * 5;
                for(let row = 0; row < CELL; row++) {
                    if((y * CELL + row + shift + own) % gap < long) ctx.fillRect(x * CELL + column, y * CELL + row, 1, 1);
                }
            }
        });
        ctx.globalAlpha = 1;
    }

    drawHelps() {
        const { dive, cave } = this;
        cave.things.forEach((thing, index) => {
            const { kind, x, y } = thing;
            if(kind !== 'bell' && kind !== 'lever') return;
            if(!this.isNear({ x, y, width: 1, height: 1 })) return;
            if(kind === 'lever') this.stand('lever', x, y, { frame: dive.openRooms.has(thing.room) ? 1 : 0 });
            else this.stand('bell', x, y, { frame: this.airLeft(index) > 0.1 ? this.frame('bell', 2) : 2 });
        });
    }

    /** The part of its air a bell still has in this dive. */
    airLeft(index) {
        const { dive } = this;
        const all = dive.maxAir * dive.shareOf(index);
        return 1 - (dive.given.get(index) ?? 0) / all;
    }

    /** A door sinks into the floor once its lever was pulled. */
    drawDoors() {
        const { dive, cave, view } = this;
        cave.sealed.forEach(({ door, cells }, room) => {
            const isOpened = dive.openRooms.has(room);
            if(isOpened && !this.doors.has(room)) {
                this.doors.set(room, view.now);
                this.relight(cells);
            }
            if(!this.isNear({ x: door.x, y: door.y - 2, width: 1, height: 3 })) return;
            const isSinking = isOpened && view.now - this.doors.get(room) < DOOR_TIME;
            this.stand('door', door.x, door.y, { frame: isSinking ? 1 : Number(isOpened) * 2 });
        });
    }

    /** Ores of one kind close together: { x, y, ore } of each that belongs to a vein. */
    findVeins() {
        const { things } = this.cave;
        const ores = things.filter(({ kind, room }) => kind === 'ore' && room === undefined);
        const isBeside = (one, other) => {
            const isLevel = Math.abs(one.y - other.y) <= VEIN.rows;
            return one.ore === other.ore && isLevel && Math.abs(one.x - other.x) <= VEIN.reach;
        };
        return ores.filter(one => ores.filter(other => isBeside(one, other)).length >= VEIN.least);
    }

    /** Specks of the ore in the rock under it: they stay when the ore is gone. */
    drawVeins() {
        const { ctx } = this;
        for(const { x, y, ore } of this.veins) {
            const isSeen = this.isNear({ x, y, width: 1, height: 1 });
            if(!isSeen || !this.cave.isSolid(x, y + 1)) continue;
            const left = x * CELL;
            const top = (y + 1) * CELL;
            ctx.fillStyle = ORE_COLORS[ore];
            ctx.fillRect(left - 2, top + 4, 3, 1);
            ctx.fillRect(left + 1, top + 5, 4, 1);
            ctx.fillRect(left + 5, top + 4, 4, 1);
            ctx.fillRect(left + 3, top + 7, 2, 1);
        }
    }
    //#endregion

    //#region [Rock that changes]
    /** Columns that broke, or are whole again in a new dive, get their piece of the rock painted anew. */
    patchFloors() {
        const { cave, dive, holes } = this;
        const changed = [];
        for(const cell of dive.hazards.broken) if(!holes.has(cell)) changed.push(cell);
        for(const cell of holes) if(!dive.hazards.broken.has(cell)) changed.push(cell);
        if(changed.length === 0) return;
        this.holes = new Set(dive.hazards.broken);
        const cells = changed.flatMap(cell => [cell + cave.width, cell + 2 * cave.width]);
        for(const cell of cells) this.repaint(cell % cave.width, Math.floor(cell / cave.width));
        this.relight(cells);
    }

    /** A tile and the ones around it, whose edges change with it. */
    repaint(column, row) {
        const ctx = brushOf(this.view.$rock);
        for(let y = (row - 1) * CELL; y < (row + 2) * CELL; y++) {
            for(let x = (column - 1) * CELL; x < (column + 2) * CELL; x++) {
                ctx.fillStyle = this.rock.colorAt(x, y);
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    /** The light knows which places are open from when the cave was shown: it measures around these cells again. */
    relight(cells) {
        const { cave } = this;
        const { light } = this.view;
        const spots = this.tilesAround(cells, Math.ceil(WALL.deep / CELL) + 1);
        for(const { x, y } of spots) light.shores[y * cave.width + x] = light.isShore(x, y) ? 1 : 0;
        for(const { x, y } of spots) {
            this.measure(light, x, y);
            light.settle(x, y);
        }
        // lamps look again at what they can reach
        light.depths.clear();
        light.eye = null;
    }

    /** Every tile that lies so near to one of these cells, once. */
    tilesAround(cells, reach) {
        const { cave } = this;
        const spots = new Map();
        for(const cell of cells) {
            const column = cell % cave.width;
            const row = Math.floor(cell / cave.width);
            for(let y = row - reach; y <= row + reach; y++) {
                for(let x = column - reach; x <= column + reach; x++) {
                    const isInside = x >= 0 && x < cave.width && y >= 0 && y < cave.height;
                    if(isInside) spots.set(y * cave.width + x, { x, y });
                }
            }
        }
        return [...spots.values()];
    }

    measure(light, column, row) {
        if(this.cave.isSolid(column, row)) {
            light.measureTile(column, row, light.shoresNear(column, row));
            return;
        }
        for(let y = row * CELL; y < (row + 1) * CELL; y++) {
            const from = y * light.width + column * CELL;
            light.deep.fill(0, from, from + CELL);
        }
    }
    //#endregion
}

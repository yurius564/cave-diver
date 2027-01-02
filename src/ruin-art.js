/** The pictures of the ruins, in the pixels of the cave: every piece of a ruin is painted as a whole, in two or three
 *  tones like the rest of the cave. What lies in the rock is left out. */

const RUIN_COLORS = {
    wood: { light: '#dca468', main: '#a86c40', dark: '#5c382c' },
    iron: { light: '#c8d0e6', main: '#8790a8', dark: '#434b68' },
    cloth: { light: '#f0e2be', main: '#cdb488', dark: '#8c7450', inside: '#2c2a20' },
    leaves: { light: '#b9e08a', main: '#74bc68', dark: '#3c8258' },
    bark: { light: '#b07c50', main: '#7c5038', dark: '#4c3030' },
    gold: { light: '#fff0a8', main: '#ffcf50', dark: '#c0803c' },
    flame: { light: '#fff6c8', main: '#ffc24a', dark: '#f0703c' },
    grass: ['#8ed081', '#5faa62', '#a8d878'],
    flowers: ['#f2a0c8', '#ffe070', '#f4f4ff', '#c9a3ff'],
    books: ['#c85848', '#4f86b8', '#e0b850', '#5c9a64', '#8c5a9c', '#d8d0b0']
};
// the stone of each layer that has some
const RUIN_STONES = {
    Mineshaft: { light: '#b89870', main: '#8c6c4c', dark: '#50382a' },
    'Sunken ruin': { light: '#fffbe8', main: '#a8a8b0', dark: '#3c4c68' },
    Shrine: { light: '#d8ccf0', main: '#a090c8', dark: '#6c5a9c', deep: '#35285c', skin: '#8272b0' },
    Library: { light: '#e8d8a0', main: '#b8a068', dark: '#6c5c38' }
};

/** The ruins of a cave as textures, painted once, and what flickers in them. */
class RuinView {
    static painted = new WeakMap();          // cave -> the painters of its ruins

    /** One ruin after the other; each step tells how much is done, 0 to 1. */
    static *painting(cave) {
        const painters = [];
        for(const ruin of cave.ruins.list) {
            yield painters.length / cave.ruins.list.length;
            painters.push(new RuinPainter(cave, ruin).paint());
        }
        RuinView.painted.set(cave, painters);
    }

    constructor(view) {
        this.view = view;
        this.list = [];
    }

    show(cave) {
        this.drop();
        if(!RuinView.painted.has(cave)) runAll(RuinView.painting(cave));
        this.list = RuinView.painted.get(cave);
        this.load();
    }

    load() {
        for(const painter of this.list) {
            const { data, width, height } = painter.sheet;
            painter.texture = this.view.renderer.texture(
                new ImageData(data, width, height), 'nearest'
            );
        }
    }

    drop() {
        for(const { texture } of this.list) this.view.renderer.drop(texture);
    }

    /** Every flame: { x, y } in pixels, and a name that stays the same. */
    get flames() {
        return this.list.flatMap(({
            flames
        }, ruin) => flames.map((flame, index) => ({ ...flame, name: `ruin ${ruin} ${index}` })));
    }

    /** isWet: those in a lake come after its water, like all else that lies in it. */
    draw(layer, isWet) {
        const { left, top } = this.view;
        for(const { sheet, texture, isWet: isInLake } of this.list) {
            if(isInLake !== isWet) continue;
            const isBeside = sheet.left > left + VIEW.width || sheet.left + sheet.width < left;
            if(isBeside || sheet.top > top + VIEW.height || sheet.top + sheet.height < top)
                continue;
            layer.picture(texture, sheet.left, sheet.top);
        }
        if(isWet) return;
        for(const { x, y, isEmber } of this.flames)
            if(!isEmber && this.view.isShown(x, y)) this.drawFlame(layer, x, y);
    }

    /** x: its middle, y: the ground under it. */
    drawChest(layer, x, y, isOpen) {
        const { light, main, dark } = RUIN_COLORS.gold;
        const left = x - 6;
        const lid = isOpen ? y - 12 : y - 9;
        layer.box('#8c4a34', left, y - 6, 12, 6);
        layer.box('#5c2c28', left, y - 1, 12, 1);
        layer.box(isOpen ? '#5c2c28' : '#a85c3c', left, lid, 12, 4);
        layer.box('#c87c50', left + 1, lid, 10, 1);
        if(isOpen) layer.box('#2c1a20', left + 1, y - 8, 10, 3);
        layer.box(dark, left, y - 6, 12, 1);
        for(const along of [1, 10]) {
            layer.box(main, left + along, lid, 1, 4);
            layer.box(main, left + along, y - 5, 1, 5);
        }
        if(isOpen) return;
        layer.box(light, left + 5, y - 6, 2, 3);
        // a gleam now and then: this one is still full
        const gleam = Math.floor(this.view.idle / 110 + x) % 22;
        if(gleam < 8) layer.box('#ffffff', left + 2 + gleam, lid + 1, 1, 2);
    }

    drawFlame(layer, x, y) {
        const step = Math.floor(this.view.idle / 120 + x) % 4;
        const high = [4, 5, 4, 3][step];
        const { light, main, dark } = RUIN_COLORS.flame;
        layer.box(dark, x - 2, y - 2, 4, 2);
        layer.box(main, x - 1, y - high, 2, high);
        layer.box(main, x - 1 + step % 2, y - high - 1);
        layer.box(light, x - 1, y - 2, 2, 1);
    }
}

/** A sheet of pixels over a part of the cave; places are those of the cave. */
class RuinSheet {
    constructor(cave, { left, top, width, height }) {
        const edge = 5;
        this.cave = cave;
        this.left = (left - edge) * CELL;
        this.top = (top - edge) * CELL;
        this.width = (width + edge * 2) * CELL;
        this.height = (height + edge * 2) * CELL;
        this.data = new Uint8ClampedArray(this.width * this.height * 4);
    }

    dot(x, y, color) {
        const column = Math.round(x);
        const row = Math.round(y);
        const across = column - this.left;
        const down = row - this.top;
        const isOutside = across < 0 || down < 0 || across >= this.width || down >= this.height;
        if(isOutside || this.cave.isSolid(Math.floor(column / CELL), Math.floor(row / CELL)))
            return;
        this.data.set([...Rock.channels(color), 255], (down * this.width + across) * 4);
    }

    box(x, y, width, height, color) {
        for(let row = y; row < y + height; row++)
            for(let column = x; column < x + width; column++) this.dot(column, row, color);
    }

    disc(x, y, radius, color, high = radius) {
        for(let dy = -Math.ceil(high); dy <= high; dy++) {
            for(let dx = -Math.ceil(radius); dx <= radius; dx++) {
                if((dx / radius) ** 2 + (dy / high) ** 2 <= 1.05) this.dot(x + dx, y + dy, color);
            }
        }
    }

    /** A bar with a light upper edge and a dark lower one; thick: pixels. */
    bar(from, to, thick, { light, main, dark }) {
        const steps = Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)));
        const isFlat = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
        for(let step = 0; step <= steps; step++) {
            const part = steps === 0 ? 0 : step / steps;
            const x = Math.round(from.x + (to.x - from.x) * part);
            const y = Math.round(from.y + (to.y - from.y) * part);
            for(let at = 0; at < thick; at++) {
                const shade = at === thick - 1 && thick > 1 ? dark : main;
                const color = at === 0 ? light : shade;
                if(isFlat) this.dot(x, y + at, color);
                else this.dot(x + at, y, color);
            }
        }
    }
}

class RuinPainter {
    constructor(cave, ruin) {
        this.cave = cave;
        this.ruin = ruin;
        this.sheet = new RuinSheet(cave, ruin);
        this.stone = RUIN_STONES[ruin.name] ?? RUIN_STONES.Mineshaft;
        this.flames = [];            // { x, y }: what flickers when the cave is drawn
        this.isWet = ruin.pieces.some(
            ({ x, y }) => x !== undefined && y !== undefined && cave.isWater(x, y)
        );
    }

    /** What lies on the ground comes last, over what stands behind it. */
    paint() {
        const order = ['shelf', 'tree', 'fence', 'steps', 'dragon', 'frame', 'tent', 'arch', 'pillar', 'rails', 'cart'];
        const placeOf = ({ kind }) => (order.includes(kind) ? order.indexOf(kind) : order.length);
        const pieces = this.ruin.pieces.toSorted((one, other) => placeOf(one) - placeOf(other));
        for(const piece of pieces) this[piece.kind](piece);
        return this;
    }

    /** A number from 0 to 1 that is always the same for this place. */
    chance(x, y, seed = 1) {
        return Rock.noise(x, y, seed);
    }

    pick(list, x, y, seed) {
        return list[Math.floor(this.chance(x, y, seed) * list.length)];
    }

    /** The pixels of a tile: its left side, its middle, and the row under its lowest one. */
    at({ x, y }) {
        return { left: x * CELL, middle: x * CELL + CELL / 2, foot: (y + 1) * CELL };
    }

    /** The first row of rock under a column of pixels, near this tile. */
    footUnder(pixel, y) {
        const column = Math.floor(pixel / CELL);
        let row = y - 3;
        while(row < y + 4
                && !(this.cave.isSolid(column, row + 1) && !this.cave.isSolid(column, row)))
            row++;
        return (row + 1) * CELL;
    }

    //#region [Garden]
    plant({ x, y, isFlower }) {
        const { left, foot } = this.at({ x, y });
        for(const [index, along] of [1, 3, 5, 6].entries()) {
            const high = 2 + Math.floor(this.chance(x, index, 3) * 3);
            this.sheet.box(
                left + along, foot - high, 1, high, this.pick(RUIN_COLORS.grass, x, index, 4)
            );
        }
        if(!isFlower) return;
        const stem = {
            x: left + 2 + Math.floor(this.chance(x, y, 5) * 4),
            high: 5 + Math.floor(this.chance(x, y, 6) * 3),
        };
        const top = foot - stem.high;
        const color = this.pick(RUIN_COLORS.flowers, x, y, 7);
        this.sheet.box(stem.x, top, 1, stem.high, RUIN_COLORS.grass[1]);
        this.sheet.box(stem.x - 1, top - 1, 3, 1, color);
        this.sheet.box(stem.x, top - 2, 1, 3, color);
        this.sheet.dot(stem.x, top - 1, color === '#ffe070' ? '#c0803c' : '#ffe070');
    }

    /** Leaves that came down. */
    litter({ spots }) {
        const { light, main, dark } = RUIN_COLORS.leaves;
        for(const { x, y } of spots) {
            const { left, foot } = this.at({ x, y });
            const along = left + Math.floor(this.chance(x, y, 8) * 5);
            this.sheet.box(along, foot - 1, 3, 1, main);
            this.sheet.box(along + 1, foot - 2, 2, 1, light);
            this.sheet.dot(along - 1, foot - 1, dark);
        }
    }

    fence({ posts, isLoose }) {
        const { wood } = RUIN_COLORS;
        const places = posts.map(({ x, y, tall }) => ({ ...this.at({ x, y }), high: tall * 6 }));
        places.slice(1).forEach((to, index) => {
            const from = places[index];
            for(const up of [10, 6]) {
                // a loose one hangs down at its end
                const drop = isLoose && index === 0 && up === 10 ? 6 : 0;
                this.sheet.bar(
                    { x: from.middle, y: from.foot - up },
                    { x: to.middle, y: to.foot - up + drop },
                    2,
                    wood
                );
            }
        });
        for(const { middle, foot, high } of places) {
            this.sheet.box(middle - 1, foot - high, 3, high, wood.main);
            this.sheet.box(middle - 1, foot - high, 1, high, wood.light);
            this.sheet.box(middle + 1, foot - high + 1, 1, high - 1, wood.dark);
            this.sheet.dot(middle, foot - high - 1, wood.light);
        }
    }

    tree({ x, y, crown, clumps }) {
        const { middle, foot } = this.at({ x, y });
        const top = { x: crown.x * CELL + 4, y: crown.y * CELL + 6 };
        this.trunk({ x: middle, y: foot }, top);
        for(const side of [-1, 1]) {
            const end = { x: top.x + side * (crown.wide - 1) * CELL, y: top.y - crown.high * 4 };
            const half = { x: (top.x + end.x) / 2, y: (top.y + end.y) / 2 + 3 };
            this.sheet.bar({ x: top.x, y: top.y + 2 }, half, 3, RUIN_COLORS.bark);
            this.sheet.bar(half, end, 2, RUIN_COLORS.bark);
            this.sheet.bar(half, { x: half.x + side * 5, y: half.y - 10 }, 1, RUIN_COLORS.bark);
        }
        this.sheet.bar(
            top, { x: top.x + 1, y: top.y - crown.high * CELL + 2 }, 2, RUIN_COLORS.bark
        );
        this.crown(clumps, crown);
    }

    trunk(from, to) {
        const { light, main, dark } = RUIN_COLORS.bark;
        const high = from.y - to.y;
        for(let up = 0; up < high; up++) {
            const part = up / high;
            const roots = Math.max(0, 5 - up * 1.3);
            const half = 3.5 - part * 1.5 + roots;
            const middle = from.x + (to.x - from.x) * part + Math.sin(part * 5) * 1.2;
            for(let side = Math.round(-half); side <= half; side++) {
                const edge = side > half - 2 ? dark : main;
                this.sheet.dot(middle + side, from.y - 1 - up, side < -half + 1.5 ? light : edge);
            }
        }
        this.sheet.box(from.x, from.y - Math.round(high * 0.45), 2, 3, dark);
    }

    /** The clumps at the bottom lie in the shade, all in the dark tone; those over them have none of it. */
    crown(clumps, middle) {
        const { light, main, dark } = RUIN_COLORS.leaves;
        const places = clumps.map(({ x, y, size }) => {
            return {
                x: (x + 0.5) * CELL,
                y: (y + 0.5) * CELL,
                radius: size * CELL,
                isLow: y > middle.y + middle.high * 0.1,
            };
        });
        for(const { x, y, radius } of places.filter(({ isLow }) => isLow))
            this.clump(x, y, radius, dark);
        const upper = places.filter(({ isLow }) => !isLow);
        for(const { x, y, radius } of upper) this.clump(x, y, radius, main);
        for(const { x, y, radius } of upper)
            this.clump(x - radius * 0.2, y - radius * 0.38, radius * 0.42, light);
    }

    /** A tuft of leaves with short points at its rim. */
    clump(x, y, radius, color) {
        const points = Math.max(5, Math.round(radius * 0.75));
        const turn = this.chance(Math.round(x), Math.round(y), 11);
        const reach = Math.ceil(radius * 1.2);
        for(let dy = -reach; dy <= reach; dy++) {
            for(let dx = -reach; dx <= reach; dx++) {
                const around = (Math.atan2(dy, dx) / (Math.PI * 2) + 0.5 + turn) * points;
                const point = Math.floor(around) % points;
                const sharp = 1 - Math.abs(around % 1 - 0.5) * 2;
                const long = 0.16 + this.chance(point, Math.round(x + y), 12) * 0.16;
                const edge = radius * (0.82 + sharp * long);
                if(Math.hypot(dx, dy * 1.15) <= edge) this.sheet.dot(x + dx, y + dy, color);
            }
        }
    }
    //#endregion

    //#region [Mineshaft]
    rails({ spots }) {
        const { wood, iron } = RUIN_COLORS;
        const isThere = (x, y) => spots.some(spot => spot.x === x && Math.abs(spot.y - y) <= 1);
        for(const { x, y } of spots) {
            const { left, foot } = this.at({ x, y });
            this.sheet.box(left + 2, foot - 2, 4, 2, wood.dark);
            this.sheet.box(left + 2, foot - 2, 4, 1, wood.main);
            this.sheet.box(left, foot - 3, CELL, 1, iron.light);
            // a torn rail bends up
            if(!isThere(x - 1, y)) this.sheet.dot(left, foot - 4, iron.light);
            if(!isThere(x + 1, y)) this.sheet.dot(left + CELL - 1, foot - 4, iron.light);
        }
    }

    frame({ posts, top, isBroken, isFallen }) {
        const { wood } = RUIN_COLORS;
        const [one, other] = posts.map(post => ({ ...post, ...this.at(post) }));
        const roof = top * CELL;
        for(const post of [one, other]) this.prop(post);
        if(isFallen) {
            this.sheet.bar(
                { x: one.middle, y: roof + 1 }, { x: other.middle + 3, y: other.foot - 5 }, 5, wood
            );
            return;
        }
        // without its post the beam broke off in the middle
        const from = isBroken ? (one.middle + other.middle) / 2 : one.left - 3;
        const to = other.left + CELL + 3;
        this.sheet.bar({ x: from, y: roof }, { x: to, y: roof }, 5, wood);
        if(isBroken) {
            this.sheet.box(from - 2, roof + 1, 2, 1, wood.light);
            this.sheet.box(from - 1, roof + 3, 1, 1, wood.main);
            this.sheet.bar(
                { x: one.middle + 4, y: one.foot - 3 },
                { x: one.middle + 16, y: one.foot - 2 },
                2,
                wood
            );
        }
        else this.sheet.bar(
            { x: one.middle + 2, y: roof + 11 }, { x: one.middle + 9, y: roof + 4 }, 2, wood
        );
        this.sheet.bar(
            { x: other.middle - 2, y: roof + 11 }, { x: other.middle - 9, y: roof + 4 }, 2, wood
        );
    }

    prop({ x, middle, foot, high, isBroken }) {
        const { light, main, dark } = RUIN_COLORS.wood;
        for(let along = 0; along < 4; along++) {
            const splinter = isBroken ? Math.floor(this.chance(x, along, 21) * 5) : 0;
            const tall = high * CELL - splinter;
            const shade = along === 3 ? dark : main;
            this.sheet.box(middle - 2 + along, foot - tall, 1, tall, along === 0 ? light : shade);
        }
        this.sheet.box(middle - 1, foot - Math.round(high * CELL * 0.4), 2, 1, dark);
    }

    cart({ x, y, isTipped, spill }) {
        const { iron, gold } = RUIN_COLORS;
        const left = x * CELL + 2;
        const foot = (y + 1) * CELL;
        if(isTipped) {
            this.sheet.box(left + 2, foot - 19, 10, 19, iron.main);
            this.sheet.box(left + 2, foot - 19, 10, 1, iron.light);
            this.sheet.box(left + 4, foot - 17, 8, 15, iron.dark);
            this.sheet.box(left + 12, foot - 20, 2, 20, iron.light);
            for(const up of [15, 5]) this.wheel(left, foot - up);
            const ground = this.at(spill);
            this.nuggets(ground.left - 4, ground.foot, 5);
            return;
        }
        this.sheet.disc(left + 10, foot - 14, 8, gold.dark, 3);
        this.sheet.disc(left + 9, foot - 15, 6, gold.main, 2);
        for(const along of [4, 9, 13]) this.sheet.box(left + along, foot - 16, 2, 1, gold.light);
        for(let row = 0; row < 9; row++) {
            const slope = Math.floor(row / 4);
            this.sheet.box(
                left + slope, foot - 14 + row, 20 - slope * 2, 1, row > 6 ? iron.dark : iron.main
            );
            this.sheet.dot(left + slope, foot - 14 + row, iron.light);
        }
        this.sheet.box(left - 1, foot - 14, 22, 2, iron.light);
        this.sheet.box(left + 6, foot - 11, 1, 5, iron.dark);
        this.sheet.box(left + 13, foot - 11, 1, 5, iron.dark);
        for(const along of [5, 15]) this.wheel(left + along, foot - 5);
    }

    wheel(x, y) {
        this.sheet.disc(x, y, 2.4, RUIN_COLORS.iron.dark);
        this.sheet.dot(x, y, RUIN_COLORS.iron.light);
    }

    nuggets(left, foot, count) {
        const { light, main, dark } = RUIN_COLORS.gold;
        for(let index = 0; index < count; index++) {
            const x = left + index * 4;
            const ground = this.footUnder(x, Math.floor(foot / CELL) - 1);
            const size = 2 + Math.floor(this.chance(index, left, 31) * 2);
            this.sheet.box(x, ground - size, 3, size, main);
            this.sheet.box(x, ground - 1, 3, 1, dark);
            this.sheet.dot(x, ground - size, light);
        }
    }

    rubble({ spots }) {
        const { light, main, dark } = this.stone;
        for(const { x, y } of spots) {
            const { left, foot } = this.at({ x, y });
            for(const [index, along] of [1, 5].entries()) {
                const size = {
                    wide: 2 + this.chance(x, index, 41) * 2,
                    high: 1.5 + this.chance(x, index, 42) * 2,
                };
                const middle = { x: left + along + 1, y: foot - size.high };
                this.sheet.disc(middle.x, middle.y, size.wide, dark, size.high);
                this.sheet.disc(
                    middle.x - 0.5, middle.y - 0.5, size.wide - 0.7, main, size.high - 0.5
                );
                this.sheet.dot(middle.x - 1, middle.y - size.high + 1, light);
            }
        }
    }
    //#endregion

    //#region [Camp]
    tent(piece) {
        if(piece.isFallen) this.fallenTent(piece);
        else this.standingTent(piece);
    }

    standingTent({ x, y, high, isTorn }) {
        const { cloth, wood } = RUIN_COLORS;
        const { middle, foot } = this.at({ x, y });
        const reach = 27;
        const tall = high * CELL + 2;
        const top = foot - tall;
        const holes = isTorn
            ? [{ x: -11, y: 12, size: 5 }, { x: 13, y: 17, size: 6 }, { x: 6, y: 9, size: 3 }]
            : [];
        const isHole = (dx, down) => holes.some(hole => {
            const ragged = this.chance(dx, down, 51) * 2;
            return Math.hypot(dx - hole.x, (down - hole.y) * 0.8) < hole.size - ragged;
        });
        for(const side of [-1, 1])
            this.sheet.bar({ x: middle, y: top }, { x: middle + side * 22, y: foot - 3 }, 2, wood);
        for(let dx = -reach; dx <= reach; dx++) {
            const roof = Math.round(Math.abs(dx) / reach * (tall - 1));
            const ground = this.footUnder(middle + dx, y);
            for(let row = top + roof; row < ground; row++) {
                const down = row - top;
                const isDoor = Math.abs(dx) < (down - tall * 0.35) * 0.42;
                if(isHole(dx, down)) continue;
                this.sheet.dot(
                    middle + dx,
                    row,
                    isDoor ? cloth.inside : this.clothAt(dx, down - roof, ground - row)
                );
            }
        }
        // the cloth of the door is turned back
        this.sheet.bar({ x: middle - 2, y: top + tall * 0.45 }, { x: middle - 8, y: foot - 2 }, 3, {
            ...cloth, main: cloth.light,
        });
        this.sheet.box(middle - 1, top - 5, 2, 6, wood.light);
        for(const side of [-1, 1]) {
            const peg = middle + side * 32;
            const ground = this.footUnder(peg, y);
            this.sheet.bar(
                { x: middle + side * 18, y: top + tall * 0.62 },
                { x: peg, y: ground - 2 },
                1,
                { light: cloth.dark }
            );
            this.sheet.box(peg, ground - 3, 1, 3, wood.light);
        }
    }

    clothAt(dx, under, up) {
        const { light, main, dark } = RUIN_COLORS.cloth;
        if(under < 2) return dx < 0 ? '#fff6dc' : light;
        if(up <= 2) return dark;
        const isSeam = Math.abs(dx) % 9 === 8;
        if(isSeam) return dx < 0 ? main : dark;
        return dx < 0 ? light : main;
    }

    fallenTent({ x, y }) {
        const { cloth, wood } = RUIN_COLORS;
        const { middle, foot } = this.at({ x, y });
        this.sheet.bar({ x: middle + 6, y: foot - 22 }, { x: middle + 11, y: foot - 2 }, 2, wood);
        for(let dx = -26; dx <= 26; dx++) {
            const ground = this.footUnder(middle + dx, y);
            const folds = Math.sin(dx / 4.5) * 2 + Math.sin(dx / 11 + x) * 2.5;
            const high = Math.round((1 - (dx / 27) ** 2) * 8 + folds + 2);
            for(let up = 1; up <= high; up++) {
                const isShade = Math.sin(dx / 4.5 + up / 5) > 0.35;
                const body = isShade ? cloth.main : cloth.light;
                this.sheet.dot(middle + dx, ground - up, up === 1 ? cloth.dark : body);
            }
        }
        this.sheet.bar(
            { x: middle + 6, y: foot - 22 },
            { x: middle - 4, y: foot - 9 },
            1,
            { light: cloth.main }
        );
    }

    poles({ spots }) {
        for(const [index, spot] of spots.entries()) {
            const { left, foot } = this.at(spot);
            const ends = {
                left: this.footUnder(left - 4, spot.y), right: this.footUnder(left + 11, spot.y),
            };
            this.sheet.bar(
                { x: left - 4, y: ends.left - 3 - index },
                { x: left + 11, y: ends.right - 2 },
                2,
                RUIN_COLORS.wood
            );
            this.sheet.box(left + 2, foot - 3, 1, 3, RUIN_COLORS.iron.light);
        }
    }

    /** No flames: only the fires of the camps one can breathe at have some. */
    embers({ x, y, isCold }) {
        const { wood } = RUIN_COLORS;
        const { middle, foot } = this.at({ x, y });
        for(const along of [-11, -7, 7, 11]) {
            this.sheet.disc(
                middle + along, this.footUnder(middle + along, y) - 2, 2.2, '#58604c', 1.8
            );
            this.sheet.box(
                middle + along - 1, this.footUnder(middle + along, y) - 4, 2, 1, '#98a080'
            );
        }
        this.sheet.disc(middle, foot - 1, 6, isCold ? '#a0a090' : '#6c3028', 2);
        this.sheet.bar({ x: middle - 6, y: foot - 3 }, { x: middle + 5, y: foot - 7 }, 3, wood);
        this.sheet.bar({ x: middle + 6, y: foot - 3 }, { x: middle - 5, y: foot - 7 }, 3, wood);
        if(isCold) return;
        for(const [along, up] of [[-4, 2], [0, 3], [3, 2], [1, 6]])
            this.sheet.box(middle + along, foot - up, 2, 1, RUIN_COLORS.flame.dark);
        this.flames.push({ x: middle, y: foot - 3, isEmber: true });
    }

    crates({ x, y, isSpilled, spots }) {
        const { left, foot } = this.at({ x, y });
        if(!isSpilled) {
            this.crate(left - 1, foot, 11);
            this.crate(left + 11, this.footUnder(left + 15, y), 8);
            return;
        }
        for(const [index, spot] of spots.entries()) {
            const place = this.at(spot);
            if(index === 0) this.openCrate(place.left, place.foot);
            else this.sheet.bar(
                { x: place.left, y: place.foot - 2 - index },
                { x: place.left + 7, y: place.foot - 2 },
                2,
                RUIN_COLORS.wood
            );
            this.sheet.box(place.left + 8, place.foot - 3, 2, 3, RUIN_COLORS.iron.light);
        }
    }

    crate(left, foot, size) {
        const { light, main, dark } = RUIN_COLORS.wood;
        this.sheet.box(left, foot - size, size, size, main);
        for(let at = 1; at < size - 1; at++) this.sheet.dot(left + at, foot - 1 - at, dark);
        this.sheet.box(left, foot - size, size, 1, light);
        this.sheet.box(left, foot - size, 1, size, light);
        this.sheet.box(left, foot - 1, size, 1, dark);
        this.sheet.box(left + size - 1, foot - size, 1, size, dark);
    }

    openCrate(left, foot) {
        const { light, dark } = RUIN_COLORS.wood;
        this.crate(left, foot, 9);
        this.sheet.box(left + 2, foot - 7, 6, 5, '#2c2018');
        this.sheet.bar({ x: left - 5, y: foot - 1 }, { x: left - 1, y: foot - 8 }, 1, { light });
        this.sheet.box(left + 2, foot - 2, 6, 1, dark);
    }
    //#endregion

    //#region [Stone]
    pillar({ x, y, top, isWhole }) {
        const { light, main, dark } = this.stone;
        const { middle, foot } = this.at({ x, y });
        const tones = [light, light, main, dark, main, main, dark];
        const roof = top * CELL + (isWhole ? 5 : 0);
        tones.forEach((color, along) => {
            const jag = isWhole ? 0 : Math.floor(this.chance(x, Math.floor(along / 2), 61) * 5);
            this.sheet.box(middle - 4 + along, roof + jag, 1, foot - roof - jag, color);
        });
        // the joints of the drums
        for(let row = foot - 11; row > roof + 6; row -= 9)
            this.sheet.box(middle - 4, row, 7, 1, dark);
        this.sheet.box(middle - 6, foot - 3, 11, 3, main);
        this.sheet.box(middle - 6, foot - 3, 11, 1, light);
        this.sheet.box(middle + 4, foot - 2, 1, 2, dark);
        if(isWhole) {
            this.sheet.box(middle - 6, roof, 11, 3, main);
            this.sheet.box(middle - 6, roof, 11, 1, light);
            this.sheet.box(middle - 5, roof + 3, 9, 1, dark);
        }
        this.moss(middle - 4, Math.max(roof + 6, foot - 9 - Math.floor(this.chance(x, y, 62) * 8)));
    }

    moss(x, y) {
        this.sheet.box(x, y, 3, 2, '#58a890');
        this.sheet.box(x, y + 2, 1, 2, '#58a890');
    }

    arch({ from, to, row, gone }) {
        const { light, main, dark } = this.stone;
        const roof = row * CELL;
        for(let x = from * CELL - 3; x < (to + 1) * CELL + 2; x++) {
            const edge = gone === null ? 99 : Math.abs(x - gone * CELL - 4);
            if(edge < 4 + this.chance(x, row, 63) * 3) continue;
            this.sheet.dot(x, roof, light);
            this.sheet.box(x, roof + 1, 1, 3, x % 13 === 0 ? dark : main);
            this.sheet.dot(x, roof + 4, dark);
        }
        this.moss(from * CELL + 9, roof);
    }

    /** A pillar that broke into its drums. */
    drums({ spots }) {
        const { light, main, dark } = this.stone;
        for(const [index, spot] of spots.entries()) {
            const { left, foot } = this.at(spot);
            const aside = Math.floor(this.chance(spot.x, index, 64) * 2);
            this.sheet.box(left + aside, foot - 6, 7, 6, main);
            this.sheet.box(left + aside, foot - 7, 6, 2, light);
            this.sheet.box(left + aside, foot - 3, 7, 1, dark);
            this.sheet.box(left + aside, foot - 1, 7, 1, dark);
            this.sheet.box(left + aside + 6, foot - 6, 1, 6, dark);
        }
    }

    steps({ blocks, isCracked }) {
        const { light, main, dark } = this.stone;
        const isThere = (x, y) => blocks.some(block => block.x === x && block.y === y);
        for(const { x, y } of blocks) {
            const { left, foot } = this.at({ x, y });
            const isTop = !isThere(x, y - 1);
            this.sheet.box(left, foot - CELL, CELL, CELL, main);
            this.sheet.box(left, foot - 1, CELL, 1, dark);
            if((x + y) % 2 === 0) this.sheet.box(left + CELL - 1, foot - CELL, 1, CELL, dark);
            if(isTop) this.sheet.box(left, foot - CELL, CELL, 2, light);
            if(!isThere(x - 1, y)) this.sheet.box(left, foot - CELL, 1, CELL, light);
            if(!isCracked || this.chance(x, y, 65) < 0.5) continue;
            this.sheet.bar(
                { x: left + 2, y: foot - 7 }, { x: left + 5, y: foot - 2 }, 1, { light: dark }
            );
        }
    }

    /** Asleep on its belly, the head on the ground before it. Places are those of a dragon that looks to the right;
     *  up: pixels over the steps. */
    dragon({ x, y, facing, hasHorn, hasWing, hasTail }) {
        const { middle, foot } = this.at({ x, y });
        const to = ([along, up]) => ({ x: middle + along * facing, y: foot - up });
        const tube = (points, from, until) => this.tube(points.map(to), from, until);
        const round = (along, up, wide, high) => ({ ...to([along, up]), wide, high });

        const tail = [[-14, 5], [-23, 3], [-30, 3], [-34, 8], [-31, 13], [-27, 13]];
        tube(hasTail ? tail : tail.slice(0, 3), 5, hasTail ? 1.4 : 2.6);
        if(hasTail) this.spade(to([-25, 13]), facing);
        for(const [along, up, high] of [[-20, 9, 4], [-15, 15, 5], [-9, 18, 5]])
            this.spike(to([along, up]), -3 * facing, high);
        for(const [along, up] of [[10, 15], [15, 13]]) this.spike(to([along, up]), -3 * facing, 4);

        tube([[4, 9], [12, 10], [20, 7]], 7, 4.5);
        this.solidShape([round(-4, 9, 16, 9.5)]);
        this.solidShape([round(-12, 6.5, 8, 6.5)]);
        tube([[-12, 2], [-3, 1.8]], 2.4, 1.8);
        tube([[5, 7], [9, 2], [16, 1.6]], 3.4, 1.8);
        this.wing(to, hasWing);
        this.dragonHead(to, round, hasHorn);
    }

    /** The point at the end of the tail. */
    spade({ x, y }, facing) {
        const { light, main, deep } = this.stone;
        for(let along = -1; along <= 6; along++) {
            const half = along < 2 ? along + 2 : Math.round((6 - along) * 0.8);
            for(let side = -half - 1; side <= half + 1; side++) {
                const isEdge = Math.abs(side) > half;
                const body = side < 0 ? light : main;
                this.sheet.dot(x + along * facing, y + side, isEdge ? deep : body);
            }
        }
    }

    dragonHead(to, round, hasHorn) {
        const { light, dark, deep } = this.stone;
        const horns = [[[24, 9], [19, 15], [13, 18], [9, 18]], [[21, 7], [15, 9], [11, 8]]];
        this.tube((hasHorn ? horns[0] : horns[0].slice(0, 2)).map(to), 2, hasHorn ? 0.6 : 1.7);
        this.solidShape([round(25, 6.5, 6, 5.5), round(31, 4.5, 6, 3.8), round(35, 4.5, 3, 3)]);
        this.tube(horns[1].map(to), 1.8, 0.6);
        // the brow, a closed eye, the mouth and a nostril
        for(const along of [24, 25, 26, 27, 28]) this.dotAt(to([along, 10]), light);
        for(const [along, up] of [[24, 7], [25, 6], [26, 6], [27, 6], [28, 7]])
            this.dotAt(to([along, up]), deep);
        for(let along = 27; along < 38; along++) this.dotAt(to([along, along < 30 ? 2 : 3]), deep);
        this.dotAt(to([35, 6]), deep);
        this.dotAt(to([30, 1]), dark);
    }

    /** Folded: an arm up to the wrist, and skin between the fingers that go back from there. */
    wing(to, isWhole) {
        const { light, deep, skin, dark } = this.stone;
        const wrist = [3, 28];
        const tips = [[-27, 17], [-20, 9], [-10, 6], [0, 7]];
        tips.slice(1).forEach((tip, index) => {
            if(!isWhole && index === 1) return;
            this.skinBetween(to, wrist, tips[index], tip, {
                edge: deep, skin: index % 2 === 0 ? skin : dark,
            });
        });
        for(const tip of tips) this.sheet.bar(to(wrist), to(tip), 1, { light });
        this.tube([[6, 11], [8, 19], wrist].map(to), 2.6, 1.6);
        this.spike(to([4, 29]), 0, 4);
    }

    /** One fold of a wing; its lower edge is drawn in like the cloth of an umbrella. */
    skinBetween(to, wrist, one, other, { edge, skin }) {
        const steps = 60;
        for(let across = 0; across <= steps; across++) {
            const part = across / steps;
            const reach = 1 - Math.sin(part * Math.PI) * 0.2;
            const end = [one[0] + (other[0] - one[0]) * part, one[1] + (other[1] - one[1]) * part];
            for(let down = 0; down <= steps; down++) {
                const far = down / steps * reach;
                const spot = [
                    wrist[0] + (end[0] - wrist[0]) * far, wrist[1] + (end[1] - wrist[1]) * far,
                ];
                this.dotAt(to(spot), down > steps - 3 ? edge : skin);
            }
        }
    }

    dotAt({ x, y }, color) {
        this.sheet.dot(x, y, color);
    }

    spike({ x, y }, lean, high) {
        const { light, main } = this.stone;
        for(let up = 0; up < high; up++) {
            const half = Math.max(0, Math.round((high - up) / 2) - 1);
            const middle = Math.round(x + lean * up / high);
            for(let side = -half; side <= half; side++)
                this.sheet.dot(middle + side, y - up, side === -half ? light : main);
        }
    }

    /** A bent limb, thick at its first point and thin at its last one: half the width in pixels. */
    tube(points, from, until) {
        const discs = [];
        const parts = points.length - 1;
        for(let step = 0; step <= parts * 8; step++) {
            const index = Math.min(parts - 1, Math.floor(step / 8));
            const part = step / 8 - index;
            const size = from + (until - from) * step / (parts * 8);
            const x = points[index].x + (points[index + 1].x - points[index].x) * part;
            const y = points[index].y + (points[index + 1].y - points[index].y) * part;
            discs.push({ x, y, wide: size, high: size });
        }
        this.solidShape(discs);
    }

    /** Rounds melted into one body of stone, lit from above, with a dark line where it lies on another one. */
    solidShape(rounds) {
        const { light, main, dark, deep } = this.stone;
        const isIn = (x, y) => rounds.some(
            one => ((x - one.x) / one.wide) ** 2 + ((y - one.y) / one.high) ** 2 <= 1
        );
        const edge = 2;
        const left = Math.floor(Math.min(...rounds.map(({ x, wide }) => x - wide))) - edge;
        const right = Math.ceil(Math.max(...rounds.map(({ x, wide }) => x + wide))) + edge;
        const top = Math.floor(Math.min(...rounds.map(({ y, high }) => y - high))) - edge;
        const bottom = Math.ceil(Math.max(...rounds.map(({ y, high }) => y + high))) + edge;
        for(let y = top; y <= bottom; y++) {
            for(let x = left; x <= right; x++) {
                if(isIn(x, y)) {
                    const isLow = !isIn(x, y + 2);
                    const color = isLow ? dark : main;
                    this.sheet.dot(x, y, isIn(x, y - 2) ? color : light);
                }
                else if(isIn(x, y + 1) || isIn(x - 1, y) || isIn(x + 1, y))
                    this.sheet.dot(x, y, deep);
            }
        }
    }

    lamp({ x, y, tall, isLit, isFallen }) {
        const { iron } = RUIN_COLORS;
        const { middle, foot } = this.at({ x, y });
        if(isFallen) {
            const ends = {
                left: this.footUnder(middle - 10, y), right: this.footUnder(middle + 8, y),
            };
            this.sheet.bar(
                { x: middle - 10, y: ends.left - 2 }, { x: middle + 8, y: ends.right - 3 }, 2, iron
            );
            this.sheet.box(middle + 8, ends.right - 6, 3, 6, iron.main);
            this.sheet.box(middle + 8, ends.right - 6, 1, 6, iron.light);
            return;
        }
        const top = foot - tall * CELL + 4;
        this.sheet.box(middle - 1, top, 2, foot - top, iron.main);
        this.sheet.box(middle - 1, top, 1, foot - top, iron.light);
        this.sheet.box(middle - 3, foot - 2, 6, 2, iron.main);
        this.sheet.box(middle - 4, top - 1, 8, 2, iron.light);
        this.sheet.box(middle - 3, top + 1, 6, 1, iron.dark);
        if(isLit) this.flames.push({ x: middle, y: top - 1 });
    }
    //#endregion

    //#region [Library]
    shelf({ x, y, wide, high, isFallen }) {
        if(isFallen) {
            this.fallenShelf(x, y + high - 1, wide);
            return;
        }
        const { light, main, dark } = RUIN_COLORS.wood;
        const left = x * CELL;
        const top = y * CELL;
        this.sheet.box(left, top, wide * CELL, high * CELL, '#3c2c24');
        for(let row = 0; row < high; row++) {
            for(let column = 0; column < wide; column++) this.books(x + column, y + row);
            this.sheet.box(left, top + row * CELL + 7, wide * CELL, 1, main);
        }
        this.sheet.box(left, top, wide * CELL, 1, light);
        this.sheet.box(left, top, 2, high * CELL, main);
        this.sheet.box(left, top, 1, high * CELL, light);
        this.sheet.box(left + wide * CELL - 2, top, 2, high * CELL, dark);
    }

    /** As many as the tile has: a full row, a few that lean, or none. */
    books(x, y) {
        const letter = this.cave.ruins.tiles.get(y * this.cave.width + x);
        if(letter !== 'o' && letter !== 'w') return;
        const foot = (y + 1) * CELL - 1;
        const most = letter === 'o' ? 4 : 2;
        for(let index = 0; index < most; index++) {
            const high = 4 + Math.floor(this.chance(x * 7 + index, y, 71) * 3);
            const color = this.pick(RUIN_COLORS.books, x * 5 + index, y, 72);
            this.sheet.box(x * CELL + index * 2, foot - high, 2, high, color);
            this.sheet.box(
                x * CELL + index * 2 + 1, foot - high, 1, high, mixed(color, '#1c1420', 0.35)
            );
        }
        if(letter === 'w')
            this.sheet.bar(
                { x: x * CELL + 4, y: foot - 1 },
                { x: x * CELL + 6, y: foot - 5 },
                1,
                { light: RUIN_COLORS.books[5] }
            );
    }

    fallenShelf(x, y, wide) {
        const { wood, books } = RUIN_COLORS;
        const left = x * CELL - 3;
        const foot = (y + 1) * CELL;
        const right = left + wide * CELL + 6;
        for(const up of [13, 8, 3])
            this.sheet.bar(
                { x: left, y: foot - up }, { x: right, y: foot - Math.ceil(up / 2) }, 2, wood
            );
        for(const along of [0, 9, 19])
            this.sheet.bar(
                { x: left + along, y: foot - 13 + along / 4 },
                { x: left + along + 1, y: foot - 1 },
                2,
                wood
            );
        for(let index = 0; index < 7; index++) {
            const at = left - 5 + index * 6;
            const color = this.pick(books, index, x, 73);
            this.sheet.box(at, foot - 2, 4, 2, color);
            this.sheet.box(at, foot - 1, 4, 1, '#e8dcb8');
        }
    }

    candle({ x, y }) {
        const { middle, foot } = this.at({ x, y });
        this.sheet.box(middle - 1, foot - 4, 2, 4, '#f4ecd0');
        this.sheet.box(middle - 2, foot - 1, 5, 1, RUIN_COLORS.iron.main);
        this.flames.push({ x: middle, y: foot - 4 });
    }
    //#endregion

    /** A chest is drawn with the things of the cave: it opens. */
    chest() {}

    /** A cup or a few coins. */
    treasure({ x, y }) {
        const { left, middle, foot } = this.at({ x, y });
        const { light, main, dark } = RUIN_COLORS.gold;
        if(this.chance(x, y, 81) < 0.5) {
            this.sheet.box(middle - 3, foot - 8, 6, 4, main);
            this.sheet.box(middle - 3, foot - 8, 1, 4, light);
            this.sheet.box(middle - 2, foot - 4, 4, 1, dark);
            this.sheet.box(middle - 1, foot - 3, 2, 2, main);
            this.sheet.box(middle - 2, foot - 1, 4, 1, dark);
            return;
        }
        for(const [along, up] of [[0, 2], [4, 2], [2, 4]]) {
            this.sheet.box(left + along, foot - up, 4, 2, main);
            this.sheet.box(left + along, foot - up, 2, 1, light);
            this.sheet.box(left + along + 3, foot - up + 1, 1, 1, dark);
        }
    }
}

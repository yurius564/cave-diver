/** The dark over the cave. A lamp lights only what it can see; what was lit once stays dimly on the picture. Where the
 *  light of two lamps meets, the brighter one shows: their rings cut each other sharply.
 *  The open ways get the full light. Rock gets it from the open place beside it: its face as much as the way, and
 *  behind the face quickly less. */

// light: how much of the light of a way the rock behind its face gets, 0 to 1; pixels: face, one band, and all bands
const WALL = { light: 0.6, face: 2, band: 3, deep: 26 };
const DEEP_ROCK = 255;              // rock too far from any way
const SHADES = 256;                 // from no dark at all to nothing but dark
const RINGS = 1024;                 // steps from the middle of a lamp to its edge, by the square of the way
const NO_LIGHT = 255;               // a step where the lamp shows nothing any more
const FAINT = 0.05;                 // less light than this shows nothing and is not remembered
const CORNER_SLACK = 1.5;           // pixels a view may go on: the rays end between two pixels
const WIDEST = 170;                 // pixels a lamp may reach
const DAY = { reach: 76, power: 1 };        // pixels the day reaches into the mouth of the cave, and how bright it is there

class Light {
    constructor(view) {
        this.view = view;
        this.$dark = document.createElement('canvas');
        this.ctx = brushOf(this.$dark);
        this.measureCircle();
        this.rockShades = Light.makeRockShades();
        this.rings = new Map();             // for every power of a lamp
    }

    /** Way and direction from the middle of a circle to each of its pixels. */
    measureCircle() {
        this.side = WIDEST * 2 + 1;
        this.ways = new Float32Array(this.side ** 2);
        this.rays = new Uint16Array(this.side ** 2);
        for(let y = -WIDEST; y <= WIDEST; y++) {
            for(let x = -WIDEST; x <= WIDEST; x++) {
                const at = (y + WIDEST) * this.side + x + WIDEST;
                const turn = Math.atan2(y, x) / (Math.PI * 2) + 1;
                this.ways[at] = Math.hypot(x, y);
                this.rays[at] = Math.round(turn * SIGHT.rays) % SIGHT.rays;
            }
        }
    }

    resize(width, height) {
        this.$dark.width = width;
        this.$dark.height = height;
        this.shade = this.ctx.createImageData(width, height);
        this.pixels = new Uint32Array(this.shade.data.buffer);
    }

    /** The dark is one color, there is only more or less of it. A whole pixel is one number. */
    static pixelOf(shade) {
        const parts = Uint8Array.of(...LIGHT.color, shade);
        return new Uint32Array(parts.buffer)[0];
    }

    //#region [Cave]
    show(dive) {
        this.dive = dive;
        this.cave = dive.cave;
        this.width = dive.cave.width * CELL;
        this.height = dive.cave.height * CELL;
        this.depths = new Map();            // of the lamps that never move
        this.daylight = this.dayAt(this.mouth());
        this.eye = null;
        this.measureRock();
        this.recall();
    }

    /** For every pixel of rock: how deep it lies, and the nearest pixel of an open way. */
    measureRock() {
        const size = this.width * this.height;
        this.deep = new Uint8Array(size);
        this.toOpenX = new Int8Array(size);
        this.toOpenY = new Int8Array(size);
        const { cave } = this;
        this.shores = new Uint8Array(cave.width * cave.height);
        for(let row = 0; row < cave.height; row++) {
            for(let column = 0; column < cave.width; column++) {
                if(this.isShore(column, row)) this.shores[row * cave.width + column] = 1;
            }
        }
        for(let row = 0; row < cave.height; row++) {
            for(let column = 0; column < cave.width; column++) {
                if(!cave.isSolid(column, row)) continue;
                const shores = this.shoresNear(column, row);
                this.measureTile(column, row, shores);
            }
        }
    }

    /** An open tile that touches rock: the nearest open pixel of any rock lies in one of these. */
    isShore(column, row) {
        const { cave } = this;
        if(cave.isSolid(column, row)) return false;
        for(let y = row - 1; y <= row + 1; y++) {
            for(let x = column - 1; x <= column + 1; x++) if(cave.isSolid(x, y)) return true;
        }
        return false;
    }

    shoresNear(column, row) {
        const { cave, shores } = this;
        const reach = Math.ceil(WALL.deep / CELL);
        const open = [];
        const first = { x: Math.max(0, column - reach), y: Math.max(0, row - reach) };
        const last = {
            x: Math.min(cave.width - 1, column + reach),
            y: Math.min(cave.height - 1, row + reach)
        };
        for(let y = first.y; y <= last.y; y++) {
            for(let x = first.x; x <= last.x; x++) {
                if(shores[y * cave.width + x]) open.push({ left: x * CELL, top: y * CELL });
            }
        }
        return open;
    }

    measureTile(column, row, open) {
        const last = CELL - 1;
        if(open.length === 0) {
            for(let y = row * CELL; y <= row * CELL + last; y++) {
                const from = y * this.width + column * CELL;
                this.deep.fill(DEEP_ROCK, from, from + CELL);
            }
            return;
        }
        for(let y = row * CELL; y <= row * CELL + last; y++) {
            for(let x = column * CELL; x <= column * CELL + last; x++) {
                const at = y * this.width + x;
                let nearest = WALL.deep + 1;
                for(const { left, top } of open) {
                    const dx = Math.max(left, Math.min(left + last, x)) - x;
                    const dy = Math.max(top, Math.min(top + last, y)) - y;
                    const way = Math.sqrt(dx * dx + dy * dy);
                    if(way >= nearest) continue;
                    nearest = way;
                    this.toOpenX[at] = dx;
                    this.toOpenY[at] = dy;
                }
                this.deep[at] = nearest > WALL.deep ? DEEP_ROCK : Math.ceil(nearest);
            }
        }
    }

    /** The tile over the opening in the grass that is nearest to the camp. */
    mouth() {
        const { cave, dive } = this;
        let nearest = dive.home.x;
        let least = Infinity;
        for(let x = 0; x < cave.width; x++) {
            const way = Math.abs(x - dive.home.x);
            if(cave.isSolid(x, CAVE.surface) || way >= least) continue;
            nearest = x;
            least = way;
        }
        return { x: nearest, y: CAVE.surface - 1 };
    }

    /** The day as a lamp in the opening: it shines in round, and only as far as somebody could look in. */
    dayAt({ x, y }) {
        const { cave } = this;
        // seen from the foot of the narrow shaft, or only a thin beam would come through
        let foot = y + 1;
        while(cave.isSolid(x - 1, foot) && cave.isSolid(x + 1, foot) && !cave.isSolid(x, foot + 1)) foot++;
        const middle = (x + 0.5) * CELL;
        const eye = { x: Math.floor(middle), y: Math.floor((foot + 0.5) * CELL) };
        return {
            x: middle,
            y: CAVE.surface * CELL,
            eye,
            radius: DAY.reach,
            power: DAY.power,
            depths: this.depthsFrom(eye)
        };
    }

    /** What was seen before this visit is kept in tiles (`dive.seen`); from here on every pixel counts. */
    recall() {
        const { cave, dive } = this;
        this.memory = new Uint8Array(this.width * this.height);
        this.still = new Uint32Array(this.width * this.height);
        for(let row = 0; row < cave.height; row++) {
            for(let column = 0; column < cave.width; column++) {
                const cell = row * cave.width + column;
                if(!dive.seen[cell]) continue;
                for(let y = row * CELL; y < (row + 1) * CELL; y++) {
                    const from = y * this.width + column * CELL;
                    this.memory.fill(1, from, from + CELL);
                }
            }
        }
        for(let row = 0; row < cave.height; row++) {
            for(let column = 0; column < cave.width; column++) this.settle(column, row);
        }
    }

    /** A tile without any lamp: open places dim, black where nobody was, and bright under the sky. */
    settle(column, row) {
        const { deep, memory, still } = this;
        const { levels, seen, unseen } = LIGHT;
        const isSky = row < CAVE.surface;
        const known = Light.pixelOf(isSky ? levels[0] : seen);
        const black = Light.pixelOf(unseen);
        for(let y = row * CELL; y < (row + 1) * CELL; y++) {
            for(let x = column * CELL; x < (column + 1) * CELL; x++) {
                const place = y * this.width + x;
                const isKnown = isSky || memory[place] === 1;
                still[place] = isKnown && deep[place] === 0 ? known : black;
            }
        }
    }
    //#endregion

    //#region [Lamps]
    /** The lamp of the diver, and everything that glows and was found. */
    lamps() {
        const { dive, cave, view } = this;
        const lamps = [this.ownLamp(), this.daylight, ...this.bodyLamp()];
        cave.things.forEach((thing, index) => {
            const x = (thing.x + 0.5) * CELL;
            const y = (thing.y + 0.3) * CELL;
            // most things of a cave are far away
            if(!view.isShown(x, y, 60)) return;
            const glow = this.glowOf(thing, index);
            const isFound = dive.seen[thing.y * cave.width + thing.x] === 1;
            if(glow === 0 || !isFound || dive.gone.has(index)) return;
            const eye = { x: Math.floor(x), y: Math.floor(y) };
            if(!this.depths.has(index)) this.depths.set(index, this.depthsFrom(eye));
            const flicker = Math.sin(view.idle / 170 + index) * 1.5;
            const power = thing.kind === 'camp' ? 1.2 : 0.75;
            const radius = glow + flicker;
            lamps.push({ x, y, eye, radius, power, depths: this.depths.get(index) });
        });
        return lamps;
    }

    depthsFrom({ x, y }) {
        return Sight.depths(this.cave, x + 0.5, y + 0.5, WIDEST);
    }

    glowOf(thing, index) {
        const { dive, view } = this;
        const cold = dive.lit.has(index) ? 30 : 0;
        const glows = {
            camp: view.isBurning(index) ? 54 : cold,
            glow: 20,
            core: 46,
            treasure: 30,
            ore: thing.ore === 'gem' ? 14 : 0
        };
        return glows[thing.kind] ?? 0;
    }

    ownLamp() {
        const { dive, cave, view } = this;
        const { body, foot, spot, fallen, now, idle } = view;
        const flicker = Math.sin(idle / 140) * 1.5;
        const gone = fallen ? Math.min(1, (now - fallen.start) / FAINTING.time) * FAINTING.dim : 0;
        // the light comes from the head, or from lower down where the head touches the rock
        const heights = fallen ? [4] : [9, 4];
        const column = Math.floor(foot.x / CELL);
        const isFree = height => !cave.isSolid(column, Math.floor((foot.y - height) / CELL));
        const height = heights.find(isFree) ?? 4;
        const eye = { x: foot.x, y: foot.y - height };
        if(this.eye?.x !== eye.x || this.eye?.y !== eye.y) {
            this.eye = eye;
            this.ownDepths = this.depthsFrom(eye);
        }
        return {
            // the rings go along with the diver, and do not jump from pixel to pixel
            x: spot.x + body.facing * 5,
            y: spot.y - height,
            eye,
            radius: Math.min(WIDEST - 8, dive.lampReach * (1 - gone) + flicker),
            power: 1.5,
            depths: this.ownDepths
        };
    }

    /** In a dip the lamp is over the edge and leaves the body dark: there a small light around the body joins it. */
    bodyLamp() {
        const { cave, view } = this;
        const { foot, spot } = view;
        const y = foot.y - 4;
        const column = Math.floor(foot.x / CELL);
        const row = Math.floor(y / CELL);
        const isInDip = cave.isSolid(column - 1, row) || cave.isSolid(column + 1, row);
        if(!isInDip || cave.isSolid(column, row)) return [];
        const eye = { x: foot.x, y };
        if(this.low?.x !== eye.x || this.low?.y !== eye.y) this.low = { ...eye, depths: this.depthsFrom(eye) };
        return [{ x: spot.x, y: spot.y - 4, eye, radius: 20, power: 1.6, depths: this.low.depths }];
    }

    /** The shade of every step from the middle of a lamp to its edge. */
    ringsOf(power) {
        if(this.rings.has(power)) return this.rings.get(power);
        const { levels, seen } = LIGHT;
        const last = levels.length - 1;
        const shades = Uint8Array.from({ length: RINGS }, (none, step) => {
            const light = Math.min(1, (1 - Math.sqrt(step / RINGS)) * power);
            if(light <= FAINT) return NO_LIGHT;
            const level = Math.floor((1 - light) * last + 0.4);
            return Math.min(seen, levels[Math.min(last, level)]);
        });
        this.rings.set(power, shades);
        return shades;
    }

    /** Lights the open pixels a lamp can see, where no other lamp is brighter, and remembers them. */
    addLamp({ x, y, eye, radius, power, depths }) {
        const { deep, memory, still, ways, rays, side, view } = this;
        const { data } = this.shade;
        const seen = Light.pixelOf(LIGHT.seen);
        const shades = this.ringsOf(power);
        const stepsPerPixel = RINGS / radius ** 2;
        const top = Math.max(0, view.top, Math.ceil(y - radius));
        const bottom = Math.min(this.height, view.top + VIEW.height, Math.floor(y + radius) + 1);
        for(let row = top; row < bottom; row++) {
            const down = (row - y) ** 2;
            const half = Math.sqrt(Math.max(0, radius ** 2 - down));
            const left = Math.max(0, view.left, Math.ceil(x - half));
            const right = Math.min(this.width, view.left + VIEW.width, Math.floor(x + half) + 1);
            const line = row * this.width;
            const circle = (row - eye.y + WIDEST) * side - eye.x + WIDEST;
            const screen = (row - view.top) * VIEW.width - view.left;
            for(let column = left; column < right; column++) {
                const place = line + column;
                if(deep[place] !== 0) continue;
                const along = column - x;
                const shade = shades[Math.floor((along * along + down) * stepsPerPixel)];
                // past the last step there is no shade at all
                if(shade === NO_LIGHT || shade === undefined) continue;
                const spot = circle + column;
                if(ways[spot] > depths[rays[spot]] + CORNER_SLACK) continue;
                if(memory[place] === 0) {
                    memory[place] = 1;
                    if(row >= CAVE.surface * CELL) still[place] = seen;
                }
                const at = (screen + column) * 4 + 3;
                if(shade < data[at]) data[at] = shade;
            }
        }
    }
    //#endregion

    //#region [Dark]
    draw(ctx) {
        const { view } = this;
        this.shadeStill();
        for(const lamp of this.lamps()) this.addLamp(lamp);
        this.shadeRock();
        this.ctx.putImageData(this.shade, 0, 0);
        this.cover(ctx);
    }

    /** The dark of this picture once more, on any canvas that has the place of the cave. */
    cover(ctx) {
        ctx.drawImage(this.$dark, this.view.left, this.view.top);
    }

    /** The part of the cave in view without the lamps. The sky over it has no shade, and what is under it is black. */
    shadeStill() {
        const { pixels, still, view } = this;
        const { width, height } = VIEW;
        const clear = Light.pixelOf(0);
        const black = Light.pixelOf(LIGHT.unseen);
        for(let y = 0; y < height; y++) {
            const row = y + view.top;
            const first = y * width;
            if(row < 0 || row >= this.height) {
                pixels.fill(row < 0 ? clear : black, first, first + width);
                continue;
            }
            const line = row * this.width + view.left;
            pixels.set(still.subarray(line, line + width), first);
        }
    }

    /** The rock takes the shade of the nearest open pixel, darker with every band behind its face. */
    shadeRock() {
        const { deep, toOpenX, toOpenY, rockShades, view } = this;
        const { data } = this.shade;
        const { width } = VIEW;
        const right = width - 1;
        const bottom = Math.min(VIEW.height, this.height - view.top) - 1;
        for(let y = Math.max(0, -view.top); y <= bottom; y++) {
            const line = (y + view.top) * this.width + view.left;
            const first = y * width;
            for(let x = 0; x <= right; x++) {
                const place = line + x;
                const depth = deep[place];
                if(depth === 0 || depth === DEEP_ROCK) continue;
                const openX = Math.max(0, Math.min(right, x + toOpenX[place]));
                const openY = Math.max(0, Math.min(bottom, y + toOpenY[place]));
                const shade = data[(openY * width + openX) * 4 + 3];
                data[(first + x) * 4 + 3] = rockShades[depth * SHADES + shade];
            }
        }
    }

    /** The shade of rock for every depth and every shade of the way beside it. */
    static makeRockShades() {
        const shades = new Uint8ClampedArray((WALL.deep + 1) * SHADES);
        for(let depth = 0; depth <= WALL.deep; depth++) {
            for(let shade = 0; shade < SHADES; shade++) {
                shades[depth * SHADES + shade] = Light.rockShade(shade, depth);
            }
        }
        return shades;
    }

    static rockShade(shade, depth) {
        if(depth <= WALL.face) return shade;
        const band = Math.floor((depth - WALL.face - 1) / WALL.band);
        const bands = Math.ceil((WALL.deep - WALL.face) / WALL.band);
        const part = WALL.light * (1 - band / bands);
        return LIGHT.unseen - (LIGHT.unseen - shade) * part;
    }
    //#endregion
}

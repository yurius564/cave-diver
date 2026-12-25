/** The dark over the cave. A lamp lights only what it can see; what was lit once stays dimly on the picture.
 *  The open ways get the full light. Rock gets it from the open place beside it: its face as much as the way, and
 *  behind the face quickly less. */

// light: how much of the light of a way the rock behind its face gets, 0 to 1; pixels: face, one band, and all bands
const WALL = { light: 0.6, face: 2, band: 3, deep: 26 };
const DEEP_ROCK = 255;              // rock too far from any way
const FAINT = 0.05;                 // less light than this shows nothing and is not remembered
const CORNER_SLACK = 1.5;           // pixels a view may go on: the rays end between two pixels
const WIDEST = 170;                 // pixels a lamp may reach
const DAY = { reach: 76, power: 1 };        // pixels the day reaches into the mouth of the cave, and how bright it is there

class Light {
    constructor(view) {
        this.view = view;
        this.$dark = document.createElement('canvas');
        this.ctx = this.$dark.getContext('2d');
        this.measureCircle();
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
        this.bright = new Float32Array(width * height);
        this.shade = this.ctx.createImageData(width, height);
        // the color of the dark never changes, only how much of it there is
        const { data } = this.shade;
        for(let at = 0; at < data.length; at += 4) data.set(LIGHT.color, at);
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
    }
    //#endregion

    //#region [Lamps]
    /** The lamp of the diver, and everything that glows and was found. */
    lamps() {
        const { dive, cave, view } = this;
        const lamps = [this.ownLamp(), this.daylight];
        cave.things.forEach((thing, index) => {
            const glow = this.glowOf(thing, index);
            const isFound = dive.seen[thing.y * cave.width + thing.x] === 1;
            const x = (thing.x + 0.5) * CELL;
            const y = (thing.y + 0.3) * CELL;
            if(glow === 0 || !isFound || dive.gone.has(index) || !view.isShown(x, y, 60)) return;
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
        const { body, fallen, now, idle } = view;
        const flicker = Math.sin(idle / 140) * 1.5;
        const gone = fallen ? Math.min(1, (now - fallen.start) / FAINTING.time) * FAINTING.dim : 0;
        // the light comes from the head, or from lower down where the head touches the rock
        const heights = fallen ? [4] : [9, 4];
        const column = Math.floor(body.x / CELL);
        const isFree = height => !cave.isSolid(column, Math.floor((body.y - height) / CELL));
        const height = heights.find(isFree) ?? 4;
        const eye = { x: Math.floor(body.x), y: Math.floor(body.y - height) };
        if(this.eye?.x !== eye.x || this.eye?.y !== eye.y) {
            this.eye = eye;
            this.ownDepths = this.depthsFrom(eye);
        }
        return {
            x: body.x + body.facing * 5,
            y: body.y - height,
            eye,
            radius: Math.min(WIDEST - 8, dive.lampReach * (1 - gone) + flicker),
            power: 1.5,
            depths: this.ownDepths
        };
    }

    /** Adds the light of a lamp to the open pixels it can see, and remembers them. */
    addLamp({ x, y, eye, radius, power, depths }) {
        const { bright, deep, memory, ways, rays, side, view } = this;
        const left = Math.max(0, view.left, Math.ceil(x - radius));
        const right = Math.min(this.width, view.left + VIEW.width, Math.floor(x + radius) + 1);
        const top = Math.max(0, view.top, Math.ceil(y - radius));
        const bottom = Math.min(this.height, view.top + VIEW.height, Math.floor(y + radius) + 1);
        for(let row = top; row < bottom; row++) {
            const line = row * this.width;
            const circle = (row - eye.y + WIDEST) * side - eye.x + WIDEST;
            const screen = (row - view.top) * VIEW.width - view.left;
            for(let column = left; column < right; column++) {
                if(deep[line + column] !== 0) continue;
                const spot = circle + column;
                if(ways[spot] > depths[rays[spot]] + CORNER_SLACK) continue;
                const part = 1 - Math.sqrt((column - x) ** 2 + (row - y) ** 2) / radius;
                if(part <= 0) continue;
                const amount = part * power;
                bright[screen + column] += amount;
                if(amount > FAINT) memory[line + column] = 1;
            }
        }
    }
    //#endregion

    //#region [Dark]
    draw(ctx) {
        const { view } = this;
        this.bright.fill(0);
        for(const lamp of this.lamps()) this.addLamp(lamp);
        this.shadeWays();
        this.shadeRock();
        this.ctx.putImageData(this.shade, 0, 0);
        ctx.drawImage(this.$dark, view.left, view.top);
    }

    /** The open places: bright in rings around the lamps, dim where nobody is, black where nobody was. */
    shadeWays() {
        const { bright, deep, memory, view } = this;
        const { data } = this.shade;
        const { levels, seen, unseen } = LIGHT;
        const last = levels.length - 1;
        const ground = CAVE.surface * CELL;
        for(let y = 0; y < VIEW.height; y++) {
            const row = y + view.top;
            const day = row < ground ? 1 : 0;
            for(let x = 0; x < VIEW.width; x++) {
                const at = y * VIEW.width + x;
                const place = row * this.width + x + view.left;
                let shade = unseen;
                const isKnown = row < ground || (row < this.height && memory[place] === 1);
                if(isKnown && deep[place] === 0) {
                    const light = Math.min(1, bright[at] + day);
                    const step = Math.floor((1 - light) * last + 0.4);
                    shade = light <= FAINT ? seen : Math.min(seen, levels[Math.min(last, step)]);
                }
                data[at * 4 + 3] = shade;
            }
        }
    }

    /** The rock takes the shade of the nearest open pixel, darker with every band behind its face. */
    shadeRock() {
        const { deep, toOpenX, toOpenY, view } = this;
        const { data } = this.shade;
        const right = VIEW.width - 1;
        const bottom = Math.min(VIEW.height, this.height - view.top) - 1;
        for(let y = 0; y <= bottom; y++) {
            const line = (y + view.top) * this.width + view.left;
            for(let x = 0; x <= right; x++) {
                const depth = deep[line + x];
                if(depth === 0 || depth === DEEP_ROCK) continue;
                const openX = Math.max(0, Math.min(right, x + toOpenX[line + x]));
                const openY = Math.max(0, Math.min(bottom, y + toOpenY[line + x]));
                const shade = data[(openY * VIEW.width + openX) * 4 + 3];
                data[(y * VIEW.width + x) * 4 + 3] = Light.rockShade(shade, depth);
            }
        }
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

/** Draws the cavern around the diver: rock once, the rest every frame, as flat silhouettes under the rings of the lamp. */

// drawn pixels in the window (`View.resize`), and how many it should show at least
const VIEW = { width: 320, height: 180, least: { width: 400, height: 200 } };
const ZONES = LOOK.zones;

const TORCHES = [-25, -7, 4, 23, 31, 35, 39, -31, 43];     // tiles from the mine mouth, one more for every layer
// where the things lie on the stall, in pixels, and how dark they are while they can't be made
const STALL = { columns: 5, first: 7, apart: 10, shelves: [22, 34], dark: 0.45 };
const SMITH_STEPS = [0, 0, 0, 0, 0, 1, 2, 2, 1];
const WATER = LOOK.water;
const WOOD = LOOK.wood;
const INK = '#0c1230';
const LIGHT = LOOK.light;
// the camera: how much larger the cave may get, s for the way there, and the depth in tiles where it starts and ends
const ZOOM = { most: 1.28, time: 0.6, from: { down: 4, up: 2 } };
// piles of kept things: how many lie in each row for 1, 2, 3... of a kind, and how far they cover each other
const PILE = {
    rows: [[1], [2], [2, 1], [2, 1], [3, 2], [3, 2], [3, 2], [3, 2, 1]],
    over: { x: 3, y: 4 },
    gap: 4
};
const DEEP_WATER = 0.55;
const VEIL = 0.16;
const HURT_TIME = 280;                              // ms the hurt pose shows
const FAINTING = { time: 1400, dim: 0.75 };             // ms you lie where you fell, and how much light goes meanwhile
const MOLE_STEPS = [0, 0, 0, 1, 0, 0, 0, 1, 2];     // a mole sniffs, and blinks now and then
const FIND_STEPS = [0, 0, 0, 0, 1, 2];              // frames of a find that moves: mostly still
const ORE_COLORS = {
    coal: '#b3b8d0', copper: '#ff9a5c', silver: '#e6eef7', gold: '#ffd75a', cobalt: '#5a8cff', gem: '#8af0e0',
    ruby: '#ff4a6a',
    core: '#ff9a4a', glass: '#f2a0c8', cork: '#c08a58', ice: '#a8dcff', iron: '#8a93a8', pearl: '#b8e08a', slab: '#a89a80',
    moss: '#7cc85c', geode: '#c050c8', ember: '#d0603a', lode: '#4fb8e6'
};
// a plain block for everything that has no drawing yet
const BLOCK = { w: 8, h: 8, frames: 1 };
const BLOCK_COLORS = { ...ORE_COLORS, bell: '#d8fbf2', lever: '#e0aa6a' };

class View {
    // both in whole drawn pixels
    static POP = [
        { transform: 'translateY(calc(var(--px) * -2))', easing: 'steps(1)' },
        { transform: 'translateY(calc(var(--px) * -1))', easing: 'steps(1)' },
        { transform: 'none' }
    ];
    static SHAKE = [
        { transform: 'translateX(calc(var(--px) * -1))', easing: 'steps(1)' },
        { transform: 'translateX(var(--px))', easing: 'steps(1)' },
        { transform: 'none' }
    ];

    constructor($cvn, $signs) {
        this.$cvn = $cvn;
        this.ctx = $cvn.getContext('2d');
        this.sheet = new Image();
        this.sheet.src = 'assets/art/art.png';
        this.light = new Light(this);
        this.bits = [];
        this.labels = [];
        this.isMapOpen = false;
        this.themes = new Themes(this);
        this.dangers = typeof DangerView === 'function' ? new DangerView(this) : null;
        this.under = 0;          // pixels the view may go below the cave: a phone has its card there
        this.signs = new Signs(this, $signs);
        this.near = 0;           // how close the camera is, 0 to 1
        this.window = { width: VIEW.width, height: VIEW.height };
        this.pixel = 1;
        this.cavePixel = 1;
        this.resize(VIEW.width, VIEW.height);
    }

    /** The cave fills the window. */
    resize(width, height) {
        VIEW.width = width;
        VIEW.height = height;
        this.$cvn.width = width;
        this.$cvn.height = height;
        this.$cvn.style.setProperty('--view-width', width);
        this.$cvn.style.setProperty('--view-height', height);
        this.light.resize(width, height);
    }

    /** The window in its own pixels, and the pixels of the interface: at the camp the cave has the same. */
    fit(width, height, pixel) {
        this.window = { width, height };
        this.pixel = pixel;
        this.signs.resize(Math.ceil(width / pixel), Math.ceil(height / pixel));
        this.setNear(this.isNear ? 1 : 0);
    }

    /** Pixels of the window for one of the cave, near the diver: whole pixels of the screen, about a quarter more. */
    get nearPixel() {
        const screen = window.devicePixelRatio || 1;
        const own = Math.round(this.pixel * screen);
        return Math.max(own + 1, Math.floor(own * ZOOM.most)) / screen;
    }

    get isNear() {
        const { depth } = this.dive ?? { depth: 0 };
        const edge = this.near > 0.5 ? ZOOM.from.up : ZOOM.from.down;
        return depth > edge;
    }

    /** Under ground the camera goes a little closer to the diver, at the camp it goes back. */
    glide(seconds) {
        const goal = this.isNear ? 1 : 0;
        if(this.near === goal) return;
        const step = FX.isStill ? 1 : seconds / ZOOM.time;
        const near = this.near < goal ? Math.min(goal, this.near + step) : Math.max(goal, this.near - step);
        this.setNear(near);
    }

    /** near: 0 as wide as the interface, 1 close to the diver. */
    setNear(near) {
        this.near = near;
        const eased = near * near * (3 - 2 * near);
        this.cavePixel = this.pixel + (this.nearPixel - this.pixel) * eased;
        const { width, height } = this.window;
        this.$cvn.style.setProperty('--cave-px', `${this.cavePixel}px`);
        this.resize(Math.ceil(width / this.cavePixel), Math.ceil(height / this.cavePixel));
    }

    show(dive) {
        this.dive = dive;
        this.cave = dive.cave;
        this.$rock = new Rock(dive.cave).paint();
        this.light.show(dive);
        this.bits = [];
        this.labels = [];
        const { x, y } = dive.diver;
        this.at = { x, y };
    }

    //#region [Frame]
    draw(now, seconds) {
        this.now = now;
        // the clock of everything that only sways, glows or flickers
        this.idle = FX.isStill ? 0 : now;
        const { ctx } = this;
        this.glide(seconds);
        this.follow(seconds);
        this.left = Math.round(Math.max(0, Math.min(this.$rock.width - VIEW.width, this.at.x - VIEW.width / 2)));
        const lowest = this.$rock.height - VIEW.height + Math.round(this.under * this.pixel / this.cavePixel);
        this.top = Math.round(Math.max(0, Math.min(lowest, this.at.y - VIEW.height * 0.55)));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = INK;
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        ctx.drawImage(this.$rock, this.left, this.top, VIEW.width, VIEW.height, 0, 0, VIEW.width, VIEW.height);
        ctx.translate(-this.left, -this.top);
        this.themes.drawBehind();
        this.drawClimbs();
        this.drawWater(DEEP_WATER);
        this.drawThings();
        this.dangers?.draw();
        this.drawDiver();
        this.drawWater(VEIL);
        this.light.draw(ctx);
        this.themes.drawShining();
        this.drawBits(seconds);
        this.drawLabels();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.signs.draw();
    }

    /** The view rests while the diver moves near its middle. */
    follow(seconds) {
        const { x, y, facing } = this.body;
        const free = { x: 22, y: 20 };
        const goal = {
            x: Math.max(x + facing * 8 - free.x, Math.min(x + facing * 8 + free.x, this.at.x)),
            y: Math.max(y - free.y, Math.min(y + free.y, this.at.y))
        };
        const part = Math.min(1, seconds * 6);
        this.at = { x: this.at.x + (goal.x - this.at.x) * part, y: this.at.y + (goal.y - this.at.y) * part };
        if(Math.hypot(x - this.at.x, y - this.at.y) > 200) this.at = { x, y };
    }

    eachCell(visit) {
        const first = { x: Math.floor(this.left / CELL), y: Math.floor(this.top / CELL) };
        for(let y = first.y; y <= first.y + VIEW.height / CELL + 1; y++) for(let x = first.x; x <= first.x + VIEW.width / CELL + 1; x++) visit(x, y);
    }

    /** The place of a drawing on the sheet, or the size of a block. */
    artOf(name) {
        return ART[name] ?? BLOCK;
    }

    /** The icon of a layer, or a block in its color. */
    layerIcon(index) {
        const { name } = LAYERS[index];
        if(ICONS[name]) return Icons.canvas(name);
        const $block = document.createElement('canvas');
        $block.width = BLOCK.w;
        $block.height = BLOCK.h;
        const ctx = $block.getContext('2d');
        ctx.fillStyle = ZONES[index].edge;
        ctx.fillRect(1, 1, BLOCK.w - 2, BLOCK.h - 2);
        return $block;
    }

    sprite(name, x, y, { frame = 0, isFlipped = false } = {}) {
        const part = this.artOf(name);
        if(part === BLOCK) {
            this.ctx.fillStyle = BLOCK_COLORS[name] ?? '#ffffff';
            this.ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, BLOCK.w - 2, BLOCK.h - 1);
            return;
        }
        this.ctx.save();
        this.ctx.translate(Math.round(x) + (isFlipped ? part.w : 0), Math.round(y));
        if(isFlipped) this.ctx.scale(-1, 1);
        this.ctx.drawImage(this.sheet, part.x + frame * part.w, part.y, part.w, part.h, 0, 0, part.w, part.h);
        this.ctx.restore();
    }
    //#endregion

    //#region [Camp]
    /** The forge, and what the camp has grown: map board, lift, the shelf of treasures, house, torches. */
    drawCamp() {
        const { dive } = this;
        const ground = CAVE.surface * CELL;
        const at = name => (dive.stationX(name) + 0.5) * CELL;
        this.drawForge(Math.round(at('shop')), ground);

        if(STATIONS.board.isOpen(dive)) this.drawBoard(Math.round(at('board')), ground);
        if(STATIONS.museum.isOpen(dive)) this.drawMuseum(Math.round(at('museum')), ground);
        this.drawTorches(ground);
        if(STATIONS.lift.isOpen(dive)) this.drawBuilding('lift', at('lift'), ground);
        if(STATIONS.house.isOpen(dive)) {
            this.drawBuilding('house', at('house'), ground);
            this.drawStore(ground);
        }
    }

    /** The stall with what can be made, the smith at the anvil, and the hearth. */
    drawForge(x, ground) {
        const left = x - ART.stall.w / 2;
        this.sprite('stall', left, ground - ART.stall.h);
        this.drawWares(left, ground - ART.stall.h);
        const blow = SMITH_STEPS[Math.floor(this.idle / 160) % SMITH_STEPS.length];
        this.sprite('smith', left + ART.stall.w + 1, ground - ART.smith.h, { frame: blow });
        const flame = Math.floor(this.idle / 130) % ART.hearth.frames;
        this.sprite('hearth', left + ART.stall.w + ART.smith.w + 2, ground - ART.hearth.h, { frame: flame });
    }

    /** What can be made right now is lit, the rest is dark; what has all its levels is no longer on the stall. */
    drawWares(left, top) {
        const { ctx, dive } = this;
        [...Object.keys(GEAR), 'rope'].forEach((name, index) => {
            const isRope = name === 'rope';
            if(!isRope && dive.stepOf(name) === null) return;
            const canMake = isRope ? dive.coins >= ROPE.price : dive.canBuy(name);
            const $icon = Icons.canvas(name);
            const column = index % STALL.columns;
            const shelf = top + STALL.shelves[Math.floor(index / STALL.columns)];
            const x = left + STALL.first + column * STALL.apart + Math.floor((9 - $icon.width) / 2);
            // the icons end with an empty row
            ctx.globalAlpha = canMake ? 1 : STALL.dark;
            ctx.drawImage($icon, x, shelf - $icon.height + 1);
        });
        ctx.globalAlpha = 1;
    }

    drawBuilding(name, x, ground) {
        const { w, h } = ART[name];
        this.sprite(name, Math.round(x - w / 2), ground - h);
    }

    /** What is kept in the house lies in piles on the grass beside it, a pile for each kind: more things, a higher pile. */
    drawStore(ground) {
        const { counts } = this.dive.house;
        const names = Object.keys(FINDS).filter(name => counts[name] > 0);
        const house = (this.dive.stationX('house') + 0.5) * CELL - ART.house.w / 2;
        let right = Math.round(house) - PILE.gap;
        for(const name of names) {
            const { w, h } = ART[name];
            const rows = PILE.rows[Math.min(counts[name], PILE.rows.length) - 1];
            const step = { x: w - PILE.over.x, y: h - PILE.over.y };
            const left = right - w - (rows[0] - 1) * step.x;
            // from the top down, so that the lower things lie in front
            for(const [level, count] of [...rows.entries()].reverse()) {
                const aside = (rows[0] - count) * step.x / 2;
                for(let at = 0; at < count; at++) {
                    this.sprite(name, left + aside + at * step.x, ground - h - level * step.y);
                }
            }
            right = left - PILE.gap;
        }
    }

    /** A flat plank, the light side on top. */
    plank(left, top, width, height, color = WOOD.main) {
        const { ctx } = this;
        ctx.fillStyle = color;
        ctx.fillRect(left, top, width, height);
        ctx.fillStyle = WOOD.light;
        ctx.fillRect(left, top, width, 1);
    }

    /** A board on two legs with the layers you have seen, and your deepest point. */
    drawBoard(x, ground) {
        const { ctx, dive } = this;
        const board = { left: x - 10, top: ground - 30, width: 20, height: LAYERS.length * 2 + 2 };
        this.plank(x - 8, ground - 12, 2, 12, WOOD.dark);
        this.plank(x + 6, ground - 12, 2, 12, WOOD.dark);
        this.plank(board.left - 1, board.top - 1, board.width + 2, board.height + 2, WOOD.main);
        ctx.fillStyle = '#ffe6b0';
        ctx.fillRect(board.left, board.top, board.width, board.height);
        const band = 2;
        LAYERS.forEach((layer, index) => {
            const isSeen = index <= dive.layersSeen;
            ctx.fillStyle = isSeen ? ZONES[index].edge : '#e0c896';
            ctx.fillRect(board.left + 2, board.top + 1 + index * band, board.width - 4, band - 1);
        });
        const rows = LAYERS.length * band;
        const deepest = Math.min(rows - 1, Math.floor(dive.deepest / CAVE.height * rows));
        ctx.fillStyle = '#ee5a52';
        ctx.fillRect(board.left + 1, board.top + 1 + deepest, board.width - 2, 1);
    }

    /** Shelves with a place for every treasure and the core; empty places stay dark. */
    drawMuseum(x, ground) {
        const { ctx, dive } = this;
        const left = x - 26;
        const width = 52;
        this.plank(left, ground - 34, 2, 34, WOOD.dark);
        this.plank(left + width - 2, ground - 34, 2, 34, WOOD.dark);
        this.plank(left - 2, ground - 36, width + 4, 2, WOOD.dark);
        this.plank(left, ground - 18, width, 2);
        this.plank(left, ground - 2, width, 2);
        const shown = [...TREASURES.map((none, index) => index), 'core'];
        shown.forEach((item, slot) => {
            const middle = left + 7 + slot * 13;
            const isThere = item === 'core' ? dive.hasWon : dive.museum.includes(item);
            const shelf = slot % 2 === 0 ? ground - 18 : ground - 2;
            if(!isThere) {
                ctx.fillStyle = '#6b3f3333';
                ctx.fillRect(middle - 4, shelf - 8, 8, 8);
                return;
            }
            if(item === 'core') {
                this.sprite('core', middle - 8, shelf - 18);
                return;
            }
            const $icon = Icons.canvas(TREASURES[item].name);
            ctx.drawImage($icon, Math.round(middle - $icon.width / 2), shelf - $icon.height);
        });
    }

    /** One torch on a pole for every layer reached. */
    drawTorches(ground) {
        const { dive } = this;
        for(let index = 0; index <= dive.layersSeen; index++) {
            const x = (dive.home.x + TORCHES[index]) * CELL;
            const frame = Math.floor(this.idle / 150 + index) % ART.torch.frames;
            this.sprite('torch', x - 3, ground - ART.torch.h, { frame });
        }
    }
    //#endregion

    //#region [Ladders, ropes, water]
    drawClimbs() {
        const { ctx, cave } = this;
        this.eachCell((x, y) => {
            const kind = cave.climbAt(x, y);
            if(!kind) return;
            if(kind === 'rope') {
                this.drawRope(x, y);
                return;
            }
            const [left, top] = [x * CELL, y * CELL];
            ctx.fillStyle = WOOD.dark;
            ctx.fillRect(left, top, 8, 8);
            ctx.clearRect(left, top, 0, 0);
            ctx.drawImage(this.$rock, left + 2, top, 4, 8, left + 2, top, 4, 8);
            ctx.fillStyle = WOOD.light;
            ctx.fillRect(left, top, 1, 8);
            ctx.fillRect(left + 6, top, 1, 8);
            for(const step of [1, 5]) {
                ctx.fillStyle = WOOD.main;
                ctx.fillRect(left + 1, top + step, 6, 1);
            }
        });
    }

    /** A rope sways a bit, more where somebody hangs on it. */
    swayOf(x, y) {
        const { diver } = this.dive;
        const isHeld = diver.state === 'climb' && Math.floor(diver.x / CELL) === x;
        let top = y;
        while(this.cave.climbAt(x, top - 1) === 'rope') top--;
        const slack = Math.min(1, (y - top) / 8);
        const strength = isHeld && diver.hold.kind === 'rope' ? 2.4 : 0.8;
        return Math.sin(this.idle / 420 + x) * strength * slack;
    }

    drawRope(x, y) {
        const sway = this.swayOf(x, y);
        const left = Math.round(x * CELL + 3 + sway);
        const isTop = this.cave.climbAt(x, y - 1) !== 'rope';
        const isEnd = this.cave.climbAt(x, y + 1) !== 'rope';
        for(let row = 0; row < CELL; row++) {
            this.ctx.fillStyle = (row + y) % 3 === 0 ? WOOD.main : WOOD.light;
            this.ctx.fillRect(left, y * CELL + row, 2, 1);
        }
        this.ctx.fillStyle = '#a9b5d6';
        if(isTop) this.ctx.fillRect(left - 2, y * CELL, 6, 2);
        this.ctx.fillStyle = WOOD.light;
        if(isEnd) this.ctx.fillRect(left - 1, y * CELL + 6, 4, 2);
    }

    /** Once behind the things, and once as a thin veil over them, so that they keep their colors. */
    drawWater(alpha) {
        const { ctx, cave } = this;
        this.eachCell((x, y) => {
            if(!cave.isWater(x, y)) return;
            const [left, top] = [x * CELL, y * CELL];
            ctx.globalAlpha = alpha;
            ctx.fillStyle = WATER.main;
            ctx.fillRect(left, top, CELL, CELL);
            ctx.globalAlpha = 1;
            if(cave.isWater(x, y - 1)) return;
            for(let column = 0; column < CELL; column++) {
                const wave = Math.round(Math.sin((left + column) * 0.35 + this.idle / 380) * 0.8);
                ctx.fillStyle = WATER.top;
                ctx.fillRect(left + column, top + wave, 1, 1);
            }
        });
    }
    //#endregion

    //#region [Things and diver]
    isShown(x, y, margin = 40) {
        return x > this.left - margin && x < this.left + VIEW.width + margin && y > this.top - margin && y < this.top + VIEW.height + margin;
    }

    drawThings() {
        const { dive, cave } = this;
        this.drawCamp();
        cave.things.forEach((thing, index) => {
            const x = (thing.x + 0.5) * CELL;
            const y = (thing.y + 1) * CELL;
            if(dive.gone.has(index) || !this.isShown(x, y) || this.isBehindDoor(thing)) return;
            // DangerView draws these with their states
            if(thing.kind === 'bell' || thing.kind === 'lever') return;
            if(thing.kind === 'treasure') {
                this.drawTreasure(thing.treasure, x, y);
                return;
            }
            if(thing.kind === 'find') {
                this.drawLip(thing.y, x, y);
                this.drawFind(thing.find, x, y);
                return;
            }
            if(thing.kind === 'mole') {
                this.drawMole(index, x, y);
                return;
            }
            if(thing.kind === 'camp') this.drawFireAir(index, x, y);
            const [name, frame] = this.lookOf(thing, index);
            const { w, h } = this.artOf(name);
            if(thing.kind === 'ore') this.drawLip(thing.y, x, y);
            this.sprite(name, x - w / 2, y - h, { frame });
        });
        for(const { x, y, item } of dive.dropped) this.drawFind(item.name, (x + 0.5) * CELL, (y + 1) * CELL);
        if(dive.bag) this.sprite('bag', dive.bag.x * CELL - 2, (dive.bag.y + 1) * CELL - 11);
    }

    /** Ores of a sealed room are seen once its door is open. */
    isBehindDoor({ kind, room }) {
        return kind === 'ore' && room !== undefined && !this.dive.openRooms.has(room);
    }

    /** A mole: done for this dive it is under the ground and only its heap is there. Near you it shows what it swaps. */
    drawMole(index, x, y) {
        const isDone = this.dive.traded.has(index);
        const { w, h } = ART.mole;
        const step = Math.floor(this.idle / 260 + x) % MOLE_STEPS.length;
        this.sprite(isDone ? 'heap' : 'mole', x - w / 2, y - h, { frame: isDone ? 0 : MOLE_STEPS[step] });
        const isNear = Math.abs(this.dive.diver.x - x) < 48 && Math.abs(this.dive.diver.y - y) < 32;
        if(!isDone && isNear) this.drawOffer(x, y - h - 3);
    }

    /** What it wants, an arrow, what it gives. */
    drawOffer(x, y) {
        const { ctx } = this;
        const left = Math.round(x) - 17;
        const top = y - 13;
        ctx.fillStyle = LOOK.panel.fill;
        ctx.fillRect(left, top, 34, 13);
        ctx.fillStyle = LOOK.panel.line;
        ctx.fillRect(left, top, 34, 1);
        this.sprite(MOLE.wants, left + 1, top + 3);
        const $next = Icons.canvas('next');
        ctx.drawImage($next, left + 17 - Math.floor($next.width / 2), top + 7 - Math.floor($next.height / 2));
        this.sprite(MOLE.gives, left + 23, top + 3);
    }

    /** Part of its air a fire still has in this dive, 0 to 1. */
    airOf(index) {
        const share = this.dive.maxAir * this.dive.shareOf(index);
        const given = this.dive.given.get(index) ?? 0;
        return Math.max(0, 1 - given / share);
    }

    /** Over every fire a bubble, as full as the air it can still give in this dive, and beside it a heart while it
     *  still mends one. */
    drawFireAir(index, x, y) {
        const { ctx } = this;
        const isMending = this.dive.canMend(index);
        const aside = isMending ? 4 : 0;
        const [left, top] = [Math.round(x - 3) - aside, y - 25];
        if(isMending) ctx.drawImage(Icons.canvas('heart'), left + 7, top);
        const $empty = Icons.canvas('airUsed');
        const $full = Icons.canvas('air');
        const { width, height } = $full;
        const full = Math.round(this.airOf(index) * height);
        ctx.drawImage($empty, left, top);
        if(full === 0) return;
        const from = height - full;
        ctx.drawImage($full, 0, from, width, full, left, top + from, width, full);
    }

    drawFind(name, x, y) {
        const { w, h, frames } = this.artOf(name);
        const step = Math.floor(this.idle / 240 + x) % FIND_STEPS.length;
        const frame = FIND_STEPS[step] % frames;
        this.sprite(name, x - w / 2, y - h - 1, { frame });
    }

    /** The rock an ore grows out of, in the colors of its layer. */
    drawLip(row, x, y) {
        const zone = Rock.zoneAt(row);
        this.ctx.fillStyle = zone.edge;
        this.ctx.fillRect(x - 6, y - 1, 12, 1);
        this.ctx.fillRect(x - 5, y - 2, 10, 1);
    }

    /** A treasure on a low stone, bobbing a little. */
    drawTreasure(treasure, x, y) {
        const { ctx } = this;
        ctx.fillStyle = '#b3c0e0';
        ctx.fillRect(Math.round(x) - 6, y - 4, 12, 1);
        ctx.fillStyle = '#7f8db5';
        ctx.fillRect(Math.round(x) - 6, y - 3, 12, 3);
        const $icon = Icons.canvas(TREASURES[treasure].name);
        const bob = Math.round(Math.sin(this.idle / 300) * 1.2);
        ctx.drawImage($icon, Math.round(x - $icon.width / 2), y - 6 - $icon.height + bob);
    }

    lookOf(thing, index) {
        switch(thing.kind) {
            case 'camp': return this.isBurning(index) ? ['fire', Math.floor(this.idle / 130 + index) % 3] : ['coldfire', 0];
            case 'ore': return [thing.ore, 0];
            default: return [thing.kind, 0];
        }
    }

    /** A fire that gave all its air is out until the next dive. */
    isBurning(index) {
        return this.dive.lit.has(index) && this.airOf(index) > 0.02;
    }

    /** The diver, or where they fell for as long as `showFall` lasts. */
    get body() {
        return this.fallen ?? this.dive.diver;
    }

    drawDiver() {
        const { body } = this;
        const isFlipped = body.facing < 0;
        if(this.fallen) {
            const { w, h } = ART.faint;
            this.sprite('faint', body.x - w / 2, body.y - h, { isFlipped });
            return;
        }
        const { x, y, facing, state } = body;
        this.last = { x, y, facing };
        const [name, frame] = this.poseOf(body);
        const { w, h } = ART[name];
        const isOnRope = state === 'climb' && body.hold?.kind === 'rope';
        const sway = isOnRope ? this.swayOf(Math.floor(x / CELL), body.tile.y) : 0;
        const place = { x: x - w / 2 + sway, y: y - h + (name === 'swim' ? 2 : 0) };
        // seen from behind the pack covers the back, from the side the back covers the pack
        if(state !== 'climb') this.drawPack(name, frame, place, isFlipped);
        this.sprite(name, place.x, place.y, { frame, isFlipped });
        if(state === 'climb') this.drawPack(name, frame, place, isFlipped);
    }

    drawPack(pose, frame, place, isFlipped) {
        const pack = this.packLook();
        if(!pack) return;
        const { w } = ART[pack];
        const isLow = pose === 'stand' && frame === 1;
        const offsets = {
            climb: { x: 2, y: 0 },
            swim: { x: 0, y: -2 }
        };
        const { x, y } = offsets[pose] ?? { x: -4, y: isLow ? 1 : 0 };
        const left = isFlipped ? ART[pose].w - w - x : x;
        this.sprite(pack, place.x + left, place.y + y, { isFlipped });
    }

    /** The heaviest thing in the pack shows, else how full it is. */
    packLook() {
        const { dive } = this;
        if(dive.hasCore) return 'corePack';
        const names = dive.pack.map(({ name }) => name);
        if(names.includes('slab')) return 'slabPack';
        if(names.includes('iron')) return 'ironPack';
        if(names.length === 0) return null;
        return dive.slotsUsed > dive.valueOf('pack') / 2 ? 'fullPack' : 'smallPack';
    }

    showHurt() {
        this.hurtUntil = this.now + HURT_TIME;
    }

    /** The dive is over already, but the page still shows where it ended. Calls `then` after it. */
    showFall(then) {
        this.fallen = { ...this.last, start: this.now };
        setTimeout(() => {
            this.fallen = null;
            then();
        }, FAINTING.time);
    }

    poseOf(diver) {
        const pace = Math.floor(this.now / 95);
        const isFree = diver.state === 'stand' || diver.state === 'air';
        if(isFree && this.now < this.hurtUntil) return ['hurt', 0];
        switch(diver.state) {
            case 'climb': return ['climb', Math.abs(this.dive.climbing ?? 0) > 0 ? 1 + pace % 2 : 0];
            case 'swim': return ['swim', Math.floor(this.now / 260) % 2];
            case 'air': return ['air', diver.vy < 40 ? 0 : 1];
        }
        if(Math.abs(diver.vx) > 12) return ['stand', [2, 3, 4, 3][pace % 4]];
        return ['stand', Math.floor(this.now / 560) % 2];
    }
    //#endregion

    //#region [Signs]
    /** A few bits of color, no more than needed. */
    burst(x, y, color, most = 6, up = 30) {
        const count = FX.isStill ? 0 : Math.round(most * Math.min(1, FX.strength * 1.5));
        for(let bit = 0; bit < count; bit++) {
            const side = (bit / (count - 1 || 1) - 0.5) * 60;
            this.bits.push({ x, y, dx: side, dy: -up - bit % 3 * 14, color, age: 0 });
        }
    }

    drawBits(seconds) {
        this.bits = this.bits.filter(bit => bit.age < 0.45);
        for(const bit of this.bits) {
            bit.age += seconds;
            bit.x += bit.dx * seconds;
            bit.y += bit.dy * seconds;
            bit.dy += 190 * seconds;
            this.ctx.fillStyle = bit.color;
            this.ctx.fillRect(Math.round(bit.x), Math.round(bit.y), 1, 1);
        }
    }

    say(text, x, y, color = '#ffffff', time = 1.1, icon = null) {
        this.labels.push({ text, x, y, color, time, icon, start: this.now ?? 0 });
    }

    drawLabels() {
        const { ctx } = this;
        ctx.font = '10px "Pixel 5x7"';
        ctx.textAlign = 'center';
        this.labels = this.labels.filter(({ start, time }) => this.now - start < time * 1000);
        for(const { text, x, y, color, start, time, icon } of this.labels) {
            const rise = Math.round((this.now - start) / 1000 / time * 8);
            const top = Math.round(y) - rise;
            if(!icon) {
                View.write(ctx, text, Math.round(x), top, color);
                continue;
            }
            const $icon = Icons.canvas(icon);
            const width = ctx.measureText(text).width;
            const left = Math.round(x - (width + $icon.width + 2) / 2);
            ctx.drawImage($icon, left, top - $icon.height + 1);
            View.write(ctx, text, Math.round(left + $icon.width + 2 + width / 2), top, color);
        }
    }

    /** A new layer: its icon and number slide down for a moment. */
    showLayer(index) {
        this.layerSign = { index, start: this.now ?? 0 };
    }

    static write(ctx, text, x, y, color) {
        ctx.fillStyle = INK;
        // a full ring, as around the letters of the page
        for(const dy of [-1, 0, 1]) {
            for(const dx of [-1, 0, 1]) ctx.fillText(text, x + dx, y + dy);
        }
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
    }

    //#endregion
}

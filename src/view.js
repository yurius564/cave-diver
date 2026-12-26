/** Draws the cavern around the diver: rock once, the rest every frame, as flat silhouettes under the rings of the lamp. */

// drawn pixels in the window (`View.resize`), and how many it should show at least
const VIEW = { width: 320, height: 180, least: { width: 400, height: 200 } };
const ZONES = LOOK.zones;

const TORCHES = [-17, -5.5, 1.5, 14, 19, 21.5, 24, -21, 26.5];     // tiles from the mine mouth, one more for every layer
// where the things lie on the stall, in pixels, and how dark they are while they can't be made
const STALL = { columns: 5, first: 4, apart: 7, shelves: [14, 22], dark: 0.45 };
const SMITH_STEPS = [0, 0, 0, 0, 0, 1, 2, 2, 1];
const WATER = LOOK.water;
const WOOD = LOOK.wood;
const INK = '#0c1230';
const LIGHT = LOOK.light;
// the camera: how much larger than the interface the camp and the cave are, s for the way between them, and the depth
// in tiles where it starts and ends
const ZOOM = { camp: 1.4, cave: 1.6, time: 0.6, from: { down: 4, up: 2 } };
// how far, in pixels, the diver may go from the middle of the view before it follows, and how far it looks ahead
const FOLLOW = { x: 14, y: 13, ahead: 6 };
// where the diver stands, as a part of the height: in the cave of all of it, at the camp of what no card covers
const STAND = { camp: 0.64, cave: 0.55 };
// piles of kept things: how many lie in each row for 1, 2, 3... of a kind, and how far they cover each other
const PILE = {
    rows: [[1], [2], [2, 1], [2, 1], [3, 2], [3, 2], [3, 2], [3, 2, 1]],
    over: { x: 2, y: 3 },
    gap: 3
};
// the sign over the lock of the core, in pixels: how far apart the trophies are, their foot line, and how dim a found one is
const LOCK = { apart: 11, edge: 4, height: 19, row: 10, over: 4, dim: 0.5 };
const FIGURE = { width: 32, height: 28, above: 20 }; // the canvas of the diver, and how much of it is over the feet
const CALM_TIME = 0.1;                              // seconds until a diver who stops stands on the pixels of the cave
const MARGIN = 2;                                   // pixels around the window: so far the picture slides before a new one
const PAINT_PAUSE = 1 / 60;                         // seconds from one picture of the cave to the next
const PAINT_SLACK = 0.001;                          // seconds a screen of 60 pictures may be early
const DEEP_WATER = 0.55;
const VEIL = 0.16;
// hang lower on a ladder, so that the head shows
const TALL_PACKS = ['ironPack', 'slabPack', 'corePack', 'compassPack', 'idolPack', 'crownPack'];
const HURT_TIME = 280;                              // ms the hurt pose shows
const FAINTING = { time: 1400, dim: 0.75 };             // ms you lie where you fell, and how much light goes meanwhile
const MOLE_STEPS = [0, 0, 0, 1, 0, 0, 0, 1, 2];     // a mole sniffs, and blinks now and then
const FIND_STEPS = [0, 0, 0, 0, 1, 2];              // frames of a find that moves: mostly still
const ORE_COLORS = {
    coal: '#b3b8d0', copper: '#ff9a5c', silver: '#e6eef7', gold: '#ffd75a', cobalt: '#5a8cff', gem: '#8af0e0',
    ruby: '#ff4a6a', compass: '#ffe6b0', idol: '#9ab04a', crown: '#ffd75a',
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

    constructor($cvn, $diver, $signs) {
        this.$cvn = $cvn;
        this.ctx = brushOf($cvn);
        this.$diver = $diver;
        this.$diver.width = FIGURE.width;
        this.$diver.height = FIGURE.height;
        this.$diver.style.setProperty('--body-width', FIGURE.width);
        this.$diver.style.setProperty('--body-height', FIGURE.height);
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
        this.unpainted = 0;      // seconds since the cave was drawn
        this.isStale = true;     // nothing is drawn yet, or nothing that still fits
        this.near = 0;           // how close the camera is, 0 to 1
        this.window = { width: VIEW.width, height: VIEW.height };
        this.pixel = 1;
        this.cavePixel = 1;
        this.resize(VIEW.width, VIEW.height);
    }

    /** The cave fills the window. */
    resize(width, height) {
        this.isStale = true;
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

    /** Pixels of the window for one of the camp, and for one of the cave near the diver: whole pixels of the screen. */
    get pixels() {
        const screen = window.devicePixelRatio || 1;
        const own = Math.round(this.pixel * screen);
        const camp = Math.max(own + 1, Math.floor(own * ZOOM.camp));
        const cave = Math.max(camp + 1, Math.floor(own * ZOOM.cave));
        return { camp: camp / screen, cave: cave / screen };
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

    /** near: 0 the view of the camp, 1 close to the diver. */
    setNear(near) {
        this.near = near;
        this.eased = near * near * (3 - 2 * near);
        const { camp, cave } = this.pixels;
        this.cavePixel = camp + (cave - camp) * this.eased;
        const { width, height } = this.window;
        for(const $layer of [this.$cvn, this.$diver]) $layer.style.setProperty('--cave-px', `${this.cavePixel}px`);
        // one more than the window needs: the picture slides between two pixels of the cave as well
        const more = 1 + 2 * MARGIN;
        this.resize(Math.ceil(width / this.cavePixel) + more, Math.ceil(height / this.cavePixel) + more);
    }

    show(dive) {
        this.dive = dive;
        this.cave = dive.cave;
        this.$rock = Rock.pictureOf(dive.cave);
        this.light.show(dive);
        this.bits = [];
        this.labels = [];
        const { x, y } = dive.diver;
        this.at = { x, y };
        this.camera = { x: 0, y: 0 };
        this.left = 0;
        this.top = 0;
        this.isStale = true;
        this.late = { x: 0, y: 0 };
        this.isMoving = false;
        this.loose = 0;
        this.placeDiver(0);
    }

    /** The clock ticks 60 times a second, and many screens draw more often: the diver is shown on the way of the last
     *  tick, `part` of it done. A leap to another place has no way. */
    setWay(way, part) {
        const isLeap = Math.hypot(way.x, way.y) > CELL;
        const rest = isLeap ? 0 : 1 - part;
        this.late = { x: way.x * rest, y: way.y * rest };
        this.isMoving = !isLeap && (way.x !== 0 || way.y !== 0);
    }

    /** `shown`: where the diver is in this picture; `foot`: the same in whole pixels; `spot`: where they are drawn, on
     *  the way anywhere between two pixels, and at rest on a whole one. */
    placeDiver(seconds) {
        const { x, y } = this.body;
        this.shown = this.fallen ? { x, y } : { x: x - this.late.x, y: y - this.late.y };
        this.foot = { x: Math.round(this.shown.x), y: Math.round(this.shown.y) };
        const step = seconds / CALM_TIME;
        const isFree = this.isMoving && !this.fallen;
        this.loose = isFree ? Math.min(1, this.loose + step) : Math.max(0, this.loose - step);
        this.spot = {
            x: this.foot.x + (this.shown.x - this.foot.x) * this.loose,
            y: this.foot.y + (this.shown.y - this.foot.y) * this.loose
        };
    }

    /** Where the camera is, between two pixels of the cave as well. */
    placeCamera() {
        const { width, height } = this.window;
        const wide = width / this.cavePixel;
        const high = height / this.cavePixel;
        const covered = this.under * this.pixel / this.cavePixel;
        const lowest = this.$rock.height - VIEW.height + Math.round(covered);
        const atCamp = (high - covered) * STAND.camp;
        const stand = atCamp + (high * STAND.cave - atCamp) * this.eased;
        this.camera = {
            x: Math.max(0, Math.min(this.$rock.width - VIEW.width, this.at.x - wide / 2)),
            y: Math.min(lowest, this.at.y - stand)
        };
    }

    /** The picture begins at a whole pixel a little before the camera. */
    placePicture() {
        this.left = Math.max(0, Math.floor(this.camera.x) - MARGIN);
        this.top = Math.floor(this.camera.y) - MARGIN;
    }

    isPaintDue() {
        const slid = { x: this.camera.x - this.left, y: this.camera.y - this.top };
        const isInside = way => way >= 0 && way <= 2 * MARGIN;
        const isInTime = this.unpainted < PAINT_PAUSE - PAINT_SLACK;
        return this.isStale || !isInTime || !isInside(slid.x) || !isInside(slid.y);
    }

    /** Puts a canvas whose corner is at this place of the cave into the window, on a whole pixel of the screen. */
    slide($layer, x, y) {
        const screen = window.devicePixelRatio || 1;
        const onScreen = length => Math.round(length * this.cavePixel * screen) / screen;
        $layer.style.translate = `${onScreen(x - this.camera.x)}px ${onScreen(y - this.camera.y)}px`;
    }

    //#region [Frame]
    /** The camera and the diver move with every picture of the screen. The cave itself is most of the work and is drawn
     *  60 times a second, also where a screen shows twice as many pictures. */
    draw(now, seconds) {
        this.now = now;
        // the clock of everything that only sways, glows or flickers
        this.idle = FX.isStill ? 0 : now;
        this.unpainted += seconds;
        this.glide(seconds);
        this.placeDiver(seconds);
        this.follow(seconds);
        this.placeCamera();
        if(this.isPaintDue()) {
            this.placePicture();
            this.paint(this.unpainted);
            this.unpainted = Math.max(0, Math.min(PAINT_PAUSE, this.unpainted - PAINT_PAUSE));
            this.isStale = false;
        }
        this.slide(this.$cvn, this.left, this.top);
        this.slide(this.$diver, this.spot.x - FIGURE.width / 2, this.spot.y - FIGURE.above);
    }

    /** seconds: since the picture before. */
    paint(seconds) {
        const { ctx } = this;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = INK;
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        // at the camp the view shows more sky than the picture of the cave has
        const above = Math.max(0, -this.top);
        const rows = VIEW.height - above;
        ctx.fillStyle = LOOK.sky[0];
        ctx.fillRect(0, 0, VIEW.width, above);
        ctx.drawImage(this.$rock, this.left, this.top + above, VIEW.width, rows, 0, above, VIEW.width, rows);
        ctx.translate(-this.left, -this.top);
        this.themes.drawBehind();
        this.drawClimbs();
        this.drawWater(DEEP_WATER);
        this.drawThings();
        this.dangers?.draw();
        this.drawWater(VEIL);
        this.drawLock();
        this.light.draw(ctx);
        this.drawBody();
        this.themes.drawShining();
        this.drawBits(seconds);
        this.drawLabels();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.signs.draw();
    }

    /** The view rests while the diver moves near its middle. */
    follow(seconds) {
        const { x, y } = this.shown;
        const { facing } = this.body;
        const ahead = x + facing * FOLLOW.ahead;
        const goal = {
            x: Math.max(ahead - FOLLOW.x, Math.min(ahead + FOLLOW.x, this.at.x)),
            y: Math.max(y - FOLLOW.y, Math.min(y + FOLLOW.y, this.at.y))
        };
        const part = Math.min(1, seconds * 6);
        this.at = { x: this.at.x + (goal.x - this.at.x) * part, y: this.at.y + (goal.y - this.at.y) * part };
        if(Math.hypot(x - this.at.x, y - this.at.y) > 200) this.at = { x, y };
    }

    /** Every tile of the picture, or of a part of it. */
    eachCell(visit, { left, top, width, height } = { left: this.left, top: this.top, ...VIEW }) {
        const first = { x: Math.floor(left / CELL), y: Math.floor(top / CELL) };
        for(let y = first.y; y <= first.y + height / CELL + 1; y++) {
            for(let x = first.x; x <= first.x + width / CELL + 1; x++) visit(x, y);
        }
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
            const good = `${name}Good`;
            const column = index % STALL.columns;
            const shelf = top + STALL.shelves[Math.floor(index / STALL.columns)];
            const x = left + STALL.first + column * STALL.apart;
            ctx.globalAlpha = canMake ? 1 : STALL.dark;
            this.sprite(good, x, shelf - ART[good].h);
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
        const board = { left: x - 6, top: ground - 18, width: 12, height: LAYERS.length + 2 };
        this.plank(x - 5, ground - 7, 1, 7, WOOD.dark);
        this.plank(x + 4, ground - 7, 1, 7, WOOD.dark);
        this.plank(board.left - 1, board.top - 1, board.width + 2, board.height + 2, WOOD.main);
        ctx.fillStyle = '#ffe6b0';
        ctx.fillRect(board.left, board.top, board.width, board.height);
        LAYERS.forEach((layer, index) => {
            const isSeen = index <= dive.layersSeen;
            ctx.fillStyle = isSeen ? ZONES[index].edge : '#e0c896';
            ctx.fillRect(board.left + 2, board.top + 1 + index, board.width - 4, 1);
        });
        const rows = LAYERS.length;
        const deepest = Math.min(rows - 1, Math.floor(dive.deepest / CAVE.height * rows));
        ctx.fillStyle = '#ee5a52';
        ctx.fillRect(board.left + 1, board.top + 1 + deepest, board.width - 2, 1);
    }

    /** Shelves with a place for every treasure and the core; empty places stay dark. */
    drawMuseum(x, ground) {
        const { ctx, dive } = this;
        const left = x - 18;
        const width = 36;
        this.plank(left, ground - 23, 1, 23, WOOD.dark);
        this.plank(left + width - 1, ground - 23, 1, 23, WOOD.dark);
        this.plank(left - 1, ground - 24, width + 2, 2, WOOD.dark);
        this.plank(left, ground - 12, width, 2);
        this.plank(left, ground - 2, width, 2);
        const shown = [...TREASURES.map((none, index) => index), 'core'];
        shown.forEach((item, slot) => {
            const middle = left + 6 + slot * 8;
            const isThere = item === 'core' ? dive.hasWon : dive.museum.includes(item);
            const shelf = slot % 2 === 0 ? ground - 12 : ground - 2;
            if(!isThere) {
                ctx.fillStyle = '#6b3f3333';
                ctx.fillRect(middle - 3, shelf - 6, 6, 6);
                return;
            }
            const name = item === 'core' ? 'core' : `${TREASURES[item].name}Find`;
            const { w, h } = ART[name];
            this.sprite(name, middle - w / 2, shelf - h);
        });
    }

    /** One torch on a pole for every layer reached. */
    drawTorches(ground) {
        const { dive } = this;
        for(let index = 0; index <= dive.layersSeen; index++) {
            const x = (dive.home.x + TORCHES[index]) * CELL;
            const frame = Math.floor(this.idle / 150 + index) % ART.torch.frames;
            this.sprite('torch', x - 2, ground - ART.torch.h, { frame });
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
    drawWater(alpha, area = undefined) {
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
        }, area);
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
        if(dive.bag) this.sprite('bag', dive.bag.x * CELL, (dive.bag.y + 1) * CELL - ART.bag.h);
    }

    /** Ores of a sealed room are seen once its door is open. */
    isBehindDoor({ kind, room }) {
        return kind === 'ore' && room !== undefined && !this.dive.openRooms.has(room);
    }

    /** A mole: done for this dive it is under the ground and only its heap is there. Near you it shows what it swaps. */
    drawMole(index, x, y) {
        const isDone = this.dive.traded.has(index);
        const name = isDone ? 'heap' : 'mole';
        const { w, h } = ART[name];
        const step = Math.floor(this.idle / 260 + x) % MOLE_STEPS.length;
        this.sprite(name, x - w / 2, y - h, { frame: isDone ? 0 : MOLE_STEPS[step] });
        const isNear = Math.abs(this.dive.diver.x - x) < 48 && Math.abs(this.dive.diver.y - y) < 32;
        if(!isDone && isNear) this.drawOffer(x, y - h - 3);
    }

    /** The lock on the core, and over it every trophy that opens it: what is found has a check, the rest a cross. */
    drawLock() {
        const { ctx, dive, cave } = this;
        const { core, lock, found, missing } = ART;
        const at = cave.things.findIndex(({ kind }) => kind === 'core');
        const x = (cave.things[at].x + 0.5) * CELL;
        const y = (cave.things[at].y + 1) * CELL;
        if(dive.isCoreOpen || dive.gone.has(at) || !this.isShown(x, y)) return;
        this.sprite('lock', x - lock.w / 2, y - lock.h - 1);
        const width = dive.trophies.length * LOCK.apart + LOCK.edge;
        const left = Math.round(x - width / 2);
        const top = y - core.h - LOCK.over - LOCK.height;
        ctx.fillStyle = LOOK.panel.fill;
        ctx.fillRect(left, top, width, LOCK.height);
        ctx.fillStyle = LOOK.panel.line;
        ctx.fillRect(left, top, width, 1);
        dive.trophies.forEach((treasure, place) => {
            const isFound = dive.hasFound(treasure);
            const name = `${TREASURES[treasure].name}Find`;
            const { w, h } = ART[name];
            const middle = left + LOCK.edge / 2 + (place + 0.5) * LOCK.apart;
            ctx.globalAlpha = isFound ? LOCK.dim : 1;
            this.sprite(name, middle - w / 2, top + LOCK.row - h);
            ctx.globalAlpha = 1;
            const mark = isFound ? found : missing;
            this.sprite(isFound ? 'found' : 'missing', middle - mark.w / 2, top + LOCK.row + 2);
        });
    }

    /** What it wants, an arrow, what it gives. */
    drawOffer(x, y) {
        const { ctx } = this;
        const left = Math.round(x) - 15;
        const top = y - 11;
        ctx.fillStyle = LOOK.panel.fill;
        ctx.fillRect(left, top, 30, 11);
        ctx.fillStyle = LOOK.panel.line;
        ctx.fillRect(left, top, 30, 1);
        this.sprite(MOLE.wants, left + 2, top + 3);
        const $next = Icons.canvas('next');
        ctx.drawImage($next, left + 15 - Math.floor($next.width / 2), top + 6 - Math.floor($next.height / 2));
        this.sprite(MOLE.gives, left + 20, top + 3);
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
        const [left, top] = [Math.round(x - 3) - aside, y - 19];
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
        this.ctx.fillRect(x - 5, y - 1, 10, 1);
        this.ctx.fillRect(x - 4, y - 2, 8, 1);
    }

    /** A treasure on a low stone, bobbing a little. */
    drawTreasure(treasure, x, y) {
        const { ctx } = this;
        ctx.fillStyle = '#b3c0e0';
        ctx.fillRect(Math.round(x) - 4, y - 3, 8, 1);
        ctx.fillStyle = '#7f8db5';
        ctx.fillRect(Math.round(x) - 4, y - 2, 8, 2);
        const name = `${TREASURES[treasure].name}Find`;
        const { w, h } = ART[name];
        const bob = Math.round(Math.sin(this.idle / 300) * 1.2);
        this.sprite(name, x - w / 2, y - 5 - h + bob);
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

    /** The diver on the canvas of their own, behind the same water, sign and dark as the cave around them. */
    drawBody() {
        const { ctx } = this;
        const left = this.foot.x - FIGURE.width / 2;
        const top = this.foot.y - FIGURE.above;
        const own = brushOf(this.$diver);
        own.setTransform(1, 0, 0, 1, 0, 0);
        own.imageSmoothingEnabled = false;
        own.clearRect(0, 0, FIGURE.width, FIGURE.height);
        own.translate(-left, -top);
        this.ctx = own;
        this.drawDiver();
        own.globalCompositeOperation = 'source-atop';
        this.drawWater(VEIL, { left, top, width: FIGURE.width, height: FIGURE.height });
        this.drawLock();
        this.light.cover(own);
        own.globalCompositeOperation = 'source-over';
        this.ctx = ctx;
    }

    drawDiver() {
        const { body } = this;
        const { x, y } = this.foot;
        const isFlipped = body.facing < 0;
        if(this.fallen) {
            const { w, h } = ART.faint;
            this.sprite('faint', x - w / 2, y - h, { isFlipped });
            return;
        }
        const { facing, state } = body;
        this.last = { x, y, facing };
        const [name, frame] = this.poseOf(body);
        const { w, h } = ART[name];
        const isOnRope = state === 'climb' && body.hold?.kind === 'rope';
        const sway = isOnRope ? this.swayOf(Math.floor(x / CELL), body.tile.y) : 0;
        const place = { x: x - w / 2 + sway, y: y - h };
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
            climb: { x: -2, y: TALL_PACKS.includes(pack) ? 2 : 0 },
            swim: { x: -4, y: -3 }
        };
        const { x, y } = offsets[pose] ?? { x: -5, y: isLow ? 1 : 0 };
        const left = isFlipped ? ART[pose].w - w - x : x;
        this.sprite(pack, place.x + left, place.y + y, { isFlipped });
    }

    /** The core shows before all, then the best trophy, then the heaviest thing in the pack, else how full it is. */
    packLook() {
        const { dive } = this;
        if(dive.hasCore) return 'corePack';
        const [best] = dive.prizes.toSorted((one, other) => other.value - one.value);
        if(best) return `${best.name}Pack`;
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
        if(this.labels.length === 0) return;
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

/** One number for every effect of the game, and one idea from its theme for each layer: hanging roots, glints of water
 *  on the wall, bands in the rock, haze on the floor, lichen that shines in the dark, warm cracks. Whole pixels only.
 *  index.html?fx=0.7 shows them stronger; 0 turns them off. */
const ASKED = new URLSearchParams(location.search).get('fx');
const FX = {
    strength: ASKED === null ? 0.35 : Number(ASKED),
    calm: matchMedia('(prefers-reduced-motion: reduce)'),
    get isStill() {
        return this.calm.matches || this.strength === 0;
    }
};

/** Moves an element for a moment, unless movement is not wanted. */
function nudge($element, steps, time) {
    if(!FX.isStill) $element.animate(steps, time);
}

/** Part of the fitting places that carry the idea of their layer at full strength. */
const THEME = { roots: 1.2, lakes: 1, narrows: 0.8, haze: 1.2, specks: 0.2, dark: 0.25, ember: 0.12 };

class Themes {
    constructor(view) {
        this.view = view;
    }

    /** Time for things that move: it stands still when movement is not wanted. */
    get now() {
        return FX.isStill ? 0 : this.view.now;
    }

    has(x, y, share, salt = 21) {
        return Rock.noise(x, y, salt) < share * FX.strength;
    }

    /** Behind the diver and the things, in the light of the lamp. */
    drawBehind() {
        const ideas = { roots: this.root, lakes: this.glint, narrows: this.band, gas: this.gas };
        this.each(ideas);
    }

    /** Things with a light of their own: seen without the lamp, where you have been. */
    drawShining() {
        const { cave, dive } = this.view;
        const ideas = { dark: this.lichen, ember: this.crack };
        this.each(ideas, (x, y) => dive.seen[y * cave.width + x] === 1);
        this.view.ctx.globalAlpha = 1;
    }

    each(ideas, isWanted = () => true) {
        const { cave } = this.view;
        if(FX.strength === 0) return;
        this.view.eachCell((x, y) => {
            const isInside = x >= 0 && x < cave.width && y > CAVE.surface + 1 && y < cave.height;
            if(!isInside || !isWanted(x, y)) return;
            const index = Cave.layerIndexAt(y);
            ideas[LAYERS[index].name]?.call(this, x, y, ZONES[index]);
        });
    }

    dot(color, x, y, width = 1, height = 1) {
        const { ctx } = this.view;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, width, height);
    }

    /** Two thin roots under a ceiling; only their tips move. */
    root(x, y, zone) {
        const { cave } = this.view;
        const isCeiling = !cave.isSolid(x, y) && cave.isSolid(x, y - 1);
        if(!isCeiling || cave.climbAt(x, y) || !this.has(x, y, THEME.roots)) return;
        for(const side of [1, 5]) {
            const length = 2 + Math.floor(Rock.noise(x, y, side) * 6);
            const left = x * CELL + side;
            const sway = Math.round(Math.sin(this.now / 900 + x * 1.7 + side) * 0.8);
            this.dot(zone.rock, left, y * CELL, 1, length);
            this.dot(zone.edge, left + sway, y * CELL + length, 1, 2);
        }
    }

    /** Short lines of light on the wall over a lake. */
    glint(x, y, zone) {
        const { cave, ctx } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y)) return;
        const isOverWater = [1, 2, 3].some(down => cave.isWater(x, y + down));
        if(!isOverWater || !this.has(x, y, THEME.lakes)) return;
        const seed = Rock.noise(x, y, 4);
        const slide = Math.round(Math.sin(this.now / 1100 + seed * 9) * 3);
        ctx.globalAlpha = 0.4;
        this.dot(zone.moss, x * CELL + 2 + slide, y * CELL + Math.floor(seed * CELL), 4);
        ctx.globalAlpha = 1;
    }

    /** Layers in the rock, pressed together. */
    band(x, y, zone) {
        const { cave, ctx } = this.view;
        const isInRock = cave.isSolid(x, y) && cave.isSolid(x, y - 1);
        if(!isInRock || !this.has(Math.floor(x / 4), y, THEME.narrows)) return;
        const top = y * CELL + 2 + Math.floor(Rock.noise(1, y, 6) * 4);
        const bend = Math.round(Math.sin(x / 5));
        ctx.globalAlpha = 0.35;
        this.dot(zone.edge, x * CELL, top + bend, CELL);
        ctx.globalAlpha = 1;
    }

    /** Bad air: a thin haze that lies on the floors, and a few specks. */
    gas(x, y, zone) {
        const { cave, ctx } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y)) return;
        const isFloor = cave.isSolid(x, y + 1);
        const drift = Math.floor(this.now / 700);
        ctx.globalAlpha = 0.3;
        if(isFloor && this.has(Math.floor((x + drift) / 3), y, THEME.haze)) {
            this.dot(zone.moss, x * CELL, y * CELL + 4, CELL);
            this.dot(zone.moss, x * CELL, y * CELL + 6, CELL);
        }
        ctx.globalAlpha = 0.5;
        if(this.has(x, y, THEME.specks, 3)) {
            const seed = Rock.noise(x, y, 5);
            const rise = Math.floor((this.now / 1000 * (3 + seed * 4) + seed * CELL) % CELL);
            this.dot(zone.moss, x * CELL + Math.floor(seed * CELL), y * CELL + CELL - 1 - rise);
        }
        ctx.globalAlpha = 1;
    }

    /** Points of lichen on the rock; each goes out for a while now and then. */
    lichen(x, y, zone) {
        const { cave, ctx } = this.view;
        if(!cave.isSolid(x, y) || !this.has(x, y, THEME.dark)) return;
        const seed = Rock.noise(x, y, 7);
        const isOut = Math.sin(this.now / 1600 + seed * 40) < -0.4;
        ctx.globalAlpha = isOut ? 0.3 : 0.8;
        const left = x * CELL + 1 + Math.floor(seed * 5);
        const top = y * CELL + 2 + Math.floor(Rock.noise(x, y, 8) * 4);
        this.dot(zone.moss, left, top);
        this.dot(zone.edge, left + 1, top + 1);
    }

    /** A crack in the rock with a glow that comes and goes slowly. */
    crack(x, y, zone) {
        const { cave, ctx } = this.view;
        const isInRock = cave.isSolid(x, y) && cave.isSolid(x, y - 1) && cave.isSolid(x, y + 1);
        if(!isInRock || !this.has(x, y, THEME.ember)) return;
        const seed = Rock.noise(x, y, 7);
        const glow = (Math.sin(this.now / 1300 + seed * 30) + 1) / 2;
        ctx.globalAlpha = 0.35 + Math.round(glow * 3) / 3 * 0.45;
        const [left, top] = [x * CELL, y * CELL + 1];
        const isTurned = seed < 0.5;
        [2, 3, 3, 4, 3, 4].forEach((step, row) => {
            this.dot(row === 2 ? zone.moss : zone.edge, left + (isTurned ? CELL - 1 - step : step), top + row);
        });
    }
}

/** A thing goes from one place of the window to another, in whole drawn pixels. */
class Flight {
    static TIME = 240;           // ms
    static STEPS = 8;

    static middleOf($element) {
        const { left, top, width, height } = $element.getBoundingClientRect();
        return { x: left + width / 2, y: top + height / 2 };
    }

    static go(name, from, to) {
        if(FX.isStill) return;
        const pixel = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px'));
        const snap = value => Math.round(value / pixel) * pixel;
        const $thing = make('div', 'flying', thingOf(name));
        const half = 5 * pixel;
        const frames = Array.from({ length: Flight.STEPS + 1 }, (none, step) => {
            const part = step / Flight.STEPS;
            const eased = 1 - (1 - part) ** 2;
            const x = snap(from.x + (to.x - from.x) * eased - half);
            const y = snap(from.y + (to.y - from.y) * eased - half);
            return { translate: `${x}px ${y}px`, easing: 'steps(1)' };
        });
        document.body.append($thing);
        $thing.animate(frames, Flight.TIME).onfinish = () => $thing.remove();
    }
}

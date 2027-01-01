/** One number for every effect of the game, and one idea from its theme for each layer: hanging roots, glints of water
 *  on the wall, bands of stone, reeds in the wind, haze and swamp pods, frozen falls, lichen and threads that shine in
 *  the dark, old lamps and pots, warm cracks and basalt. All of it lies on the wall far behind: never over the rock,
 *  never over the diver. Whole pixels only.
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

/** A color between two others, both as #rrggbb; part: 0 the first, 1 the second. */
function mixed(one, other, part) {
    const valuesOf = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
    const goal = valuesOf(other);
    const values = valuesOf(one).map((value, at) => Math.round(value + (goal[at] - value) * part));
    return `#${values.map(value => value.toString(16).padStart(2, '0')).join('')}`;
}

/** Part of the fitting places that carry the idea of their layer at full strength. */
const THEME = {
    roots: 1.2, lakes: 1, narrows: 0.8, reeds: 2.4, haze: 1.2, specks: 0.2, pods: 2, falls: 1.3, dark: 0.25, threads: 2, lamps: 0.85, pots: 0.95,
    ember: 0.12, basalt: 1.6
};
// what was left behind in the ruins: e and p are the light and the dark tone of the wall, g still glows
const RUINS = {
    lamp: ['..ee..', '.eeee.', '.egge.', '.egge.', '.egge.', 'eeeeee', '..ee..'],
    pots: [
        ['..eeee..', '...pp...', '.pppppp.', 'pppppppp', 'peepeepe', 'pppppppp', '.pppppp.', '..pppp..'],
        ['........', '........', '........', '.p....p.', 'pp..p.pp', 'peepeepe', '.pppppp.', '..pppp..']
    ]
};
const PILLAR = { width: 6, group: 9, least: 8, most: 44, seam: 13 };         // pixels, and pillars in a group
const REED = { apart: 2, patch: 14, least: 5, most: 15, lean: 6.5 };         // pixels
const POD = { apart: 5, wide: [11, 20], stem: 8, most: 48 };                 // tiles between two; pixels
const FALL_OF_ICE = { group: 4, strip: 3, mark: 17, most: 13 };              // tiles; pixels, pixels; tiles
// what stands taller than its own tile is drawn as long as its foot or its top is this near to the view, in tiles
const BEYOND = { x: 3, y: 13 };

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
        const ideas = {
            roots: this.root, lakes: this.glint, narrows: this.band, drafts: this.reeds, gas: this.swamp, frost: this.iceFall,
            ruins: this.remains, ember: this.glow
        };
        this.each(ideas);
    }

    /** Things with a light of their own: seen without the lamp, where you have been. */
    drawShining() {
        const { cave, dive } = this.view;
        const ideas = { dark: this.shine };
        this.each(ideas, (x, y) => dive.seen[y * cave.width + x] === 1);
    }

    /** Calls the idea of the layer for every wanted cell. Whatever it draws shows in open cells only: the rock and,
     *  for what shines, places nobody has seen lie in front of it. */
    each(ideas, isWanted = () => true) {
        const { cave } = this.view;
        if(FX.strength === 0 || !this.hasIdeaInView(ideas)) return;
        const isInside = (x, y) => x >= 0 && x < cave.width && y > CAVE.surface + 1 && y < cave.height;
        this.isShown = (x, y) => isInside(x, y) && !cave.isSolid(x, y) && isWanted(x, y);
        this.eachAround((x, y) => {
            if(!isInside(x, y)) return;
            const index = Cave.layerIndexAt(y);
            ideas[LAYERS[index].name]?.call(this, x, y, ZONES[index]);
        });
        this.layer.alpha = 1;
    }

    get layer() {
        return this.view.layer;
    }

    /** Whether a layer that shows has one of these ideas. */
    hasIdeaInView(ideas) {
        const { top } = this.view;
        const first = Cave.layerIndexAt(Math.floor(top / CELL) - BEYOND.y);
        const last = Cave.layerIndexAt(Math.ceil((top + VIEW.height) / CELL) + BEYOND.y);
        return LAYERS.slice(Math.max(0, first), last + 1).some(({ name }) => ideas[name]);
    }

    /** The cells in view and those around it, from the top down. */
    eachAround(visit) {
        const { left, top } = this.view;
        const first = { x: Math.floor(left / CELL) - BEYOND.x, y: Math.floor(top / CELL) - BEYOND.y };
        const last = { x: Math.ceil((left + VIEW.width) / CELL) + BEYOND.x, y: Math.ceil((top + VIEW.height) / CELL) + BEYOND.y };
        for(let y = first.y; y <= last.y; y++) for(let x = first.x; x <= last.x; x++) visit(x, y);
    }

    /** Cells of a danger and beside it: light decoration stays away from there, so that every danger is seen. */
    isBesideDanger(x, y) {
        const { cave } = this.view;
        if(this.dangersOf !== cave) {
            this.dangersOf = cave;
            this.nearDanger = new Set();
            for(const danger of cave.dangers) this.markAround(danger);
        }
        return this.nearDanger.has(y * cave.width + x);
    }

    markAround({ x, y, width = 1, height = 1 }) {
        const { width: row } = this.view.cave;
        for(let down = y - 1; down <= y + height; down++) {
            for(let along = x - 1; along <= x + width; along++) this.nearDanger.add(down * row + along);
        }
    }

    /** A box, as far as it lies in cells that are shown: one piece for each column of cells it crosses. */
    dot(color, x, y, width = 1, height = 1) {
        const lastColumn = Math.floor((x + width - 1) / CELL);
        for(let column = Math.floor(x / CELL); column <= lastColumn; column++) {
            const left = Math.max(x, column * CELL);
            const right = Math.min(x + width, (column + 1) * CELL);
            this.strip(color, column, left, right - left, y, y + height);
        }
    }

    /** Cells under each other that are shown make one box. */
    strip(color, column, left, width, top, bottom) {
        let from = null;
        for(let y = top; y < bottom; y = (Math.floor(y / CELL) + 1) * CELL) {
            const isShown = this.isShown(column, Math.floor(y / CELL));
            if(isShown) from ??= y;
            if(isShown || from === null) continue;
            this.layer.box(color, left, from, width, y - from);
            from = null;
        }
        if(from !== null) this.layer.box(color, left, from, width, bottom - from);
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
        const { layer } = this;
        const { cave } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y)) return;
        const isOverWater = [1, 2, 3].some(down => cave.isWater(x, y + down));
        if(!isOverWater || !this.has(x, y, THEME.lakes)) return;
        const seed = Rock.noise(x, y, 4);
        const slide = Math.round(Math.sin(this.now / 1100 + seed * 9) * 3);
        layer.alpha = 0.4;
        this.dot(zone.moss, x * CELL + 2 + slide, y * CELL + Math.floor(seed * CELL), 4);
        layer.alpha = 1;
    }

    /** Layers of stone, pressed together. */
    band(x, y, zone) {
        const { layer } = this;
        const { cave } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y) || !this.has(Math.floor(x / 4), y, THEME.narrows)) return;
        const top = y * CELL + 2 + Math.floor(Rock.noise(1, y, 6) * 4);
        const bend = Math.round(Math.sin(x / 5));
        layer.alpha = 0.35;
        this.dot(zone.edge, x * CELL, top + bend, CELL);
        layer.alpha = 1;
    }

    /** Reeds along the floors, all bent the same way by the draft. */
    reeds(x, y, zone) {
        if(!this.isOnRock(x, y) || this.isBesideDanger(x, y) || this.openFrom(x, y, -1) < 2) return;
        const { cave } = this.view;
        if(cave.thingsNear(x, y).some(at => cave.things[at].x === x && cave.things[at].y === y)) return;
        const { light } = Themes.tonesOf(zone);
        const floor = (y + 1) * CELL;
        for(let left = x * CELL; left < (x + 1) * CELL; left += REED.apart) {
            if(!this.has(Math.floor(left / REED.patch), y, THEME.reeds, 22)) continue;
            const high = REED.least + Math.floor(Rock.noise(left, y, 23) * (REED.most - REED.least));
            const lean = REED.lean + Math.sin(this.now / 500 + left * 0.12) * 3;
            this.reed(left, floor, high, lean, Rock.noise(left, y, 24) < 0.4 ? zone.edge : light);
        }
    }

    reed(left, floor, high, lean, color) {
        const bendAt = up => Math.round((up / REED.most) ** 2 * lean);
        let from = 0;
        for(let up = 1; up <= high; up++) {
            if(up < high && bendAt(up) === bendAt(from)) continue;
            this.dot(color, left + bendAt(from), floor - up, 1, up - from);
            from = up;
        }
    }

    swamp(x, y, zone) {
        this.pod(x, y, zone);
        this.gas(x, y, zone);
    }

    /** A round pod on a bent stem, one in every few tiles of floor where it has room. */
    pod(x, y, zone) {
        const group = Math.floor(x / POD.apart);
        const isHere = x === group * POD.apart + Math.floor(Rock.noise(group, y, 25) * POD.apart);
        if(!isHere || !this.isOnRock(x, y) || !this.has(group, y, THEME.pods, 26)) return;
        const seed = Rock.noise(x, y, 27);
        const wide = POD.wide[0] + Math.floor(seed * (POD.wide[1] - POD.wide[0]));
        const room = this.openFrom(x, y, -1) * CELL - 3;
        const high = Math.min(room, wide + POD.stem + Math.floor(Rock.noise(x, y, 28) * 20), POD.most);
        if(high < wide + 5) return;
        const { light, main } = Themes.tonesOf(zone);
        const [middle, floor] = [x * CELL + 4, (y + 1) * CELL];
        for(let up = 0; up < high - wide + 2; up++) this.dot(main, middle - 1 + Math.round(Math.sin(up / 7) * 2), floor - 1 - up, 3);
        const lean = Math.round(Math.sin((high - wide) / 7) * 2);
        this.bulb(middle + lean, floor - high, wide, { light, edge: zone.edge, spot: zone.moss, mouth: mixed(zone.back, zone.rock, 0.45) });
    }

    /** It swells and sinks a little, a row of pixels at the most. */
    bulb(middle, top, wide, { light, edge, spot, mouth }) {
        const swell = Math.sin(this.now / 1700 + middle) > 0.3 ? 1 : 0;
        for(let row = 0; row < wide; row++) {
            const part = (row - wide * 0.55) / (wide * 0.6);
            const half = Math.round(Math.sqrt(Math.max(0, 1 - part ** 2)) * wide / 2) + (row > wide * 0.3 && row < wide * 0.8 ? swell : 0);
            if(half === 0) continue;
            this.dot(light, middle - half, top + row, half * 2);
            this.dot(edge, middle - half, top + row);
        }
        this.dot(mouth, middle - Math.round(wide * 0.25), top + 1, Math.round(wide * 0.5), 2);
        for(const [along, down] of [[-0.2, 0.4], [0.18, 0.55], [-0.05, 0.75], [0.25, 0.3]]) {
            this.dot(spot, middle + Math.round(along * wide), top + Math.round(down * wide), 2);
        }
    }

    /** Water that froze on its way down the wall, from the ceiling to the floor. */
    iceFall(x, y, zone) {
        if(!this.isUnderRock(x, y) || !this.has(Math.floor(x / FALL_OF_ICE.group), y, THEME.falls, 29)) return;
        const open = this.openFrom(x, y, 1, FALL_OF_ICE.most);
        if(open < 3) return;
        for(let down = 0; down < open; down++) if(this.isBesideDanger(x, y + down)) return;
        const { strip, mark } = FALL_OF_ICE;
        const top = y * CELL;
        const foot = top + open * CELL;
        for(let at = Math.ceil(x * CELL / strip); at * strip < (x + 1) * CELL; at++) {
            const left = at * strip;
            const seed = Rock.noise(at, y, 30);
            const { main, light, dark } = Themes.iceTones(zone, seed);
            const end = foot - Math.floor(Rock.noise(at, y, 31) * 5);
            this.dot(main, left, top, strip, end - top);
            this.dot(light, left, top, 1, end - top);
            for(let row = top + Math.floor(seed * 20); row < end - 4; row += mark) this.dot(dark, left + 1, row, 1, 4);
            this.dot(light, left, foot - 1 - Math.round(seed * 2), strip, 3);
        }
    }

    static iceTones(zone, seed) {
        const step = Math.floor(seed * 4);
        return Themes.keep(`${zone.far} ice ${step}`, () => {
            const main = mixed(zone.far, zone.moss, 0.16 + step * 0.08);
            return { main, light: mixed(main, zone.moss, 0.35), dark: mixed(main, zone.far, 0.7) };
        });
    }

    /** Bad air: a thin haze that lies on the floors, and a few specks. */
    gas(x, y, zone) {
        const { layer } = this;
        const { cave } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y)) return;
        const isFloor = cave.isSolid(x, y + 1);
        const drift = Math.floor(this.now / 700);
        layer.alpha = 0.3;
        if(isFloor && this.has(Math.floor((x + drift) / 3), y, THEME.haze)) {
            this.dot(zone.moss, x * CELL, y * CELL + 4, CELL);
            this.dot(zone.moss, x * CELL, y * CELL + 6, CELL);
        }
        layer.alpha = 0.5;
        if(this.has(x, y, THEME.specks, 3)) {
            const seed = Rock.noise(x, y, 5);
            const rise = Math.floor((this.now / 1000 * (3 + seed * 4) + seed * CELL) % CELL);
            this.dot(zone.moss, x * CELL + Math.floor(seed * CELL), y * CELL + CELL - 1 - rise);
        }
        layer.alpha = 1;
    }

    /** Open tiles of the same layer from here on, up (-1) or down (1), as far as anybody asks. Vaults stay as they
     *  were built. */
    openFrom(x, y, step, most = 7) {
        const { cave } = this.view;
        const layer = Cave.layerIndexAt(y);
        const isOpen = row => !cave.isSolid(x, row) && !cave.isWater(x, row) && Cave.layerIndexAt(row + step) === layer;
        let open = 0;
        while(open < most && isOpen(y + open * step)) open++;
        return cave.rooms.has(y * cave.width + x) ? 0 : open;
    }

    isUnderRock(x, y) {
        const { cave } = this.view;
        return !cave.isSolid(x, y) && cave.isSolid(x, y - 1) && !cave.climbAt(x, y);
    }

    isOnRock(x, y) {
        const { cave } = this.view;
        return !cave.isSolid(x, y) && cave.isSolid(x, y + 1) && !cave.isWater(x, y) && !cave.climbAt(x, y);
    }

    stamp(rows, colors, x, y) {
        rows.forEach((row, down) => [...row].forEach((letter, along) => {
            if(letter !== '.') this.dot(colors[letter], x + along, y + down);
        }));
    }

    shine(x, y, zone) {
        this.lichen(x, y, zone);
        this.thread(x, y, zone);
    }

    /** A thread from the ceiling with a light at its end that breathes slowly. */
    thread(x, y, zone) {
        if(!this.isUnderRock(x, y) || !this.has(x, y, THEME.threads, 12)) return;
        const { layer } = this;
        const seed = Rock.noise(x, y, 13);
        const long = Math.min(8 + Math.floor(seed * 26), this.openFrom(x, y, 1) * CELL - 14);
        if(long < 6) return;
        const left = x * CELL + 1 + Math.floor(Rock.noise(x, y, 14) * 6);
        const top = y * CELL;
        const breath = (Math.sin(this.now / 1500 + seed * 50) + 1) / 2;
        layer.alpha = 0.55;
        this.dot(zone.edge, left, top, 1, long);
        for(let bead = 5; bead < long; bead += 6) this.dot(zone.moss, left, top + bead);
        layer.alpha = 0.12 + Math.round(breath * 3) / 3 * 0.18;
        this.dot(zone.moss, left - 1, top + long - 1, 3, 4);
        layer.alpha = 1;
        this.dot(zone.moss, left, top + long, 1, 2);
    }

    /** Lamps on chains that hardly burn, and old pots, whole or in pieces. */
    remains(x, y, zone) {
        const { light, main } = Themes.tonesOf(zone);
        const colors = { e: light, p: main, g: zone.moss };
        if(this.isUnderRock(x, y) && this.has(x, y, THEME.lamps, 15)) {
            const room = this.openFrom(x, y, 1) * CELL - 24;
            const long = Math.min(9 + Math.floor(Rock.noise(x, y, 16) * 24), room);
            if(long >= 6) this.lamp(x * CELL + 4, y * CELL, long, colors);
        }
        const isFree = this.isOnRock(x, y) && this.view.cave.thingsNear(x, y).length === 0;
        if(!isFree || this.openFrom(x, y, -1) < 2 || !this.has(x, y, THEME.pots, 17)) return;
        const pot = Rock.noise(x, y, 18) < 0.6 ? RUINS.pots[0] : RUINS.pots[1];
        this.stamp(pot, colors, x * CELL, y * CELL);
    }

    lamp(x, top, long, colors) {
        for(let link = 0; link < long; link += 3) {
            this.dot(colors.e, x, top + link, 1, 2);
            this.dot(colors.p, x - 1, top + link + 2, 3);
        }
        this.stamp(RUINS.lamp, colors, x - 3, top + long);
    }

    /** Pillars of basalt side by side, in groups that rise and fall. */
    basalt(x, y, zone) {
        if(!this.isOnRock(x, y)) return;
        const { width, group, least, most, seam } = PILLAR;
        const room = this.openFrom(x, y, -1) * CELL - 5;
        const floor = (y + 1) * CELL;
        for(let at = Math.ceil(x * CELL / width); at * width < (x + 1) * CELL; at++) {
            const left = at * width;
            const last = Math.floor((left + width - 1) / CELL);
            const isHere = this.has(Math.floor(at / group), y, THEME.basalt, 19);
            if(!isHere || !this.isOnRock(last, y)) continue;
            const seed = Rock.noise(at, y, 20);
            const rise = Math.sin((at % group + 0.5) / group * Math.PI);
            const high = Math.min(room, least + Math.floor((rise * 0.6 + seed * 0.4) * (most - least)));
            if(high < least) continue;
            this.pillar(left, floor - high, high, Themes.pillarTones(zone, seed), 7 + Math.floor(seed * 6), seam);
        }
    }

    pillar(left, top, high, { main, light, cap, dark }, first, seam) {
        this.dot(main, left, top, PILLAR.width, high);
        this.dot(light, left, top, 1, high);
        this.dot(cap, left, top, PILLAR.width - 1);
        for(let down = first; down < high - 2; down += seam) this.dot(dark, left + 1, top + down, PILLAR.width - 1);
    }

    /** Two tones of the wall behind, a little toward its edge: seen, but nothing to pick up. */
    static tonesOf(zone) {
        return Themes.keep(`${zone.far} wall`, () => ({ light: mixed(zone.far, zone.edge, 0.55), main: mixed(zone.far, zone.edge, 0.3) }));
    }

    static pillarTones(zone, seed) {
        const step = Math.floor(seed * 3);
        return Themes.keep(`${zone.far} pillar ${step}`, () => {
            const main = mixed(zone.far, zone.rock, 0.28 + step * 0.12);
            return { main, light: mixed(main, zone.edge, 0.3), cap: mixed(main, zone.edge, 0.55), dark: mixed(main, zone.rock, 0.5) };
        });
    }

    static keep(name, make) {
        Themes.kept ??= new Map();
        if(!Themes.kept.has(name)) Themes.kept.set(name, make());
        return Themes.kept.get(name);
    }

    /** Points of lichen; each goes out for a while now and then. */
    lichen(x, y, zone) {
        const { layer } = this;
        const { cave } = this.view;
        if(cave.isSolid(x, y) || cave.isWater(x, y) || !this.has(x, y, THEME.dark)) return;
        const seed = Rock.noise(x, y, 7);
        const isOut = Math.sin(this.now / 1600 + seed * 40) < -0.4;
        layer.alpha = isOut ? 0.3 : 0.8;
        const left = x * CELL + 1 + Math.floor(seed * 5);
        const top = y * CELL + 2 + Math.floor(Rock.noise(x, y, 8) * 4);
        this.dot(zone.moss, left, top);
        this.dot(zone.edge, left + 1, top + 1);
    }

    /** Cracks first: the pillars stand in front of them. */
    glow(x, y, zone) {
        this.crack(x, y, zone);
        this.layer.alpha = 1;
        this.basalt(x, y, zone);
    }

    /** A crack with a glow that comes and goes slowly. */
    crack(x, y, zone) {
        const { layer } = this;
        const { cave } = this.view;
        const isFree = [-1, 0, 1].every(down => !cave.isSolid(x, y + down) && !cave.isWater(x, y + down));
        if(!isFree || !this.has(x, y, THEME.ember)) return;
        const seed = Rock.noise(x, y, 7);
        const glow = (Math.sin(this.now / 1300 + seed * 30) + 1) / 2;
        layer.alpha = 0.35 + Math.round(glow * 3) / 3 * 0.45;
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

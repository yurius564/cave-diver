/** The dark over the cave, made on the graphics card. A lamp lights only what it can see; what was lit once stays dimly on
 *  the picture. Where the light of two lamps meets, the brighter one shows: their rings cut each other sharply.
 *  The open ways get the full light. Rock gets it from the open place beside it: its face as much as the way, and
 *  behind the face quickly less. */

// light: how much of the light of a way the rock behind its face gets, 0 to 1; pixels: face, one band, and all bands
const WALL = { light: 0.6, face: 2, band: 3, deep: 26 };
const RINGS = 1024;                 // steps from the middle of a lamp to its edge, by the square of the way
const FAINT = 0.05;                 // less light than this shows nothing and is not remembered
const CORNER_SLACK = 1.5;           // pixels a view may go on: the rays end between two pixels
const WIDEST = 170;                 // pixels a lamp may reach
const DAY = { reach: 76, power: 1 };        // pixels the day reaches into the mouth of the cave, and how bright it is there
const MOST_LAMPS = 64;              // in one picture
const FIELD_ROWS = 372;             // rows of pixels measured at once: a phone must not stand still for it

class CaveLight {
    constructor(view, renderer) {
        this.view = view;
        this.renderer = renderer;
        this.measureCircle();
        this.build();
        Beyond.on('restore', () => this.restore());
    }

    /** Direction from the middle of a circle to each of its pixels. */
    measureCircle() {
        this.side = WIDEST * 2 + 1;
        this.rays = new Uint16Array(this.side ** 2);
        for(let y = -WIDEST; y <= WIDEST; y++) {
            for(let x = -WIDEST; x <= WIDEST; x++) {
                const at = (y + WIDEST) * this.side + x + WIDEST;
                const turn = Math.atan2(y, x) / (Math.PI * 2) + 1;
                this.rays[at] = Math.round(turn * SIGHT.rays) % SIGHT.rays;
            }
        }
    }

    //#region [Graphics card]
    get gl() {
        return this.renderer.gl;
    }

    /** Programs and the textures that are the same for every cave. */
    build() {
        const { gl } = this;
        this.programs = {};
        for(const name of ['field', 'recall', 'still', 'lamp', 'dark']) this.programs[name] = this.program(name);
        this.corners = gl.createVertexArray();
        this.rayMap = this.texture(gl.R16UI, this.side, this.side, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.rays);
        this.depthMap = this.texture(gl.R32F, SIGHT.rays, MOST_LAMPS, gl.RED, gl.FLOAT, null);
        this.rows = [];                     // what each row of the depth map holds
        this.room = null;
    }

    /** The card lost everything: what was lit in this visit comes back in whole tiles. */
    restore() {
        this.build();
        this.targets = null;
        if(this.dive) this.show(this.dive);
        this.view.reload();
    }

    program(name) {
        const { gl } = this;
        const made = gl.createProgram();
        gl.attachShader(made, this.shader(gl.VERTEX_SHADER, LIGHT_SHADERS.vertex));
        gl.attachShader(made, this.shader(gl.FRAGMENT_SHADER, CaveLight.withNumbers(LIGHT_SHADERS[name])));
        gl.linkProgram(made);
        if(!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(`light ${name}: ${gl.getProgramInfoLog(made)}`);
        const places = {};
        const count = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS);
        for(let at = 0; at < count; at++) {
            const { name: full } = gl.getActiveUniform(made, at);
            const short = full.replace('[0]', '');
            places[short] = gl.getUniformLocation(made, full);
        }
        return { made, places };
    }

    shader(type, source) {
        const { gl } = this;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`light: ${gl.getShaderInfoLog(shader)}`);
        return shader;
    }

    /** The numbers of this file, as constants of a shader: whole ones and ones with a point. */
    static withNumbers(source) {
        const whole = {
            CELL,
            DEEP: WALL.deep,
            REACH: Math.ceil(WALL.deep / CELL),
            LEVELS: LIGHT.levels.length,
            WIDEST
        };
        const broken = {
            RINGS,
            FAINT,
            SLACK: CORNER_SLACK,
            FACE: WALL.face,
            BAND: WALL.band,
            WALL_LIGHT: WALL.light
        };
        const lines = Object.entries(whole).map(([name, value]) => `#define ${name} ${value}`);
        for(const [name, value] of Object.entries(broken)) lines.push(`#define ${name} ${value.toFixed(4)}`);
        const [version, ...rest] = source.split('\n');
        return [version, ...lines, ...rest].join('\n');
    }

    texture(inner, width, height, format, type, data) {
        const { gl } = this;
        const made = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, made);
        gl.texImage2D(gl.TEXTURE_2D, 0, inner, width, height, 0, format, type, data);
        for(const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
        for(const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
        return made;
    }

    /** A texture that can be drawn on. */
    target(inner, format, width, height) {
        const { gl } = this;
        const texture = this.texture(inner, width, height, format, gl.UNSIGNED_BYTE, null);
        const frame = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return { texture, frame, width, height };
    }

    free(target) {
        if(!target) return;
        this.gl.deleteTexture(target.texture);
        this.gl.deleteFramebuffer(target.frame);
    }

    /** Draws on a part of a target: { left, top, right, bottom } in its own pixels. */
    run(name, target, area, values, textures) {
        const { gl } = this;
        const { made, places } = this.programs[name];
        gl.useProgram(made);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
        gl.viewport(0, 0, target.width, target.height);
        gl.scissor(area.left, area.top, area.right - area.left, area.bottom - area.top);
        for(const [key, set] of Object.entries(values)) set(places[key]);
        Object.entries(textures).forEach(([key, texture], unit) => {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(places[key], unit);
        });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** What all these passes share. The engine sets its own state before it draws. */
    open() {
        const { gl } = this;
        gl.bindVertexArray(this.corners);
        gl.disable(gl.BLEND);
        gl.enable(gl.SCISSOR_TEST);
    }

    close() {
        const { gl } = this;
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        for(const unit of [3, 2, 1, 0]) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, null);
        }
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    //#endregion

    //#region [Cave]
    show(dive) {
        this.dive = dive;
        this.cave = dive.cave;
        this.width = dive.cave.width * CELL;
        this.height = dive.cave.height * CELL;
        this.depths = new Map();            // of the lamps that never move
        this.daylight = this.dayAt(this.mouth());
        this.eye = null;
        this.low = null;
        this.makeTargets();
        this.loadTiles();
        this.open();
        this.measureRock({ left: 0, top: 0, right: this.width, bottom: this.height });
        const all = { left: 0, top: 0, right: this.width, bottom: this.height };
        this.run('recall', this.targets.memory, all, {}, { uTiles: this.targets.tiles });
        this.close();
    }

    /** field: the way from rock to the nearest open pixel; memory: what was lit once. Both for the whole cave. */
    makeTargets() {
        const { gl, width, height } = this;
        if(this.targets) {
            this.free(this.targets.field);
            this.free(this.targets.memory);
            gl.deleteTexture(this.targets.tiles);
        }
        this.targets = {
            field: this.target(gl.RG8, gl.RG, width, height),
            memory: this.target(gl.R8, gl.RED, width, height),
            tiles: this.texture(gl.RG8, this.cave.width, this.cave.height, gl.RG, gl.UNSIGNED_BYTE, null)
        };
    }

    /** Which tiles are rock, and which were seen before. */
    loadTiles() {
        const { gl, cave, dive } = this;
        const tiles = new Uint8Array(cave.width * cave.height * 2);
        for(let y = 0; y < cave.height; y++) {
            for(let x = 0; x < cave.width; x++) {
                const cell = y * cave.width + x;
                tiles[cell * 2] = cave.isSolid(x, y) ? 255 : 0;
                tiles[cell * 2 + 1] = dive.seen[cell] ? 255 : 0;
            }
        }
        gl.bindTexture(gl.TEXTURE_2D, this.targets.tiles);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cave.width, cave.height, gl.RG, gl.UNSIGNED_BYTE, tiles);
    }

    measureRock({ left, top, right, bottom }) {
        const { gl, cave } = this;
        const values = { uCave: place => gl.uniform2i(place, cave.width, cave.height) };
        for(let from = top; from < bottom; from += FIELD_ROWS) {
            const part = { left, top: from, right, bottom: Math.min(bottom, from + FIELD_ROWS) };
            this.run('field', this.targets.field, part, values, { uTiles: this.targets.tiles });
        }
    }

    /** Some tiles opened or closed: the rock around them is measured again, and lamps look again at what they can reach. */
    remeasure(cells) {
        const { cave } = this;
        const reach = WALL.deep + CELL;
        const columns = cells.map(cell => cell % cave.width);
        const rows = cells.map(cell => Math.floor(cell / cave.width));
        this.loadTiles();
        this.open();
        this.measureRock({
            left: Math.max(0, Math.min(...columns) * CELL - reach),
            top: Math.max(0, Math.min(...rows) * CELL - reach),
            right: Math.min(this.width, (Math.max(...columns) + 1) * CELL + reach),
            bottom: Math.min(this.height, (Math.max(...rows) + 1) * CELL + reach)
        });
        this.close();
        this.depths.clear();
        this.eye = null;
        this.low = null;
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
        return [...lamps, ...this.ruinLamps()];
    }

    /** The lamps that still burn in the ruins. */
    ruinLamps() {
        const { dive, cave, view } = this;
        const isFound = ({ x, y }) => dive.seen[Math.floor((y - 2) / CELL) * cave.width + Math.floor(x / CELL)] === 1;
        return view.ruins.flames.filter(flame => view.isShown(flame.x, flame.y, 60) && isFound(flame)).map(({ x, y, name, isEmber }) => {
            const eye = { x, y: y - 3 };
            if(!this.depths.has(name)) this.depths.set(name, this.depthsFrom(eye));
            const radius = (isEmber ? 16 : 26) + Math.sin(view.idle / 150 + x) * 1.5;
            return { x, y: y - 3, eye, radius, power: 0.75, depths: this.depths.get(name) };
        });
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

    //#endregion

    //#region [Dark]
    /** Makes the dark for the picture that begins at `view.left`, `view.top`. */
    paint() {
        const { gl, view } = this;
        this.makeRoom(VIEW.width, VIEW.height);
        const { open, dark } = this.room;
        const lamps = this.lamps().slice(0, MOST_LAMPS);
        this.shown = lamps;
        this.loadDepths(lamps);
        const margin = WALL.deep;
        const origin = { x: view.left - margin, y: view.top - margin };
        const wide = { left: 0, top: 0, right: VIEW.width + 2 * margin, bottom: VIEW.height + 2 * margin };

        this.open();
        this.run('still', open, wide, {
            ...this.placeOf(origin),
            uSurface: place => gl.uniform1i(place, CAVE.surface * CELL),
            uSeen: place => gl.uniform1f(place, LIGHT.seen / 255)
        }, { uField: this.targets.field.texture, uMemory: this.targets.memory.texture });

        // of two lamps the one with less dark wins
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MIN);
        lamps.forEach((lamp, row) => this.addLamp(lamp, row, open, origin, wide, false));
        gl.disable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);

        const shown = { left: view.left, top: view.top, right: view.left + VIEW.width, bottom: view.top + VIEW.height };
        lamps.forEach((lamp, row) => this.addLamp(lamp, row, this.targets.memory, { x: 0, y: 0 }, shown, true));

        const picture = { left: 0, top: 0, right: VIEW.width, bottom: VIEW.height };
        const place = this.placeOf({ x: view.left, y: view.top });
        this.run('dark', dark, picture, place, { uField: this.targets.field.texture, uOpen: open.texture });
        this.close();
    }

    /** The dark over one open pixel, 0 to 1, by the rules of the lamp shader: the diver is not in the picture of the cave. */
    shadeAt(x, y) {
        if(y < CAVE.surface * CELL) return 0;
        let least = LIGHT.seen;
        for(const lamp of this.shown) least = Math.min(least, this.shadeOf(lamp, x, y));
        return least / 255;
    }

    shadeOf({ x: middleX, y: middleY, eye, radius, power, depths }, x, y) {
        const part = ((x - middleX) ** 2 + (y - middleY) ** 2) / radius ** 2;
        if(part >= 1) return LIGHT.seen;
        const light = Math.min(1, (1 - Math.sqrt(Math.floor(part * RINGS) / RINGS)) * power);
        const away = { x: x - eye.x, y: y - eye.y };
        if(light <= FAINT || Math.max(Math.abs(away.x), Math.abs(away.y)) > WIDEST) return LIGHT.seen;
        const ray = this.rays[(away.y + WIDEST) * this.side + away.x + WIDEST];
        if(Math.hypot(away.x, away.y) > depths[ray] + CORNER_SLACK) return LIGHT.seen;
        const last = LIGHT.levels.length - 1;
        const level = Math.floor((1 - light) * last + 0.4);
        return Math.min(LIGHT.seen, LIGHT.levels[Math.min(last, level)]);
    }

    /** Puts the dark on a layer of the picture. */
    cover(layer) {
        const { dark } = this.room;
        const [red, green, blue] = LIGHT.color.map(value => value.toString(16).padStart(2, '0'));
        const texture = { gl: dark.texture, w: dark.width, h: dark.height };
        const part = { x: 0, y: 0, w: VIEW.width, h: VIEW.height };
        layer.picture(texture, this.view.left, this.view.top, part, `#${red}${green}${blue}`);
    }

    /** Canvases for a picture of this size; larger ones are kept, because the camera goes closer and back. */
    makeRoom(width, height) {
        const { gl, room } = this;
        if(room && room.dark.width >= width && room.dark.height >= height) return;
        this.free(room?.open);
        this.free(room?.dark);
        const most = { width: Math.max(width, room?.dark.width ?? 0), height: Math.max(height, room?.dark.height ?? 0) };
        const margin = 2 * WALL.deep;
        this.room = {
            open: this.target(gl.R8, gl.RED, most.width + margin, most.height + margin),
            dark: this.target(gl.RGBA8, gl.RGBA, most.width, most.height)
        };
    }

    placeOf({ x, y }) {
        const { gl, width, height } = this;
        return {
            uOrigin: place => gl.uniform2i(place, x, y),
            uSize: place => gl.uniform2i(place, width, height)
        };
    }

    /** How far every ray of a lamp comes; a row is sent only when it is another one than before. */
    loadDepths(lamps) {
        const { gl, rows } = this;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.depthMap);
        lamps.forEach(({ depths }, row) => {
            if(rows[row] === depths) return;
            rows[row] = depths;
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, SIGHT.rays, 1, gl.RED, gl.FLOAT, depths);
        });
    }

    /** Lights the open pixels a lamp can see, or remembers them. `area`: the most of the target it may touch. */
    addLamp({ x, y, eye, radius, power }, row, target, origin, area, isMemory) {
        const { gl } = this;
        const own = {
            left: Math.max(area.left, 0, Math.floor(x - radius) - origin.x),
            top: Math.max(area.top, 0, Math.floor(y - radius) - origin.y),
            right: Math.min(area.right, target.width, Math.ceil(x + radius) + 1 - origin.x),
            bottom: Math.min(area.bottom, target.height, Math.ceil(y + radius) + 1 - origin.y)
        };
        if(own.left >= own.right || own.top >= own.bottom) return;
        const levels = LIGHT.levels.map(level => level / 255);
        this.run('lamp', target, own, {
            ...this.placeOf(origin),
            uLamp: place => gl.uniform4f(place, x, y, radius, power),
            uEye: place => gl.uniform2i(place, eye.x, eye.y),
            uRow: place => gl.uniform1i(place, row),
            uIsMemory: place => gl.uniform1i(place, Number(isMemory)),
            uLevels: place => gl.uniform1fv(place, levels),
            uSeen: place => gl.uniform1f(place, LIGHT.seen / 255)
        }, { uField: this.targets.field.texture, uRays: this.rayMap, uDepths: this.depthMap });
    }
    //#endregion
}

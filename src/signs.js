/** What stands on the picture and does not zoom with the cave: the way down, the sign of a new layer, the red edges of
 *  low air, and the map. A layer pinned to the screen, in the pixels of the interface. */

const SIGN_UNDER_PACK = 124;     // drawn pixels from the top of a phone: under four rows of slots and two of habits

const SIGN_BESIDE_PACK = 203;    // and from the left of a wide window: beside twelve slots

const SIGNS_PAUSE = 30;          // ms until the signs are drawn again: they change slowly

class Signs {
    constructor(view, layer) {
        this.view = view;
        this.layer = layer;
        this.strip = { top: 30, height: 120 };
        this.mapRight = 0;
        this.resize(VIEW.width, VIEW.height, 1);
        Beyond.on('restore', () => { this.map = null; });
    }

    get dive() { return this.view.dive; }
    get cave() { return this.view.cave; }
    get now() { return this.view.now; }
    get idle() { return this.view.idle; }

    /** pixel: of the screen, for one of the interface */
    resize(width, height, pixel) {
        this.width = width;
        this.height = height;
        this.layer.size = pixel;
        this.drawnAt = -Infinity;
    }

    /** The depth strip goes under the panel in the corner and stays off the thumbs. */
    placeDepth(panelBottom, thumbs) {
        const top = Math.round(panelBottom + 14);
        const room = this.height - top - Math.round(thumbs) - 16;
        this.strip = { top, height: Math.max(40, Math.min(220, room)) };
    }

    draw() {
        if(this.now - this.drawnAt < SIGNS_PAUSE) return;
        this.drawnAt = this.now;
        this.layer.clear();
        this.drawLowAir();
        this.drawDepth();
        this.drawLayerSign();
        if(this.view.isMapOpen) this.drawMap();
        else this.dropMap();
    }

    /** The open places somebody saw as a picture, one pixel for each tile. Nothing changes on it while it is open. */
    makeMap() {
        const { cave, dive } = this;
        const image = new ImageData(cave.width, cave.height);
        for(let y = 0; y < cave.height; y++) {
            for(let x = 0; x < cave.width; x++) {
                const cell = y * cave.width + x;
                const isWall = cave.isSolid(x, y) && cave.ruins.colorAt(cell) === null;
                if(!dive.seen[cell] || isWall) continue;
                image.data.set([...Rock.channels(this.mapColor(x, y)), 255], cell * 4);
            }
        }
        this.map = this.view.renderer.texture(image, 'nearest');
    }

    mapColor(x, y) {
        const { cave } = this;
        const ofRuin = cave.ruins.colorAt(y * cave.width + x);
        if(ofRuin) return ofRuin;
        if(cave.climbAt(x, y)) return WOOD.light;
        if(cave.isWater(x, y)) return WATER.main;
        if(y < CAVE.surface) return LOOK.sky[1];
        return Rock.zoneAt(y).far;
    }

    dropMap() {
        if(this.map) this.view.renderer.drop(this.map);
        this.map = null;
    }

    drawMap() {
        const { layer, cave, dive } = this;
        if(!this.map) this.makeMap();
        layer.box(`${INK}e6`, 0, 0, this.width, this.height);
        // a narrow window has the layers on the left and cuts rock off on both sides
        const middle = Math.round((this.width - cave.width) / 2);
        const left = Math.max(-2, Math.min(middle, Math.round(this.mapRight - cave.width)));
        // the map follows the diver up and down: the cave is taller than the screen
        const wanted = Math.round(this.height / 2 - dive.diver.tile.y);
        const top = Math.max(this.height - cave.height - 4, Math.min(4, wanted));
        layer.picture(this.map, left, top);
        const mark = (x, y, color, size = 3) => {
            layer.box(INK, left + x - 2, top + y - 2, size + 2, size + 2);
            layer.box(color, left + x - 1, top + y - 1, size, size);
        };
        dive.lit.forEach(index => {
            const { x, y } = cave.things[index];
            mark(x, y, this.view.isBurning(index) ? '#ff9a5c' : '#7f8db5');
        });
        this.drawMapLayers(Math.max(12, left - 8), top);
        mark(dive.stationX('shop'), dive.home.y, '#e0aa6a');
        if(dive.bag) this.drawFallen(left + dive.bag.x, top + dive.bag.y);
        if(Math.floor(this.now / 300) % 2) mark(dive.diver.tile.x, dive.diver.tile.y, '#ffd75a');
    }

    /** The pack that lies where you fell. On a wide window the map is taller than the screen: then the mark waits at the
     *  edge, with an arrow to the way it is. */
    drawFallen(x, y) {
        const { layer } = this;
        const pack = Pictures.parts.get('icon fallen');
        const half = { x: Math.floor(pack.w / 2), y: Math.floor(pack.h / 2) };
        const edge = half.y + 10;
        const shown = Math.max(edge, Math.min(this.height - edge, y));
        layer.icon('fallen', x - half.x, shown - half.y);
        if(shown === y) return;
        const isUnder = y > shown;
        const name = isUnder ? 'down' : 'up';
        const arrow = Pictures.parts.get(`icon ${name}`);
        const arrowY = isUnder ? shown + half.y + 1 : shown - half.y - arrow.h - 1;
        layer.icon(name, x - Math.floor(arrow.w / 2), arrowY);
    }

    /** A band of the layer colors beside the map, with the icon of each layer once it was reached. */
    drawMapLayers(left, top) {
        const { layer } = this;
        LAYERS.forEach(({ name }, index) => {
            const from = Cave.layerTop(index);
            const to = Cave.layerTop(index + 1);
            layer.box(INK, left - 1, top + from - 1, 6, to - from + 2);
            layer.box(ZONES[index].edge, left, top + from, 4, to - from);
            if(index > this.dive.layersSeen) return;
            const { w, h } = Pictures.parts.get(`icon ${name}`);
            const middle = top + Math.round((from + to) / 2);
            layer.icon(name, left - w - 3, middle - Math.round(h / 2));
        });
    }

    /** A framed box in the style of the panels. */
    frame(left, top, width, height, fill = LOOK.panel.fill) {
        const { layer } = this;
        layer.box(INK, left - 1, top - 1, width + 2, height + 2);
        layer.box(INK, left + 1, top + height + 1, width + 1);
        layer.box(fill, left, top, width, height);
        layer.box(LOOK.panel.line, left, top, width);
    }

    /** The way down at the right edge: one band for every layer, the diver, the deepest point, the fires. */
    drawDepth() {
        const { layer, dive } = this;
        const strip = { left: this.width - 9, ...this.strip };
        const { meters } = this.cave;
        const at = row => strip.top + Math.round(Math.min(meters, row - CAVE.surface) / meters * strip.height);
        this.frame(strip.left - 1, strip.top - 1, 5, strip.height + 2, INK);
        ZONES.forEach(({ edge, rock }, index) => {
            const from = at(Cave.layerTop(index));
            const to = at(Cave.layerTop(index + 1));
            const isSeen = index <= dive.layersSeen;
            layer.box(isSeen ? edge : rock, strip.left, from, 3, to - from);
        });
        dive.lit.forEach(index => {
            layer.box('#ff9a5c', strip.left + 1, at(this.cave.things[index].y));
        });
        this.drawGoalMark(strip.left, strip.top + strip.height);
        layer.box('#ffffff', strip.left - 1, at(CAVE.surface + dive.deepest), 5);
        this.drawDepthMarker(strip.left, at(CAVE.surface + dive.depth));
    }

    /** The core at the lower end of the strip, dark once it was taken. */
    drawGoalMark(left, y) {
        const { layer, dive } = this;
        const isThere = !dive.hasCore && !dive.hasWon;
        const color = isThere ? '#ffd75a' : '#56648f';
        layer.box(INK, left - 3, y, 9, 9);
        layer.box(color, left - 1, y + 1, 5, 7);
        layer.box(color, left - 2, y + 2, 7, 5);
        layer.box(isThere ? '#ffffff' : '#7f8db5', left, y + 3, 2, 2);
    }

    drawDepthMarker(left, y) {
        const { layer } = this;
        layer.box(INK, left - 5, y - 3, 4, 7);
        layer.box('#ffd75a', left - 4, y - 2, 1, 5);
        layer.box('#ffd75a', left - 3, y - 1, 1, 3);
        layer.box('#ffd75a', left - 2, y);
        layer.text(`${this.dive.depth}`, left - 7, y + 4, '#ffffff', 'right');
    }

    /** The edges of the screen beat red while the air runs out. */
    drawLowAir() {
        const { dive, layer } = this;
        const part = dive.air / dive.maxAir;
        if(part >= 0.25 || dive.depth < 2) return;
        const beat = (Math.sin(this.idle / (part < 0.1 ? 90 : 180)) + 1) / 2;
        const width = 2 + Math.round(beat * 2);
        const red = '#ee5a52';
        layer.alpha = 0.65;
        layer.box(red, 0, 0, this.width, width);
        layer.box(red, 0, this.height - width, this.width, width);
        layer.box(red, 0, 0, width, this.height);
        layer.box(red, this.width - width, 0, width, this.height);
        layer.alpha = 1;
    }

    drawLayerSign() {
        if(!this.view.layerSign) return;
        const { layer } = this;
        const age = (this.now - this.view.layerSign.start) / 1000;
        if(age > 2.6) {
            this.view.layerSign = null;
            return;
        }
        const slide = Math.min(1, age * 5, (2.6 - age) * 5);
        const { index } = this.view.layerSign;
        const { name } = LAYERS[index];
        const { h } = Pictures.parts.get(`icon ${name}`);
        const box = { width: 36, height: 17 };
        const isTall = this.height > this.width;
        const middle = Math.round((this.width - box.width) / 2);
        const left = isTall ? middle : Math.max(middle, SIGN_BESIDE_PACK);
        // a tall window has the pack up there: the sign opens under it instead of sliding down over it
        const top = isTall ? SIGN_UNDER_PACK : Math.round(-box.height + slide * (box.height + 26));
        if(isTall) {
            const open = Math.round(slide * (box.height + 3));
            layer.frame = { left: left - 1, top: top - 1, right: left + box.width + 3, bottom: top - 1 + open };
        }
        this.frame(left, top, box.width, box.height, ZONES[index].rock);
        layer.icon(name, left + 4, top + Math.round((box.height - h) / 2));
        layer.text(`${index + 1}`, left + 25, top + 12, ZONES[index].moss);
        layer.frame = null;
    }
}

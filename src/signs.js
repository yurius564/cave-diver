/** What stands on the picture and does not zoom with the cave: the way down, the sign of a new layer, the red edges of
 *  low air, and the map. A canvas of its own, in the pixels of the interface. */

const SIGN_UNDER_PACK = 124;     // drawn pixels from the top of a phone: under four rows of slots and two of habits

const SIGN_BESIDE_PACK = 203;    // and from the left of a wide window: beside twelve slots

const SIGNS_PAUSE = 30;          // ms until the signs are drawn again: they change slowly

class Signs {
    constructor(view, $cvn) {
        this.view = view;
        this.$cvn = $cvn;
        this.ctx = brushOf($cvn);
        this.strip = { top: 30, height: 120 };
        this.mapRight = 0;
        this.resize(VIEW.width, VIEW.height);
    }

    get dive() { return this.view.dive; }
    get cave() { return this.view.cave; }
    get now() { return this.view.now; }
    get idle() { return this.view.idle; }

    resize(width, height) {
        this.width = width;
        this.height = height;
        this.drawnAt = -Infinity;
        this.$cvn.width = width;
        this.$cvn.height = height;
        this.$cvn.style.setProperty('--signs-width', width);
        this.$cvn.style.setProperty('--signs-height', height);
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
        this.ctx.clearRect(0, 0, this.width, this.height);
        this.drawLowAir();
        this.drawDepth();
        this.drawLayerSign();
        if(this.view.isMapOpen) this.drawMap();
    }

    /** The cave as far as it was seen, one pixel for each tile. */
    drawMap() {
        const { ctx, cave, dive } = this;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `${INK}e6`;
        ctx.fillRect(0, 0, this.width, this.height);
        // a narrow window has the layers on the left and cuts rock off on both sides
        const middle = Math.round((this.width - cave.width) / 2);
        const left = Math.max(-2, Math.min(middle, Math.round(this.mapRight - cave.width)));
        // the map follows the diver up and down: the cave is taller than the screen
        const wanted = Math.round(this.height / 2 - dive.diver.tile.y);
        const top = Math.max(this.height - cave.height - 4, Math.min(4, wanted));
        for(let y = 0; y < cave.height; y++) {
            for(let x = 0; x < cave.width; x++) {
                if(!dive.seen[y * cave.width + x] || cave.isSolid(x, y)) continue;
                const climb = cave.climbAt(x, y);
                const open = y < CAVE.surface ? LOOK.sky[1] : Rock.zoneAt(y).far;
                ctx.fillStyle = climb ? WOOD.light : cave.isWater(x, y) ? WATER.main : open;
                ctx.fillRect(left + x, top + y, 1, 1);
            }
        }
        const mark = (x, y, color, size = 3) => {
            ctx.fillStyle = INK;
            ctx.fillRect(left + x - 2, top + y - 2, size + 2, size + 2);
            ctx.fillStyle = color;
            ctx.fillRect(left + x - 1, top + y - 1, size, size);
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
        const { ctx } = this;
        const $pack = Icons.canvas('fallen');
        const half = { x: Math.floor($pack.width / 2), y: Math.floor($pack.height / 2) };
        const edge = half.y + 10;
        const shown = Math.max(edge, Math.min(this.height - edge, y));
        ctx.drawImage($pack, x - half.x, shown - half.y);
        if(shown === y) return;
        const isUnder = y > shown;
        const $arrow = Icons.canvas(isUnder ? 'down' : 'up');
        const arrowY = isUnder ? shown + half.y + 1 : shown - half.y - $arrow.height - 1;
        ctx.drawImage($arrow, x - Math.floor($arrow.width / 2), arrowY);
    }

    /** A band of the layer colors beside the map, with the icon of each layer once it was reached. */
    drawMapLayers(left, top) {
        const { ctx } = this;
        LAYERS.forEach((layer, index) => {
            const from = Cave.layerTop(index);
            const to = Cave.layerTop(index + 1);
            ctx.fillStyle = INK;
            ctx.fillRect(left - 1, top + from - 1, 6, to - from + 2);
            ctx.fillStyle = ZONES[index].edge;
            ctx.fillRect(left, top + from, 4, to - from);
            if(index > this.dive.layersSeen) return;
            const $icon = this.view.layerIcon(index);
            const middle = top + Math.round((from + to) / 2);
            ctx.drawImage($icon, left - $icon.width - 3, middle - Math.round($icon.height / 2));
        });
    }
    /** A framed box in the style of the panels. */
    frame(left, top, width, height, fill = LOOK.panel.fill) {
        const { ctx } = this;
        ctx.fillStyle = INK;
        ctx.fillRect(left - 1, top - 1, width + 2, height + 2);
        ctx.fillRect(left + 1, top + height + 1, width + 1, 1);
        ctx.fillStyle = fill;
        ctx.fillRect(left, top, width, height);
        ctx.fillStyle = LOOK.panel.line;
        ctx.fillRect(left, top, width, 1);
    }

    /** The way down at the right edge: one band for every layer, the diver, the deepest point, the fires. */
    drawDepth() {
        const { ctx, dive } = this;
        const strip = { left: this.width - 9, ...this.strip };
        const { meters } = this.cave;
        const at = row => strip.top + Math.round(Math.min(meters, row - CAVE.surface) / meters * strip.height);
        this.frame(strip.left - 1, strip.top - 1, 5, strip.height + 2, INK);
        LAYERS.forEach((layer, index) => {
            const from = at(Cave.layerTop(index));
            const to = at(Cave.layerTop(index + 1));
            ctx.fillStyle = index <= dive.layersSeen ? ZONES[index].edge : ZONES[index].rock;
            ctx.fillRect(strip.left, from, 3, to - from);
        });
        ctx.fillStyle = '#ff9a5c';
        dive.lit.forEach(index => {
            ctx.fillRect(strip.left + 1, at(this.cave.things[index].y), 1, 1);
        });
        this.drawGoalMark(strip.left, strip.top + strip.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(strip.left - 1, at(CAVE.surface + dive.deepest), 5, 1);
        this.drawDepthMarker(strip.left, at(CAVE.surface + dive.depth));
    }

    /** The core at the lower end of the strip, dark once it was taken. */
    drawGoalMark(left, y) {
        const { ctx, dive } = this;
        const isThere = !dive.hasCore && !dive.hasWon;
        ctx.fillStyle = INK;
        ctx.fillRect(left - 3, y, 9, 9);
        ctx.fillStyle = isThere ? '#ffd75a' : '#56648f';
        ctx.fillRect(left - 1, y + 1, 5, 7);
        ctx.fillRect(left - 2, y + 2, 7, 5);
        ctx.fillStyle = isThere ? '#ffffff' : '#7f8db5';
        ctx.fillRect(left, y + 3, 2, 2);
    }

    drawDepthMarker(left, y) {
        const { ctx } = this;
        ctx.fillStyle = INK;
        ctx.fillRect(left - 5, y - 3, 4, 7);
        ctx.fillStyle = '#ffd75a';
        ctx.fillRect(left - 4, y - 2, 1, 5);
        ctx.fillRect(left - 3, y - 1, 1, 3);
        ctx.fillRect(left - 2, y, 1, 1);
        ctx.font = '10px "Pixel 5x7"';
        ctx.textAlign = 'right';
        View.write(ctx, `${this.dive.depth}`, left - 7, y + 4, '#ffffff');
        ctx.textAlign = 'center';
    }

    /** The edges of the screen beat red while the air runs out. */
    drawLowAir() {
        const { dive, ctx } = this;
        const part = dive.air / dive.maxAir;
        if(part >= 0.25 || dive.depth < 2) return;
        const beat = (Math.sin(this.idle / (part < 0.1 ? 90 : 180)) + 1) / 2;
        const width = 2 + Math.round(beat * 2);
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = '#ee5a52';
        ctx.fillRect(0, 0, this.width, width);
        ctx.fillRect(0, this.height - width, this.width, width);
        ctx.fillRect(0, 0, width, this.height);
        ctx.fillRect(this.width - width, 0, width, this.height);
        ctx.globalAlpha = 1;
    }

    drawLayerSign() {
        if(!this.view.layerSign) return;
        const { ctx } = this;
        const age = (this.now - this.view.layerSign.start) / 1000;
        if(age > 2.6) {
            this.view.layerSign = null;
            return;
        }
        const slide = Math.min(1, age * 5, (2.6 - age) * 5);
        const { index } = this.view.layerSign;
        const $icon = this.view.layerIcon(index);
        const box = { width: 36, height: 17 };
        const isTall = this.height > this.width;
        const middle = Math.round((this.width - box.width) / 2);
        const left = isTall ? middle : Math.max(middle, SIGN_BESIDE_PACK);
        // a tall window has the pack up there: the sign opens under it instead of sliding down over it
        const top = isTall ? SIGN_UNDER_PACK : Math.round(-box.height + slide * (box.height + 26));
        ctx.save();
        if(isTall) {
            const open = Math.round(slide * (box.height + 3));
            ctx.beginPath();
            ctx.rect(left - 1, top - 1, box.width + 4, open);
            ctx.clip();
        }
        this.frame(left, top, box.width, box.height, ZONES[index].rock);
        ctx.drawImage($icon, left + 4, top + Math.round((box.height - $icon.height) / 2));
        ctx.font = '10px "Pixel 5x7"';
        ctx.textAlign = 'center';
        View.write(ctx, `${index + 1}`, left + 25, top + 12, ZONES[index].moss);
        ctx.restore();
    }
}

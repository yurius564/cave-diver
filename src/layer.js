/** One layer of the picture, as a node of the scene: boxes of color and parts of the sheet, drawn in the order they were
 *  put down. It keeps them until it is cleared, so the camera can move on over a layer that did not change.
 *  Places are in pixels of the cave with y down, as in the rules; the engine has y up. */
class Layer extends Node {
    constructor({ isOnScreen = false } = {}) {
        super();
        this.screen = isOnScreen;
        this.size = 1;                   // units of the scene for one pixel of this layer
        this.alpha = 1;
        this.shift = { x: 0, y: 0 };     // of the whole layer: may be a part of a pixel
        this.frame = null;               // { left, top, right, bottom }: what is outside of it is cut off
        this.cover = null;               // (x, y) => { color, amount }: what lies over each pixel of the sprites
        this.items = [];
        this.count = 0;
    }

    clear() {
        this.count = 0;
        this.alpha = 1;
        this.frame = null;
    }

    draw(view, screen, push) {
        // the camera of the window looks at nothing left of the cave: the layers of the cave are for the view
        const isForView = this.screen || view.maxX > 0;
        if(!this.visible || this.screen !== screen || !isForView) return;
        for(let at = 0; at < this.count; at++) push(this.items[at]);
    }

    /** A box of one color: '#rrggbb' or '#rrggbbaa'. */
    box(color, x, y, width = 1, height = 1) {
        const white = Pictures.parts.get('white');
        const middle = { x: white.x + 1, y: white.y + 1, w: 1, h: 1 };
        this.put(Pictures.texture, middle, x, y, width, height, color);
    }

    /** What was drawn see-through leaves a picture see-through as well: this makes it solid and adds no color. */
    solid(x, y, width, height) {
        this.box('#000000', x, y, width, height);
        this.items[this.count - 1].blend = 'add';
    }

    /** A sprite; its place is rounded to a whole pixel. */
    sprite(name, x, y, { frame = 0, isFlipped = false } = {}) {
        const { x: left, y: top, w, h } = ART[name];
        const part = { x: left + frame * w, y: top, w, h };
        const place = { x: Math.round(x), y: Math.round(y) };
        if(this.cover) this.covered(part, place, isFlipped);
        else this.put(Pictures.texture, part, place.x, place.y, w, h, '#ffffff', isFlipped);
    }

    /** A sprite under its cover: pixels beside each other with the same cover are one piece. */
    covered(part, { x, y }, isFlipped) {
        for(let row = 0; row < part.h; row++) {
            let from = 0;
            let here = this.cover(x, y + row);
            for(let column = 1; column <= part.w; column++) {
                const next = column < part.w ? this.cover(x + column, y + row) : null;
                if(next && next.color === here.color && next.amount === here.amount) continue;
                const width = column - from;
                const along = isFlipped ? part.w - column : from;
                const piece = { x: part.x + along, y: part.y + row, w: width, h: 1 };
                this.put(Pictures.texture, piece, x + from, y + row, width, 1, '#ffffff', isFlipped);
                this.paintLast(here);
                from = column;
                here = next;
            }
        }
    }

    paintLast({ color, amount }) {
        const [red, green, blue] = Layer.colorOf(color);
        this.items[this.count - 1].paint = [red, green, blue, amount];
    }

    /** An icon, or its rows from `from` on. */
    icon(name, x, y, from = 0) {
        const { x: left, y: top, w, h } = Pictures.parts.get(`icon ${name}`);
        const part = { x: left, y: top + from, w, h: h - from };
        this.put(Pictures.texture, part, x, y + from, w, h - from);
    }

    /** Digits with a dark ring, as around the letters of the page. `y` is their foot line. */
    text(words, x, y, color, align = 'center') {
        const width = Pictures.widthOf(words);
        const shares = { left: 0, center: 0.5, right: 1 };
        const left = Math.round(x - width * shares[align]);
        for(const down of [-1, 0, 1]) {
            for(const along of [-1, 0, 1]) this.letters(words, left + along, y + down, INK);
        }
        this.letters(words, left, y, color);
    }

    letters(words, x, y, color) {
        let left = x;
        for(const letter of words) {
            const part = Pictures.parts.get(`letter ${letter}`);
            this.put(Pictures.texture, part, left, y - Pictures.BASE, part.w, part.h, color);
            left += Pictures.widths.get(letter);
        }
    }

    /** A whole texture, or a part of it, in its own colors. */
    picture(texture, x, y, part = { x: 0, y: 0, w: texture.w, h: texture.h }, color = '#ffffff') {
        this.put(texture, part, x, y, part.w, part.h, color);
    }

    put(texture, part, x, y, width, height, color = '#ffffff', isFlipped = false) {
        if(this.frame) {
            this.putCut(texture, part, x, y, width, height, color);
            return;
        }
        const { size, shift } = this;
        const item = this.next();
        const left = part.x / texture.w;
        const right = (part.x + part.w) / texture.w;
        item.tex = texture;
        item.x = (x + shift.x) * size;
        item.y = -(y + shift.y) * size;
        item.w = width * size;
        item.h = height * size;
        item.u0 = isFlipped ? right : left;
        item.u1 = isFlipped ? left : right;
        item.v0 = part.y / texture.h;
        item.v1 = (part.y + part.h) / texture.h;
        const [red, green, blue, alpha] = Layer.colorOf(color);
        item.tint[0] = red;
        item.tint[1] = green;
        item.tint[2] = blue;
        item.tint[3] = alpha * this.alpha;
        item.paint = null;
        item.blend = 'alpha';
    }

    /** Only what lies inside the frame. */
    putCut(texture, part, x, y, width, height, color) {
        const { frame } = this;
        const left = Math.max(x, frame.left);
        const top = Math.max(y, frame.top);
        const right = Math.min(x + width, frame.right);
        const bottom = Math.min(y + height, frame.bottom);
        if(left >= right || top >= bottom) return;
        const across = part.w / width;
        const down = part.h / height;
        const inside = {
            x: part.x + (left - x) * across,
            y: part.y + (top - y) * down,
            w: (right - left) * across,
            h: (bottom - top) * down
        };
        this.frame = null;
        this.put(texture, inside, left, top, right - left, bottom - top, color);
        this.frame = frame;
    }

    /** The items are used again: a few thousand new ones for every picture would be work for the browser. */
    next() {
        if(this.count === this.items.length) {
            this.items.push({
                tex: null, x: 0, y: 0, w: 0, h: 0, u0: 0, v0: 0, u1: 0, v1: 0, tint: [1, 1, 1, 1], z: 0, order: this.order
            });
        }
        this.count++;
        return this.items[this.count - 1];
    }

    static colors = new Map();

    static colorOf(color) {
        if(!Layer.colors.has(color)) Layer.colors.set(color, Num.color(color));
        return Layer.colors.get(color);
    }
}

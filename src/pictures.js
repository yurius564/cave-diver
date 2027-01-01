/** Every small picture of the cave on one sheet of the engine: the sprites, the icons, the letters for the small texts
 *  and a white spot for plain colors. One sheet for all of them, so that the whole cave is drawn in a few calls. */
class Pictures {
    static SOURCE = 'assets/art/art.png';
    static SHEET = 'cave';
    static WIDTH = 1728;
    static LETTERS = '0123456789+-/';
    static FONT = '10px "Pixel 5x7"';
    static LINE = 12;            // pixels of a row of letters
    static BASE = 9;             // and from its top to the foot of the letters
    static FINE = 8;             // times larger the letters are written to find their pixels

    static parts = new Map();    // name -> { x, y, w, h } on the sheet
    static widths = new Map();   // letter -> how far it is to the next one

    /** Before the engine starts: it draws its sheets when it loads. */
    static async prepare() {
        await Assets.prepare([Pictures.SOURCE]);
        const sprites = await Assets.image(Pictures.SOURCE);
        const height = Pictures.place();
        const draw = ctx => Pictures.draw(ctx, sprites);
        Beyond.sprites({ [Pictures.SHEET]: { size: [Pictures.WIDTH, height], draw } });
    }

    static get texture() {
        return Beyond.sheet(Pictures.SHEET).tex;
    }

    /** Finds a place for everything under the sprites. Returns how high the sheet is. */
    static place() {
        const gap = 1;
        const pen = { x: 0, y: SHEET.h + gap, high: 0 };
        const add = (name, w, h) => {
            if(pen.x + w > Pictures.WIDTH) Object.assign(pen, { x: 0, y: pen.y + pen.high + gap, high: 0 });
            Pictures.parts.set(name, { x: pen.x, y: pen.y, w, h });
            pen.x += w + gap;
            pen.high = Math.max(pen.high, h);
        };
        add('white', 4, 4);
        for(const name of Object.keys(ICONS)) add(`icon ${name}`, ICONS[name][0].length, ICONS[name].length);
        const pencil = document.createElement('canvas').getContext('2d');
        pencil.font = Pictures.FONT;
        for(const letter of Pictures.LETTERS) {
            const width = Math.round(pencil.measureText(letter).width);
            Pictures.widths.set(letter, width);
            add(`letter ${letter}`, width, Pictures.LINE);
        }
        return pen.y + pen.high;
    }

    static draw(ctx, sprites) {
        if(sprites) ctx.drawImage(sprites, 0, 0);
        ctx.fillStyle = '#ffffff';
        const white = Pictures.parts.get('white');
        ctx.fillRect(white.x, white.y, white.w, white.h);
        for(const name of Object.keys(ICONS)) {
            const { x, y } = Pictures.parts.get(`icon ${name}`);
            ctx.drawImage(Icons.canvas(name), x, y);
        }
        for(const letter of Pictures.LETTERS) Pictures.drawLetter(ctx, letter);
    }

    /** A letter this small comes out blurred: it is written large, and each pixel takes what is in its middle. */
    static drawLetter(ctx, letter) {
        const { FINE, BASE, FONT } = Pictures;
        const { x, y, w, h } = Pictures.parts.get(`letter ${letter}`);
        const $large = document.createElement('canvas');
        $large.width = w * FINE;
        $large.height = h * FINE;
        const pen = $large.getContext('2d', { willReadFrequently: true });
        pen.scale(FINE, FINE);
        pen.font = FONT;
        pen.fillText(letter, 0, BASE);
        const { data } = pen.getImageData(0, 0, $large.width, $large.height);
        for(let row = 0; row < h; row++) {
            for(let column = 0; column < w; column++) {
                const middle = { x: (column + 0.5) * FINE, y: (row + 0.5) * FINE };
                const alpha = data[(middle.y * $large.width + middle.x) * 4 + 3];
                if(alpha > 127) ctx.fillRect(x + column, y + row, 1, 1);
            }
        }
    }

    static widthOf(text) {
        let width = 0;
        for(const letter of text) width += Pictures.widths.get(letter) ?? 0;
        return width;
    }
}

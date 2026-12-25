/** The rock as a picture, painted once for a cave: every pixel gets its color from the layer and from how near the
 *  open places are. */

class Rock {
    constructor(cave) {
        this.cave = cave;
        this.width = cave.width * CELL;
        this.height = cave.height * CELL;
    }

    static noise(x, y, seed) {
        const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
        return value - Math.floor(value);
    }

    static zoneAt(y) {
        return LOOK.zones[Cave.layerIndexAt(y)];
    }

    static channels(color) {
        return [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
    }

    /** The whole cavern as one picture. */
    paint() {
        const $rock = document.createElement('canvas');
        $rock.width = this.width;
        $rock.height = this.height;
        const ctx = $rock.getContext('2d');
        const image = ctx.createImageData(this.width, this.height);
        const known = new Map();
        for(let y = 0; y < this.height; y++) {
            for(let x = 0; x < this.width; x++) {
                const color = this.colorAt(x, y);
                if(!known.has(color)) known.set(color, Rock.channels(color));
                const [red, green, blue] = known.get(color);
                const at = (y * this.width + x) * 4;
                image.data[at] = red;
                image.data[at + 1] = green;
                image.data[at + 2] = blue;
                image.data[at + 3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
        return $rock;
    }

    colorAt(x, y) {
        const { cave } = this;
        const column = Math.floor(x / CELL);
        const row = Math.floor(y / CELL);
        // the zones meet in a slow wave
        const wave = Math.sin(x / 23) * 1.4 + Math.sin(x / 61) * 2;
        const zone = Rock.zoneAt(row + wave);
        const cell = row * cave.width + column;
        if(cave.rooms.has(cell)) return Rock.brickColor(x, y, zone.far, zone.back);
        if(cave.walls.has(cell)) return Rock.brickColor(x, y, zone.edge, zone.stone);
        if(!cave.isSolid(column, row)) return this.openColor(zone, x, y, row);
        if(row === CAVE.surface && !cave.isSolid(column, row - 1)) return Rock.grassColor(x, y % CELL, zone.rock);
        const inside = { x: x % CELL, y: y % CELL };
        const isOpen = (dx, dy) => !cave.isSolid(column + dx, row + dy);
        return Rock.flatColor(zone, x, y, inside, isOpen);
    }

    openColor(zone, x, y, row) {
        if(row < CAVE.surface) return Rock.skyColor(x, y);
        return Rock.farColor(zone, x, y);
    }

    //#region [Flat]
    static flatColor(zone, x, y, inside, isOpen) {
        if(isOpen(0, -1)) {
            const row = Math.floor(y / CELL);
            const hang = 2 + Math.floor(Rock.noise(Math.floor(x / 2), row, 5) * 3);
            if(inside.y < 2) return zone.moss;
            if(inside.y < hang) return zone.edge;
        }
        const isLeftEnd = isOpen(-1, 0) && inside.x === 0;
        const isRightEnd = isOpen(1, 0) && inside.x === CELL - 1;
        if(isLeftEnd || isRightEnd) return zone.edge;
        return Rock.isStone(x, y) ? zone.stone : zone.rock;
    }
    //#endregion

    //#region [Shared]
    /** Laid stones of a vault: rows of four pixels, every other row half a stone along. */
    static brickColor(x, y, face, mortar) {
        const course = Math.floor(y / 4);
        const along = (x + (course % 2) * 4) % 8;
        const isMortar = y % 4 === 3 || along === 7;
        return isMortar ? mortar : face;
    }

    /** Round shapes of a second wall, further away. */
    static farColor(zone, x, y) {
        const slow = Math.sin(x / 19 + Math.sin(y / 31) * 2);
        const quick = Math.sin(y / 15 + Math.sin(x / 27) * 2);
        return slow + quick > 0.35 ? zone.back : zone.far;
    }

    /** A few wide stones in the rock, each in a block of its own. */
    static isStone(x, y) {
        const block = { x: Math.floor(x / 24), y: Math.floor(y / 14) };
        if(Rock.noise(block.x, block.y, 8) > 0.42) return false;
        const left = 2 + Math.floor(Rock.noise(block.x, block.y, 2) * 8);
        const at = { x: x % 24 - left, y: y % 14 - 4 };
        const isInside = at.x >= 0 && at.x < 11 && at.y >= 0 && at.y < 5;
        const isCorner = (at.x === 0 || at.x === 10) && (at.y === 0 || at.y === 4);
        return isInside && !isCorner;
    }

    static skyColor(x, y) {
        const { sky } = LOOK;
        const part = (y + Math.sin(x / 17) * 2) / (CAVE.surface * CELL) * sky.length;
        return sky[Math.max(0, Math.min(sky.length - 1, Math.floor(part)))];
    }

    static grassColor(x, depth, rock) {
        const { grass } = LOOK;
        const blades = Math.floor(Rock.noise(x, 1, 9) * 3);
        if(depth === 0) return grass.blade;
        if(depth < 2 + blades) return depth > 1 + blades / 2 ? grass.dark : grass.main;
        return rock;
    }
    //#endregion
}

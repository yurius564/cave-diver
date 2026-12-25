/** What can be seen from a place: the view goes straight on in every direction and ends at the rock. */

const SIGHT = { rays: 1024, tileRays: 240 };

class Sight {
    /** Pixels from a point to the first rock in every direction, none longer than `reach`. */
    static depths(cave, x, y, reach) {
        const depths = new Float32Array(SIGHT.rays);
        for(let ray = 0; ray < SIGHT.rays; ray++) {
            const angle = ray / SIGHT.rays * Math.PI * 2;
            depths[ray] = Sight.follow(cave, x, y, angle, reach);
        }
        return depths;
    }

    /** The cells seen from the middle of a tile: the open ones, and the rock where the view ends. */
    static cells(cave, { x, y }, tiles) {
        const seen = new Set([y * cave.width + x]);
        const middle = { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
        const note = (column, row) => {
            const isInside = column >= 0 && row >= 0 && column < cave.width && row < cave.height;
            if(isInside) seen.add(row * cave.width + column);
        };
        for(let ray = 0; ray < SIGHT.tileRays; ray++) {
            const angle = ray / SIGHT.tileRays * Math.PI * 2;
            Sight.follow(cave, middle.x, middle.y, angle, tiles * CELL, note);
        }
        return seen;
    }

    /** Goes from tile border to tile border along a ray. Returns how far it came; `note` hears of every tile on the way. */
    static follow(cave, x, y, angle, reach, note = null) {
        const wayX = Math.cos(angle);
        const wayY = Math.sin(angle);
        const stepX = Math.sign(wayX);
        const stepY = Math.sign(wayY);
        const tileX = Math.abs(CELL / wayX);
        const tileY = Math.abs(CELL / wayY);
        let column = Math.floor(x / CELL);
        let row = Math.floor(y / CELL);
        let nextX = Sight.toBorder(x, column, wayX);
        let nextY = Sight.toBorder(y, row, wayY);
        while(true) {
            const way = Math.min(nextX, nextY);
            if(way >= reach) return reach;
            if(nextX < nextY) {
                column += stepX;
                nextX += tileX;
            }
            else {
                row += stepY;
                nextY += tileY;
            }
            note?.(column, row);
            if(cave.isSolid(column, row)) return way;
        }
    }

    /** How long a ray goes until it leaves its first tile, on one axis. */
    static toBorder(at, tile, way) {
        if(way === 0) return Infinity;
        const border = (way > 0 ? tile + 1 : tile) * CELL;
        return (border - at) / way;
    }
}

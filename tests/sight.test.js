/** The lamp shows what can be seen from the diver, and nothing behind rock. */
const test = require('node:test');
const assert = require('node:assert');
const { Dive, Sight, CELL } = require('./load.js');

/** A small cave from rows of letters: '#' is rock. */
function drawn(rows) {
    const cave = { width: rows[0].length, height: rows.length };
    cave.isSolid = (x, y) => (rows[y]?.[x] ?? '#') === '#';
    return cave;
}

const ROOMS = drawn([
    '###########',
    '#...#.....#',
    '#...#.....#',
    '#.........#',
    '###########'
]);

test('a view goes on through open tiles and ends at the rock', () => {
    const middle = { x: 1.5 * CELL, y: 3.5 * CELL };
    const right = Sight.follow(ROOMS, middle.x, middle.y, 0, 500);
    assert.strictEqual(right, 8.5 * CELL);
    const up = Sight.follow(ROOMS, middle.x, middle.y, -Math.PI / 2, 500);
    assert.ok(Math.abs(up - 2.5 * CELL) < 0.001);
    assert.strictEqual(Sight.follow(ROOMS, middle.x, middle.y, 0, 20), 20);
});

test('the room behind a wall stays unknown, the wall itself is seen', () => {
    const seen = Sight.cells(ROOMS, { x: 2, y: 1 }, 12);
    const has = (x, y) => seen.has(y * ROOMS.width + x);
    assert.ok(has(1, 1) && has(3, 3), 'the own room');
    assert.ok(has(4, 1), 'the wall');
    assert.ok(!has(5, 1) && !has(9, 1), 'the room behind it');
});

test('in a real cave every open tile that was discovered can be seen in a straight line', () => {
    for(const seed of [3, 85, 20001]) {
        const dive = new Dive(seed);
        dive.look();
        const { tile } = dive.diver;
        const eyes = { x: tile.x, y: dive.cave.isSolid(tile.x, tile.y - 1) ? tile.y : tile.y - 1 };
        dive.seen.forEach((isSeen, cell) => {
            const x = cell % dive.cave.width;
            const y = Math.floor(cell / dive.cave.width);
            if(!isSeen || dive.cave.isSolid(x, y)) return;
            const isInLine = isOpenLine(dive.cave, eyes, { x, y });
            assert.ok(isInLine, `seed ${seed}: ${x}, ${y} from ${eyes.x}, ${eyes.y}`);
        });
    }
});

/** Is any point of the tile in a straight line with the middle of the other one? */
function isOpenLine(cave, from, to) {
    const start = { x: (from.x + 0.5) * CELL, y: (from.y + 0.5) * CELL };
    const parts = [0.02, 0.25, 0.5, 0.75, 0.98];
    return parts.some(partX => parts.some(partY => {
        const end = { x: (to.x + partX) * CELL, y: (to.y + partY) * CELL };
        const way = Math.hypot(end.x - start.x, end.y - start.y);
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        return Sight.follow(cave, start.x, start.y, angle, way) >= way - 0.001;
    }));
}

/** The proof over many caves, in parts that run side by side: proof-1.test.js to proof-5.test.js take twelve each. */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CAVE, LAYERS, VAULT, KEEP_OFF, DANGERS, HELPS, FINDS, MOLE, Dive, GEAR } = require('./load.js');

const EACH = 12;

module.exports = part => {
    const seeds = Array.from({ length: EACH }, (none, at) => ((part - 1) * EACH + at + 1) * 7919);
    const caves = seeds.map(seed => new Cave(seed));

    test(`part ${part}: every place is reached and left again, with all dangers as they are and at their worst`, () => {
        for(const cave of caves) {
            assert.equal(cave.cutPlaces(false).length, 0, `seed ${cave.seed}: as it is`);
            assert.equal(cave.cutPlaces(true).length, 0, `seed ${cave.seed}: at its worst`);
        }
    });

    test(`part ${part}: with every sealed room open it holds too, and the ores in there are reached`, () => {
        for(const cave of caves) {
            const rooms = cave.sealed;
            const inRooms = cave.things.filter(({ kind, room }) => kind === 'ore' && room !== undefined);
            const closed = cave.goodPlaces();
            for(const { x, y } of inRooms) assert.ok(!closed.has(y * cave.width + x), `seed ${cave.seed}: closed`);
            rooms.forEach(room => cave.openHollow(room));
            assert.equal(cave.cutPlaces(false).length, 0, `seed ${cave.seed}: open`);
            assert.equal(cave.cutPlaces(true).length, 0, `seed ${cave.seed}: open, at its worst`);
            const open = cave.goodPlaces();
            for(const { x, y } of inRooms) assert.ok(open.has(y * cave.width + x), `seed ${cave.seed}: reached`);
            rooms.forEach(room => cave.closeHollow(room));
        }
    });

    test(`part ${part}: everything lies where somebody can go, in its layer`, () => {
        for(const cave of caves) {
            const good = cave.goodPlaces();
            for(const { kind, room, x, y, find } of cave.things) {
                if(room !== undefined && kind === 'ore') continue;
                assert.ok(good.has(y * cave.width + x), `seed ${cave.seed}: ${kind}`);
                if(kind !== 'camp') assert.ok(!cave.isBesideDanger(x, y), `seed ${cave.seed}: ${kind} beside a danger`);
                if(find) assert.ok(FINDS[find].layers[Cave.layerIndexAt(y)] > 0, `seed ${cave.seed}: ${find}`);
            }
            const rows = [...good].map(cell => Cave.layerIndexAt(Math.floor(cell / cave.width)));
            LAYERS.forEach(({ name }, layer) => {
                assert.ok(rows.filter(row => row === layer).length > 150, `seed ${cave.seed}: ${name} has room`);
            });
            const treasures = cave.things.filter(({ kind }) => kind === 'treasure');
            assert.equal(treasures.length, VAULT.layers.length, `seed ${cave.seed}: treasures`);
            for(const { treasure, y } of treasures) assert.equal(Cave.layerIndexAt(y), VAULT.layers[treasure]);
            assert.equal(cave.countOf('mole'), LAYERS.length - MOLE.from, `seed ${cave.seed}: moles`);
            const core = cave.things.find(({ kind }) => kind === 'core');
            assert.equal(Cave.layerIndexAt(core.y), LAYERS.length - 1, `seed ${cave.seed}: core`);
            const early = cave.things.filter(({ find, y }) => find && Cave.layerIndexAt(y) < 3);
            assert.equal(new Set(early.map(({ find }) => find)).size, 10, `seed ${cave.seed}: all finds early`);
            const warm = cave.things.filter(({ kind }) => kind === 'camp').map(({ y }) => Cave.layerIndexAt(y));
            assert.ok(new Set(warm).size >= LAYERS.length - 1, `seed ${cave.seed}: fires for the lift in ${[...new Set(warm)]}`);
        }
    });

    test(`part ${part}: dangers keep off the mouth, the fires and the ends of climbs, and every kind is there`, () => {
        const ends = cave => [...cave.climb.keys()].filter(cell => {
            return !cave.climb.has(cell - cave.width) || !cave.climb.has(cell + cave.width);
        });
        const counts = Object.fromEntries(Object.keys(DANGERS).map(kind => [kind, 0]));
        for(const cave of caves) {
            const fires = cave.things.filter(({ kind }) => kind === 'camp');
            const last = ends(cave).map(cell => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) }));
            for(const { kind, at } of cave.dangers.filter(({ height }) => height > 0)) {
                counts[kind]++;
                const what = `seed ${cave.seed}: ${kind} at ${at.x}, ${at.y}`;
                const isNear = (spot, gap) => Math.abs(spot.x - at.x) <= gap && Math.abs(spot.y - at.y) <= gap;
                assert.ok(at.y >= CAVE.surface + KEEP_OFF.mouth, what);
                assert.ok(!fires.some(fire => isNear(fire, KEEP_OFF.fire)), `${what}: beside a fire`);
                assert.ok(!last.some(end => isNear(end, KEEP_OFF.wind)), `${what}: at the end of a climb`);
                assert.ok(DANGERS[kind].layers[Cave.layerIndexAt(at.y)] > 0, `${what}: in its layers`);
            }
        }
        for(const [kind, count] of Object.entries(counts)) assert.ok(count / EACH >= 3, `${kind}: ${count / EACH} in a cave`);
    });

    test(`part ${part}: helping features are there`, () => {
        const kinds = ['bell', 'lever'];
        for(const kind of kinds) {
            const count = caves.reduce((sum, cave) => sum + cave.countOf(kind), 0) / EACH;
            assert.ok(count >= 1.5, `${kind}: ${count} in a cave`);
        }
        const windy = caves.filter(cave => cave.rising.includes(1)).length;
        assert.ok(windy >= EACH - 1, `wind that lifts in ${windy} of ${EACH}`);
    });

    test(`part ${part}: the same seed gives the same cave`, () => {
        const [first] = caves;
        const again = new Cave(first.seed);
        const sketchOf = ({ things, dangers, cells }) => JSON.stringify([things, dangers, [...cells]]);
        assert.equal(sketchOf(again), sketchOf(first));
    });
};

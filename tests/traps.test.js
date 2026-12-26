/** node --test tests/traps.test.js: no load keeps somebody down, and no fire is too far */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CALM, BODY, CELL, FINDS, GEAR, loadOf } = require('./load.js');
const { waysOf, cellOf } = require('./walker.js');
const { diveOf } = require('./sketch.js');

const HABITS = Object.keys(FINDS).filter(name => FINDS[name].layers);

test('no load traps: every place is left again with it, or after putting it down', () => {
    for(let seed = 1; seed <= 3; seed++) {
        const dive = diveOf(seed * 7919);
        const { cave } = dive;
        const free = waysOf(cave, loadOf([])).to(cellOf(cave, dive.home)).cost;
        const loads = HABITS.map(name => [name]);
        loads.push(['slab', 'iron'], ['slab', 'cork', 'glass'], ['iron', 'glass']);
        for(const pack of loads) {
            const reach = waysOf(cave, loadOf(pack)).from(cellOf(cave, dive.home)).cost;
            const cells = cave.allPlaces().filter(cell => reach[cell] < Infinity);
            assert.ok(cells.length > 100, `${pack}: gets around`);
            for(const cell of cells) assert.ok(free[cell] < Infinity, `${pack}: stuck at ${cell}`);
        }
    }
});

test('the diver fits into tight places the ways do not count on, and gets out of all of them', () => {
    assert.ok(BODY.height <= CELL);
    const anyFall = { ...CALM, safeFall: 60 };
    for(let seed = 1; seed <= 3; seed++) for(const isWorst of [false, true]) {
        const { cave } = diveOf(seed * 7919);
        const { width, mouth } = cave;
        cave.room = 1;
        cave.isWorst = isWorst;
        if(isWorst) cave.hollows.filter(({ kind }) => kind === 'floor').forEach(floor => cave.openHollow(floor));
        cave.moves = null;
        const start = mouth.y * width + mouth.x;
        const home = cave.followBack(start, cave.allPlaces());
        const waysOut = cell => cave.waysFrom(cell % width, Math.floor(cell / width), anyFall).map(({ x, y }) => y * width + x);
        const out = cave.follow(start, waysOut);
        assert.ok(out.list.length > 1000, 'gets around');
        const stuck = out.list.filter(cell => home.has[cell] === 0);
        assert.deepEqual(stuck, [], `seed ${seed}, every danger at its worst: ${isWorst}`);
    }
});

test('every lake is full: no air under it, beside it or shut in by it, and no fire or danger of the dry under water', () => {
    for(let seed = 1; seed <= 4; seed++) {
        const { cave } = diveOf(seed * 7919);
        const { width } = cave;
        for(const body of cave.bodiesOfWater()) {
            const level = Math.floor(Math.min(...body) / width);
            for(const cell of body) {
                const [x, y] = [cell % width, Math.floor(cell / width)];
                for(const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const isFull = y + dy < level || cave.isSolid(x + dx, y + dy) || cave.isWater(x + dx, y + dy);
                    assert.ok(isFull, `seed ${seed}: air at ${x + dx},${y + dy}`);
                }
            }
        }
        const isWet = ({ x, y }) => cave.isWater(x, y);
        assert.ok(!cave.things.some(thing => thing.kind === 'camp' && isWet(thing)), 'fires');
        const hot = cave.dangers.filter(({ kind, height }) => (kind === 'embers' || kind === 'vent') && height > 0);
        assert.ok(!hot.some(({ at }) => isWet(at)), 'embers, vents');
        assert.ok(cave.things.every(thing => thing.kind !== 'bell' || isWet(thing)), 'bells');
        const whirls = cave.dangers.filter(({ kind, height }) => kind === 'whirl' && height > 0);
        assert.ok(whirls.every(({ x, y, height }) => cave.isWater(x + 1, y) && cave.isWater(x + 1, y + height - 1)), 'whirls');
    }
});

test('from everywhere somebody with the tank of that depth gets to a fire', () => {
    // about five tiles a second, there and back, at the air use of the layer
    const tankOf = layer => GEAR.tank.values[Math.min(2, Math.floor(layer / 3))];
    for(let seed = 1; seed <= 3; seed++) {
        const { cave } = diveOf(seed * 7919);
        const fires = [cave.mouth, ...cave.things.filter(({ kind }) => kind === 'camp')];
        const steps = new Map(fires.map(({ x, y }) => [y * cave.width + x, 0]));
        const queue = [...steps.keys()];
        for(let at = 0; at < queue.length; at++) {
            for(const cell of cave.movesOf(queue[at])) {
                if(steps.has(cell)) continue;
                steps.set(cell, steps.get(queue[at]) + 1);
                queue.push(cell);
            }
        }
        for(const [cell, count] of steps) {
            const layer = Cave.layerIndexAt(Math.floor(cell / cave.width));
            const air = count / 5 * 2 * Cave.layerAt(Math.floor(cell / cave.width)).air;
            assert.ok(air < tankOf(layer), `seed ${seed}: ${air.toFixed(0)} s of air in layer ${layer + 1}`);
        }
    }
});

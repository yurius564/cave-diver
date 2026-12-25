/** node --test tests/traps.test.js: no load keeps somebody down, and no fire is too far */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, FINDS, GEAR, loadOf } = require('./load.js');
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

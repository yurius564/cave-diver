/** node --test tests/rules.test.js */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CAVE, LAYERS, MOVES, Diver, CELL, Dive, GEAR, TREASURES, ROPE, FINDS } = require('./load.js');
const { STILL, sketch, diveOf, standing } = require('./sketch.js');

function run(diver, seconds, keys) {
    const events = [];
    for(let step = 0; step < seconds * 60; step++) {
        diver.update(1 / 60, typeof keys === 'function' ? keys(step) : keys);
        events.push(...diver.events.splice(0));
    }
    return events;
}

const item = name => ({ name, worth: FINDS[name].worth });
const names = dive => dive.pack.map(({ name }) => name);

const holdJump = (x = 0) => step => ({ x, y: 0, jump: true, pressed: step === 0 });

test('the body can do a bit more than the map counts on', () => {
    const flat = sketch(['                    ', '                    ', '                    ', '                    ', '                    ', '                    ', '                    ', '####################']);
    const jumper = standing(flat, 5, 6);
    run(jumper, 0.1, STILL);
    const start = jumper.y;
    let top = jumper.y;
    run(jumper, 0.5, step => { top = Math.min(top, jumper.y); return holdJump()(step); });
    assert.ok((start - top) / CELL > MOVES.up + 0.2, `jumps ${((start - top) / CELL).toFixed(2)} tiles`);

    const gap = sketch(['                    ', '                    ', '                    ', '                    ', '                    ', '####   #############', '####   #############']);
    const hopper = standing(gap, 2, 4);
    run(hopper, 0.1, STILL);
    run(hopper, 0.16, { ...STILL, x: 1 });
    run(hopper, 1.1, holdJump(1));
    assert.ok(hopper.x / CELL > 7, 'three tiles wide');
    assert.equal(hopper.y, 5 * CELL);

    const pool = sketch(['            ', '            ', '            ', '    ########', '    ########', '~~~~########', '~~~~########', '~~~~########', '############']);
    const swimmer = standing(pool, 2, 7);
    run(swimmer, 1.6, { x: 0, y: 0, jump: false, pressed: false });
    assert.equal(swimmer.state, 'swim', 'it floats');
    run(swimmer, 1.2, { x: 1, y: 0, jump: true, pressed: false });
    assert.ok(swimmer.y <= 3 * CELL, 'and gets out two tiles up');
});

test('the body goes through a gap of one tile, and slower on the grass than in the cave', () => {
    const tunnel = sketch(['####################', '        ####        ', '                    ', '####################']);
    const walker = standing(tunnel, 2, 2);
    run(walker, 2, { ...STILL, x: 1 });
    assert.ok(walker.x / CELL > 13, 'under the rock and out again');

    const paceAt = mouth => {
        const flat = sketch([...Array(7).fill(' '.repeat(20)), '#'.repeat(20)]);
        if(mouth) flat.mouth = mouth;
        const body = standing(flat, 2, 6);
        run(body, 1, { ...STILL, x: 1 });
        return body.vx;
    };
    assert.ok(paceAt({ x: 5, y: 6 }) < paceAt(null) * 0.8);
});

test('falling hurts from a height, deep water takes the harm away and shallow water a part of it', () => {
    const drop = depth => {
        const rows = Array.from({ length: 24 }, (none, y) => {
            if(y === 23) return '########';
            return y >= 23 - depth ? '#~~~~~~#' : '#      #';
        });
        const diver = standing(sketch(rows), 3, 3);
        const events = run(diver, 3, STILL);
        return events.filter(({ harm }) => harm !== undefined)[0];
    };
    const [ground, shallow, deep] = [drop(0), drop(1), drop(4)];
    assert.equal(ground.type, 'land');
    assert.ok(ground.harm >= 3, 'a fall of 19 tiles');
    assert.equal(shallow.type, 'splash');
    assert.ok(shallow.harm > 0 && shallow.harm < ground.harm);
    assert.equal(deep.harm, 0);
    const low = standing(sketch(['#      #', '#      #', '#      #', '#      #', '#      #', '#      #', '########']), 3, 1);
    assert.equal(run(low, 1, STILL).find(({ type }) => type === 'land').harm, 0);
});

// a ladder or rope as the caves make them: its top cell is level with the ledge beside it
const TOWER = [
    '          ',
    '          ',
    '   H      ',
    '   H######',
    '   H######',
    '   H######',
    '   H      ',
    '   H      ',
    '##########'
];

function tower(kind) {
    const cave = sketch(TOWER);
    for(const [cell] of cave.climb) cave.climb.set(cell, kind);
    return cave;
}

test('ladders and ropes: up, onto the top, and off it', () => {
    for(const kind of ['ladder', 'rope']) {
        const diver = standing(tower(kind), 3, 7);
        run(diver, 0.1, STILL);
        run(diver, 1.6, { ...STILL, y: -1 });
        assert.equal(diver.state, 'stand', `${kind}: stands on the top`);
        assert.equal(diver.y, 3 * CELL, `${kind}: level with the ledge`);
        run(diver, 0.5, { ...STILL, x: 1 });
        assert.ok(diver.y === 3 * CELL && diver.x > 4 * CELL, `${kind} at ${diver.x / CELL}, ${diver.y / CELL}`);
    }
});

const JUMP = { ...STILL, jump: true, pressed: true };

/** The highest point of a jump, in pixels over where it began. keys: what is held during it. */
function heightOf(diver, keys) {
    const from = diver.y;
    let top = from;
    diver.update(1 / 60, { ...JUMP, ...keys });
    for(let step = 0; step < 60 && diver.state === 'air' && diver.y <= from; step++) {
        diver.update(1 / 60, { ...JUMP, ...keys, pressed: false });
        top = Math.min(top, diver.y);
    }
    return from - top;
}

function hanging(kind) {
    const diver = standing(tower(kind), 3, 7);
    run(diver, 0.1, STILL);
    run(diver, 0.4, { ...STILL, y: -1 });
    assert.equal(diver.state, 'climb');
    return diver;
}

test('a jump off a ladder or rope is as high as one from the ground, also with up still held', () => {
    for(const kind of ['ladder', 'rope']) {
        const ground = heightOf(standing(tower(kind), 1, 7), { x: -1 });
        for(const y of [0, -1]) {
            const height = heightOf(hanging(kind), { x: -1, y });
            assert.ok(Math.abs(height - ground) < 1, `${kind}, y ${y}: ${height} against ${ground}`);
        }
    }
});

test('only up and down take a ladder or rope: not walking past, not jumping through, not a thumb tilted a little', () => {
    const passes = [{ x: 1 }, { x: 1, y: 1 }, { x: 1, y: -1, isFlat: true }, { x: 1, jump: true }];
    for(const kind of ['ladder', 'rope']) {
        for(const keys of passes) {
            const diver = standing(tower(kind), 1, 7);
            const states = new Set();
            run(diver, 1.2, step => {
                states.add(diver.state);
                return { ...STILL, ...keys, pressed: keys.jump === true && step === 0 };
            });
            assert.ok(!states.has('climb'), `${kind} with ${JSON.stringify(keys)}`);
            assert.ok(diver.x > 5 * CELL, `${kind} with ${JSON.stringify(keys)}: at ${diver.x / CELL}`);
        }
    }
});

test('down takes a ladder or rope in the air too, but not one you just dropped off', () => {
    for(const kind of ['ladder', 'rope']) {
        const faller = new Diver(tower(kind), 3.6 * CELL, 5 * CELL);
        run(faller, 0.1, STILL);
        assert.equal(faller.state, 'air', `${kind}: falls past`);
        run(faller, 0.05, { ...STILL, y: 1 });
        assert.equal(faller.state, 'climb', `${kind}: down holds on`);

        const high = hanging(kind);
        const states = new Set();
        run(high, 0.25, step => {
            states.add(high.state);
            return { ...STILL, y: 1, jump: true, pressed: step === 0 };
        });
        states.delete('climb');
        assert.notEqual(high.state, 'climb', `${kind}: let go with down held`);
        assert.ok(states.size > 0);
    }
});

test('feet on the floor let go of the ladder, and up on its top does not take it', () => {
    const low = hanging('rope');
    run(low, 0.6, { ...STILL, y: 1 });
    run(low, 0.1, STILL);
    assert.equal(low.state, 'stand');
    const high = standing(tower('rope'), 3, 7);
    run(high, 1.6, { ...STILL, y: -1 });
    assert.ok(heightOf(high, { y: -1 }) > 2 * CELL, 'a jump from the top with up held');
});

test('down at the top of a ladder or rope climbs down it, from the ledge or from the top', () => {
    for(const kind of ['ladder', 'rope']) {
        for(const start of [3.5, 4.2, 4.4]) {
            const diver = new Diver(tower(kind), start * CELL, 3 * CELL);
            run(diver, 0.1, STILL);
            const middle = 3.5 * CELL;
            const toward = () => (Math.abs(diver.x - middle) > 1 ? Math.sign(middle - diver.x) : 0);
            run(diver, 0.6, () => ({ ...STILL, x: toward() }));
            assert.equal(diver.y, 3 * CELL, `${kind} from ${start}: walking over the top does not fall`);
            const events = run(diver, 1, { ...STILL, y: 1 });
            assert.ok(diver.y > 6 * CELL, `${kind} from ${start}: down to ${diver.y / CELL}`);
            assert.ok(!events.some(({ harm }) => harm > 0), `${kind} from ${start}: no harm`);
        }
    }
});

test('dropping onto the top of a ladder or rope while holding down: no hanging in the air', () => {
    for(const kind of ['ladder', 'rope']) {
        for(const start of [3.5, 3.9, 4.3]) {
            const diver = new Diver(tower(kind), start * CELL, 1 * CELL);
            const heights = [];
            run(diver, 1.5, () => {
                heights.push(diver.y);
                return { ...STILL, y: 1 };
            });
            const still = heights.slice(20, 40).every(height => height === heights[20]);
            assert.ok(!still || diver.state === 'stand', `${kind} from ${start}: frozen at ${heights[20] / CELL}`);
            assert.ok(diver.y > 5 * CELL, `${kind} from ${start}: down to ${diver.y / CELL}`);
        }
    }
});

test('down at the top of the mine mouth takes the ladder', () => {
    for(let seed = 1; seed <= 6; seed++) {
        const dive = diveOf(seed * 4241);
        const { diver } = dive;
        const ladder = dive.cave.mouth.x - 4;
        for(let step = 0; step < 60 * 3 && Math.abs(diver.x - (ladder + 0.5) * CELL) > 1; step++) {
            const toward = Math.sign((ladder + 0.5) * CELL - diver.x);
            dive.update(1 / 60, { ...STILL, x: toward });
        }
        assert.equal(diver.y, CAVE.surface * CELL, `seed ${seed}: stands on the top`);
        for(let step = 0; step < 60; step++) dive.update(1 / 60, { ...STILL, y: 1 });
        assert.equal(diver.state, 'climb', `seed ${seed}`);
        assert.ok(diver.y > (CAVE.surface + 3) * CELL, `seed ${seed}: down to ${diver.y / CELL}`);
    }
});

test('a rope goes down the drop beside you, up to a ledge, and comes back', () => {
    const dive = diveOf(5);
    const { cave } = dive;
    cave.cells = sketch(Array.from({ length: cave.height }, (none, y) => {
        const line = y < 20 ? ' '.repeat(cave.width) : y < 30 ? '#'.repeat(40) + ' '.repeat(cave.width - 40) : '#'.repeat(cave.width);
        return line;
    })).cells;
    cave.climb.clear();
    cave.water.fill(0);
    dive.putDiver({ x: 39, y: 19 });
    dive.diver.facing = 1;
    const ropes = dive.ropes;
    assert.ok(dive.useRope());
    assert.deepEqual({ ...dive.lines[0] }, { x: 40, top: 19, bottom: 29 });
    assert.equal(dive.ropes, ropes - 1);
    assert.ok(dive.useRope(), 'taken again');
    assert.equal(dive.lines.length, 0);
    dive.putDiver({ x: 40, y: 29 });
    assert.ok(dive.useRope(), 'and from below');
    assert.equal(dive.lines[0].top, 19);
    for(let step = 0; step < 60 * 4; step++) dive.diver.update(1 / 60, { ...STILL, y: -1 });
    assert.ok(dive.diver.y <= 20 * CELL, 'it carries you up');
    dive.ropes = 0;
    dive.putDiver({ x: 60, y: 29 });
    assert.equal(dive.useRope(), false);
});

test('a pack has its limit, and ores jump in as long as there is room', () => {
    const dive = diveOf(11);
    const ores = dive.cave.things.map((thing, index) => ({ thing, index })).filter(({ thing }) => thing.kind === 'ore');
    for(const { thing, index } of ores.slice(0, 15)) dive.take(thing, index);
    assert.equal(dive.slotsUsed, 12);
    assert.ok(dive.sell() > 0);
    assert.equal(dive.pack.length, 0);
});

test('falling down costs nothing for good: the pack waits where you fell', () => {
    const dive = diveOf(12);
    dive.pack = [item('gold'), item('coal')];
    const core = dive.cave.things.find(({ kind }) => kind === 'core');
    dive.putDiver({ x: core.x + 0, y: core.y });
    dive.hurt(9);
    dive.fallDown();
    assert.equal(dive.pack.length, 0);
    assert.equal(dive.hearts, 3);
    assert.equal(dive.depth, 0);
    dive.putDiver(dive.bag);
    dive.touch();
    assert.deepEqual([...names(dive)], ['gold', 'coal']);
    assert.equal(dive.bag, null);
});

test('a saved dive goes on as it was', () => {
    const dive = diveOf(21);
    for(let step = 0; step < 300; step++) dive.update(1 / 60, { ...STILL, x: -1 });
    Object.assign(dive, { coins: 77, pack: [item('gem'), item('ice')], ropes: 1, dives: 3 });
    dive.given.set(5, 40);
    dive.pack[1].worth = 90;
    dive.gear.lamp = 2;
    dive.lit.add(3);
    const saved = JSON.parse(JSON.stringify(dive.toSave()));
    const again = Dive.unpack(saved);
    assert.deepEqual(JSON.parse(JSON.stringify(again.toSave())), saved);
    assert.deepEqual(again.seen, dive.seen);
});

test('two minutes of wild keys: never inside the rock, never lost', () => {
    for(let seed = 1; seed <= 6; seed++) {
        const dive = diveOf(seed * 31337);
        const random = Cave.rng(seed);
        let keys = { ...STILL };
        for(let step = 0; step < 60 * 120; step++) {
            if(step % 20 === 0) {
                const pick = () => Math.floor(random() * 3) - 1;
                keys = { x: pick(), y: random() < 0.4 ? pick() : 0, jump: random() < 0.4, pressed: random() < 0.4 };
            }
            else keys.pressed = false;
            dive.update(1 / 60, keys);
            if(step % 333 === 0) dive.useRope();
            const { diver } = dive;
            assert.ok(Number.isFinite(diver.x + diver.y));
            assert.ok(!diver.isBlocked(diver.x, diver.y), `seed ${seed}, step ${step}: inside the rock`);
        }
        assert.ok(dive.ropes + dive.lines.length >= 2, 'no rope is lost');
    }
});

test('a treasure goes on the shelf of the camp and pays; after a faint it waits in its vault again', () => {
    const dive = diveOf(77);
    const things = dive.cave.things;
    const index = things.findIndex(({ kind, treasure }) => kind === 'treasure' && treasure === 1);
    const vault = things[index];
    dive.putDiver(vault);
    dive.touch();
    assert.equal(dive.carried.length, 1);
    assert.ok(dive.gone.has(index));
    dive.hurt(9);
    dive.fallDown();
    assert.equal(dive.carried.length, 0, 'not carried after a faint');
    assert.ok(!dive.gone.has(index), 'back in the vault');
    dive.putDiver(vault);
    dive.touch();
    dive.putDiver(dive.home);
    dive.update(1 / 60, STILL);
    assert.deepEqual([...dive.museum], [1]);
    assert.equal(dive.coins, TREASURES[1].value);
    const saved = JSON.parse(JSON.stringify(dive.toSave()));
    assert.deepEqual(Dive.unpack(saved).museum, [1]);
});

test('a trophy takes slots: without room it stays in its vault, and it leaves less for the rest', () => {
    const dive = new Dive(1);
    const { things } = dive.cave;
    const index = things.findIndex(({ kind, treasure }) => kind === 'treasure' && treasure === 2);
    const { slots } = FINDS.crown;
    dive.isUnder = true;
    dive.pack = Array.from({ length: dive.valueOf('pack') - slots + 1 }, () => Dive.item('coal'));
    dive.putDiver(things[index]);
    dive.touch();
    assert.equal(dive.carried.length, 0, 'one slot too few');
    assert.ok(!dive.gone.has(index), 'it still stands there');
    dive.pack.pop();
    dive.touch();
    assert.deepEqual(dive.carriedNames, ['crown']);
    assert.equal(dive.room, 0, 'the pack is full');
    assert.ok(!dive.canHold('coal'));
    dive.pack.pop();
    assert.ok(dive.canHold('coal') && !dive.canHold('ember'), 'one slot is free, not two');
});

test('a pack that is too full, from a save of older rules, can be emptied thing by thing', () => {
    const dive = new Dive(1);
    dive.isUnder = true;
    dive.pack = Array.from({ length: dive.valueOf('pack') }, () => Dive.item('coal'));
    dive.carried = [{ treasure: 0, index: 0 }, { treasure: 1, index: 1 }];
    assert.ok(dive.room < 0);
    dive.putDown(0);
    assert.equal(dive.pack.length, dive.valueOf('pack') - 1, 'only what was picked goes');
    assert.equal(dive.dropped.length, 1);
});

test('the camp grows: ropes at the forge, map board after some sales, the shelf with a treasure', () => {
    const dive = diveOf(78);
    const standAt = name => dive.putDiver({ x: dive.stationX(name), y: dive.home.y });
    standAt('board');
    assert.equal(dive.stationHere(), null, 'no board yet');
    dive.pack = Array.from({ length: 12 }, () => item('gem'));
    assert.equal(dive.sell(), 12 * FINDS.gem.worth);
    standAt('shop');
    assert.equal(dive.stationHere(), 'shop');
    const ropes = dive.ropes;
    assert.ok(dive.buyRope());
    assert.equal(dive.ropes, ropes + 1);
    assert.equal(dive.coins, 12 * FINDS.gem.worth - ROPE.price);
    standAt('board');
    assert.equal(dive.stationHere(), 'board');
    standAt('museum');
    assert.equal(dive.stationHere(), null, 'no shelf before a treasure');
    dive.museum.push(0);
    assert.equal(dive.stationHere(), 'museum');
});

test('the dark layer shortens the lamp', () => {
    const dive = diveOf(79);
    const dark = LAYERS.findIndex(({ name }) => name === 'dark');
    dive.putDiver({ x: 2, y: Cave.layerTop(dark) + 2 });
    assert.ok(dive.lampReach < dive.valueOf('lamp'));
});

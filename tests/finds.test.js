/** node --test tests/finds.test.js: finds and their habits, fires, dives, the core */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CAVE, Diver, CELL, Dive, FINDS, FIRE, GEAR, LAYERS, AIR_USE, REST_MELT, TREASURES, loadOf } = require('./load.js');
const { STILL, line, sketch, diveOf, diveIn } = require('./sketch.js');
const { TIME, waysOf, cellOf } = require('./walker.js');

const HABITS = Object.keys(FINDS).filter(name => FINDS[name].layers);
const item = name => ({ name, worth: FINDS[name].worth });

/** Seconds until a body with these finds is where it should be, or null. */
function timeOf(cave, start, pack, keys, isThere, seconds = 3) {
    const diver = new Diver(cave, (start.x + 0.5) * CELL, (start.y + 1) * CELL);
    diver.load = loadOf(pack);
    for(let step = 0; step < 20; step++) diver.update(1 / 60, STILL);
    for(let step = 0; step < seconds * 60; step++) {
        diver.update(1 / 60, typeof keys === 'function' ? keys(step) : keys);
        if(isThere(diver)) return step / 60;
    }
    return null;
}

const jumpRight = step => ({ x: 1, y: 0, jump: true, pressed: step === 0 });

/** A step up to the right, that many tiles high. */
function ledge(height) {
    return sketch(Array.from({ length: 12 }, (none, y) => {
        if(y === 11) return line('#', 20);
        return y >= 11 - height ? line(' ', 8) + line('#', 12) : line(' ', 20);
    }));
}

const stepUp = (height, pack) => timeOf(ledge(height), { x: 7, y: 10 }, pack, jumpRight, diver => {
    return diver.state === 'stand' && diver.y <= (11 - height) * CELL && diver.x > 8.4 * CELL;
});

const LAKE = [...Array(3).fill(line(' ', 16)), ...Array(9).fill(line('~', 16)), line('#', 16)];

/** A dive in the open, on the grass or down in the first layer. */
function diveAt(seed, depth) {
    const dive = diveOf(seed);
    dive.look = () => {};
    const { cave } = dive;
    const places = [...cave.goodPlaces()].map(cell => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) }));
    const isQuiet = ({ x, y }) => cave.thingsNear(x, y).length === 0 && !cave.isWater(x, y) && cave.isSolid(x, y + 1);
    dive.putDiver(places.find(spot => spot.y >= CAVE.surface + depth && isQuiet(spot)));
    return dive;
}

test('a slab leaves low jumps only', () => {
    assert.ok(stepUp(2, ['slab']) !== null, 'two tiles');
    assert.equal(stepUp(3, ['slab']), null, 'three are too high');
    assert.ok(stepUp(3, []) !== null, 'without it they are not');
});

test('iron sinks and cork floats; both together do neither', () => {
    const lake = sketch(LAKE);
    const isUp = diver => !diver.isInWater;
    const isDown = diver => diver.y > 11.9 * CELL;
    const push = { x: 0, y: -1, jump: true, pressed: false };
    const dive = { ...STILL, y: 1 };
    const [bottom, top] = [{ x: 4, y: 11 }, { x: 4, y: 4 }];
    assert.equal(timeOf(lake, bottom, ['iron'], push, isUp), null, 'iron stays down');
    assert.ok(timeOf(lake, bottom, ['iron'], { ...STILL, x: 1 }, diver => diver.x > 9 * CELL) !== null, 'and walks');
    assert.ok(timeOf(lake, bottom, [], push, isUp) !== null);
    assert.equal(timeOf(lake, top, ['cork'], dive, isDown), null, 'cork stays up');
    assert.ok(timeOf(lake, top, [], dive, isDown) !== null);
    assert.ok(timeOf(lake, bottom, ['iron', 'cork'], push, isUp) !== null, 'both: up');
    assert.ok(timeOf(lake, top, ['iron', 'cork'], dive, isDown) !== null, 'both: down');
});

test('the map of moves knows the loads', () => {
    const lake = sketch(LAKE);
    const rowsFrom = (y, pack) => new Set(lake.waysFrom(8, y, loadOf(pack)).map(way => way.y));
    assert.ok(!rowsFrom(8, ['iron']).has(7), 'iron: not up');
    assert.ok(!rowsFrom(8, ['cork']).has(9), 'cork: not down');
    const highest = pack => Math.min(...ledge(3).waysFrom(7, 10, loadOf(pack)).map(way => way.y));
    assert.equal(highest([]), 7);
    assert.ok(highest(['slab']) > 7);
});

test('glass breaks on a drop of more than two tiles, not on a jump and not in deep water', () => {
    const dive = diveAt(5, 8);
    dive.pack = [item('glass'), item('coal')];
    dive.shake({ drop: 2 });
    assert.equal(dive.pack.length, 2);
    dive.shake({ drop: 5, depth: 4 });
    assert.equal(dive.pack.length, 2, 'deep water');
    dive.shake({ drop: 3 });
    assert.deepEqual([...dive.pack.map(({ name }) => name)], ['coal']);
    const flat = new Diver(ledge(1), 3 * CELL, 11 * CELL);
    const drops = [];
    for(let step = 0; step < 90; step++) {
        flat.update(1 / 60, { x: 0, y: 0, jump: true, pressed: step === 5 });
        drops.push(...flat.events.splice(0).filter(({ type }) => type === 'land').map(({ drop }) => drop));
    }
    assert.ok(drops.length > 0 && drops.every(drop => drop < 0.1), `a jump is no drop: ${drops}`);
});

/** Air used in seconds of real keys, from a full tank. */
function airOf(dive, seconds, keys) {
    dive.air = dive.maxAir;
    for(let step = 0; step < seconds * 60; step++) {
        dive.update(1 / 60, typeof keys === 'function' ? keys(step) : keys);
        // away from fires and finds: only the way counts
        dive.events.length = 0;
    }
    return dive.maxAir - dive.air;
}

const HALL = [line('#', 30), ...Array(8).fill(`#${line(' ', 28)}#`), line('#', 30)];

test('moving takes the air, standing still takes little', () => {
    const rest = airOf(diveIn(HALL, 5, 8), 2, STILL);
    const walk = airOf(diveIn(HALL, 5, 8), 2, { ...STILL, x: 1 });
    const hop = airOf(diveIn(HALL, 5, 8), 2, step => ({ x: 0, y: 0, jump: true, pressed: step % 60 === 0 }));
    assert.ok(Math.abs(rest / 2 - AIR_USE.cave.rest) < 0.02, `at rest ${rest / 2} a second`);
    assert.ok(Math.abs(walk / 2 - AIR_USE.cave.move) < 0.05, `walking ${walk / 2}`);
    assert.ok(hop > rest * 4, `jumping ${hop / 2}`);
    assert.ok(AIR_USE.cave.rest <= AIR_USE.cave.move / 5);
});

test('climbing takes the air, holding on to the ladder takes little', () => {
    const shaft = ['#####', ...Array(20).fill('# H #'), '#####'];
    const climb = airOf(diveIn(shaft, 2, 20), 1.5, { ...STILL, y: -1 });
    const dive = diveIn(shaft, 2, 20);
    airOf(dive, 1, { ...STILL, y: -1 });
    assert.equal(dive.diver.state, 'climb');
    const hold = airOf(dive, 1.5, STILL);
    assert.ok(climb / 1.5 > 0.9 * AIR_USE.cave.move, `climbing ${climb / 1.5}`);
    assert.ok(Math.abs(hold / 1.5 - AIR_USE.cave.rest) < 0.03, `holding ${hold / 1.5}`);
});

test('pushing against a wall is no way: it counts as rest', () => {
    const dive = diveIn(HALL, 1, 8);
    airOf(dive, 0.5, { ...STILL, x: -1 });
    const push = airOf(dive, 1, { ...STILL, x: -1 });
    assert.ok(push < 0.15, `pushing ${push}`);
});

test('under water the air goes on at rest, and faster on the move', () => {
    const lake = [line('#', 30), ...Array(12).fill(`#${line('~', 28)}#`), line('#', 30)];
    const dive = diveIn(lake, 5, 12);
    dive.pack = [item('iron')];
    const rest = airOf(dive, 1, STILL);
    const walk = airOf(dive, 1, { ...STILL, x: 1 });
    assert.ok(Math.abs(rest - AIR_USE.water.rest) < 0.1, `at rest ${rest}`);
    assert.ok(Math.abs(walk - AIR_USE.water.move) < 0.2, `on the move ${walk}`);
    assert.ok(rest > AIR_USE.cave.rest * 4, 'no place to rest long');
});

test('ice melts outside the water only, a pearl takes the air faster', () => {
    const dive = diveAt(6, 8);
    dive.pack = [item('ice')];
    dive.diver.isMoving = false;
    dive.melt(10);
    const atRest = FINDS.ice.worth - dive.pack[0].worth;
    assert.ok(Math.abs(atRest - 10 * FINDS.ice.habit.melts * REST_MELT) < 0.01, 'little at rest');
    dive.diver.isMoving = true;
    dive.pack = [item('ice')];
    dive.melt(10);
    assert.equal(dive.pack[0].worth, FINDS.ice.worth - 10 * FINDS.ice.habit.melts);
    dive.melt(1000);
    assert.equal(dive.pack.length, 0, 'gone');
    const lake = diveOf(6);
    const { water, width } = lake.cave;
    const cell = water.findIndex((wet, at) => wet && water[at + width]);
    lake.putDiver({ x: cell % width, y: Math.floor(cell / width) + 1 });
    lake.pack = [item('ice')];
    lake.melt(10);
    assert.equal(lake.pack[0].worth, FINDS.ice.worth, 'kept in the water');
    const useOf = pack => {
        dive.pack = pack;
        dive.air = 100;
        dive.breathe(1);
        return 100 - dive.air;
    };
    assert.ok(Math.abs(useOf([item('pearl')]) / useOf([]) - FINDS.pearl.habit.air) < 0.001);
});

test('finds wait to be picked up, need their slots, and can be swapped and put down', () => {
    const dive = diveOf(9);
    const { things } = dive.cave;
    const slab = things.find(({ find }) => find === 'slab');
    dive.putDiver(slab);
    dive.touch();
    assert.ok(!dive.pack.some(({ name }) => name === 'slab'), 'not by itself');
    dive.pack = Array.from({ length: 8 }, () => item('coal'));
    assert.equal(dive.takeFind(), false, 'no room');
    assert.ok(dive.takeFind([0, 1]), 'two ores make room');
    assert.equal(dive.slotsUsed, 12);
    assert.equal(dive.diver.load.up, 2);
    assert.ok(dive.putDown(dive.pack.findIndex(({ name }) => name === 'slab')));
    assert.equal(dive.diver.load.up, 3, 'free again');
    assert.equal(dive.dropped.length, 3);
    const again = Dive.unpack(JSON.parse(JSON.stringify(dive.toSave())));
    assert.equal(again.dropped.length, 3, 'saved');
});

test('everything at one place can be picked: a thing put down does not hide the find beside it', () => {
    const dive = diveAt(3, 20);
    const { x, y } = dive.diver.tile;
    dive.cave.things.push({ kind: 'find', find: 'glass', x, y });
    dive.cave.near = null;
    dive.pack = [item('iron'), item('coal')];
    dive.putDown(0);
    dive.putDown(0);
    const names = dive.findsHere().map(find => find.item.name);
    assert.deepEqual([...names], ['iron', 'coal', 'glass']);
    assert.equal(dive.findHere().item.name, 'iron', 'the first one, when nobody picks');
    const glass = dive.findsHere()[2];
    assert.ok(dive.takeFind([], glass));
    assert.equal(dive.pack.map(({ name }) => name).join(), 'glass');
    const coal = dive.findsHere()[1];
    assert.ok(dive.takeFind([0], coal), 'swapped for the glass');
    const left = dive.findsHere().map(find => find.item.name);
    assert.deepEqual([...left], ['iron', 'glass']);
});

test('putting things down works on the ground, on a ladder and in a lake, and they can be reached there', () => {
    const dive = diveOf(31);
    const { cave } = dive;
    const good = cave.goodPlaces();
    let count = 0;
    for(const cell of [...good].filter((place, at) => at % 37 === 0)) {
        dive.putDiver({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
        dive.pack = [item('slab')];
        dive.dropped = [];
        assert.ok(dive.putDown(0));
        const [{ x, y }] = dive.dropped;
        assert.ok(good.has(y * cave.width + x), `from ${cell} it fell to ${x},${y}`);
        count++;
    }
    assert.ok(count > 50);
});

test('a fire gives its share of air once in a dive', () => {
    const dive = diveOf(13);
    const index = dive.cave.things.findIndex(({ kind }) => kind === 'camp');
    const share = dive.maxAir * FIRE.share;
    dive.air = 10;
    dive.warmAt(index);
    assert.ok(Math.abs(dive.air - 10 - share) < 0.01);
    dive.air = 10;
    dive.warmAt(index);
    assert.equal(dive.air, 10, 'burnt low for this dive');
    dive.given.clear();
    dive.air = dive.maxAir - 5;
    dive.warmAt(index);
    dive.air = 10;
    dive.warmAt(index);
    assert.ok(Math.abs(dive.air - 10 - share + 5) < 0.01, 'it keeps what was not needed');
});

/** Down, and up again. */
function spendDive(dive) {
    const { x, y } = dive.home;
    dive.putDiver({ x: x - 4, y: y + 10 });
    dive.pass(0.1);
    dive.putDiver({ x, y });
    dive.pass(0.1);
}

test('there is no last dive, and fires fill up again with each one', () => {
    const dive = diveOf(14);
    const fire = dive.cave.things.findIndex(({ kind }) => kind === 'camp');
    for(let number = 1; number <= 30; number++) {
        dive.air = 1;
        assert.ok(dive.warmAt(fire) > 10, `dive ${number}`);
        spendDive(dive);
        assert.equal(dive.dives, number);
        assert.equal(dive.result, null);
        assert.equal(dive.given.size, number === 0 ? 1 : 0);
    }
    const types = dive.events.map(({ type }) => type);
    assert.ok(types.includes('dive') && types.includes('up') && !types.includes('lost'));
});

test('the core needs its slots, takes the air, and wins on the shelf, however late', () => {
    const dive = diveOf(15);
    const core = dive.cave.things.find(({ kind }) => kind === 'core');
    dive.museum = [...dive.trophies];
    dive.putDiver(core);
    dive.touch();
    assert.equal(dive.hasCore, false, 'the first pack is too small');
    dive.gear.pack = GEAR.pack.values.indexOf(FINDS.core.slots);
    assert.ok(dive.gear.pack > 0, 'a pack of its size can be bought');
    dive.pack = [item('coal')];
    dive.touch();
    assert.equal(dive.hasCore, false, 'one ore too many');
    dive.putDown(0);
    dive.touch();
    assert.ok(dive.hasCore);
    assert.equal(dive.room, 0);
    assert.equal(dive.load.air, FINDS.core.habit.air);
    assert.equal(dive.result, null, 'not won yet');
    dive.dives = 99;
    dive.putDiver(dive.home);
    dive.pass(0.1);
    assert.equal(dive.result, 'won');
});

test('the lock of the core opens once every trophy is found, on the shelf or on the way up', () => {
    const dive = diveOf(17);
    const { things } = dive.cave;
    const index = things.findIndex(({ kind }) => kind === 'core');
    const [first, ...rest] = dive.trophies;
    // the largest pack has room for the core beside a trophy
    dive.gear.pack = 3;
    dive.museum = rest;
    dive.putDiver(things[index]);
    dive.touch();
    assert.equal(dive.hasCore, false, 'one is missing');
    dive.putDiver(things.find(({ kind, treasure }) => kind === 'treasure' && treasure === first));
    dive.touch();
    assert.ok(dive.hasFound(first) && dive.isCoreOpen, 'carried counts');
    assert.equal(dive.slotsUsed, FINDS[TREASURES[first].name].slots);
    dive.putDiver(things[index]);
    dive.touch();
    assert.ok(dive.hasCore);
    dive.hurt(9);
    dive.pass(0.1);
    assert.equal(dive.isCoreOpen, false, 'lost on the way up: locked again');
});

test('the core lies in the lowest place anybody can get to and leave, and the depth ends there', () => {
    for(let seed = 1; seed <= 4; seed++) {
        const { cave } = diveOf(seed * 7919);
        const core = cave.things.find(({ kind }) => kind === 'core');
        const rows = [...cave.goodPlaces()].map(cell => Math.floor(cell / cave.width));
        assert.equal(core.y, Math.max(...rows));
        assert.ok(cave.goodPlaces().has(core.y * cave.width + core.x));
        assert.equal(cave.meters, core.y + 1 - CAVE.surface);
        const isClose = one => one !== core && Math.max(Math.abs(one.x - core.x), Math.abs(one.y - core.y)) <= 1;
        assert.deepEqual(cave.things.filter(isClose), [], `seed ${seed}: nothing beside it`);
    }
});

test('after a faint the dive is over, you are at the camp, and the core lies in its place again', () => {
    const dive = diveOf(16);
    const index = dive.cave.things.findIndex(({ kind }) => kind === 'core');
    dive.museum = [...dive.trophies];
    dive.gear.pack = 2;
    dive.putDiver(dive.cave.things[index]);
    dive.pass(0.1);
    assert.ok(dive.hasCore);
    dive.hurt(9);
    dive.pass(0.1);
    assert.equal(dive.depth, 0);
    assert.equal(dive.hasCore, false);
    assert.ok(!dive.gone.has(index));
    assert.equal(dive.dives, 1);
    assert.equal(dive.isUnder, false);
});

test('the times the bots count with are those of the body', () => {
    const near = (measured, counted, what) => {
        assert.ok(measured !== null && Math.abs(measured - counted) < 0.21, `${what}: ${measured} s, counted ${counted}`);
    };
    const flat = ledge(1);
    const isFar = tiles => diver => diver.x > (3 + tiles) * CELL;
    const right = { ...STILL, x: 1 };
    const five = timeOf(flat, { x: 1, y: 10 }, [], right, isFar(4));
    const one = timeOf(flat, { x: 1, y: 10 }, [], right, isFar(-1));
    assert.ok(Math.abs((five - one) / 5 - TIME.walk) < 0.02, `a step: ${(five - one) / 5}`);
    const steps = [1, 2, 3].map(height => stepUp(height, []));
    near(steps.reduce((sum, seconds) => sum + seconds, 0) / 3, TIME.jump, 'a jump up');
    const tower = sketch([...Array(4).fill(line(' ', 8)), ...Array(12).fill('   H    '), line('#', 8)]);
    const climb = timeOf(tower, { x: 3, y: 15 }, [], { ...STILL, y: -1 }, diver => diver.y < 6 * CELL);
    assert.ok(Math.abs(climb / 10 - TIME.climb) < 0.02, `climbing: ${climb / 10}`);
    const swim = timeOf(sketch(LAKE), { x: 4, y: 11 }, [], { ...STILL, y: 1, x: 1 }, diver => diver.x > 11 * CELL);
    assert.ok(Math.abs(swim / 6.5 - TIME.swim) < 0.04, `swimming: ${swim / 6.5}`);
});

test('every fire mends one heart in a dive; the camp mends all', () => {
    const dive = diveOf(13);
    const fires = dive.cave.things.map((thing, index) => ({ ...thing, index })).filter(({ kind }) => kind === 'camp');
    dive.healAt(fires[0].index);
    assert.equal(dive.healed.size, 0, 'nothing to mend, nothing used up');
    dive.hearts = 1;
    dive.healAt(fires[0].index);
    dive.healAt(fires[0].index);
    assert.equal(dive.hearts, 2, 'the same fire mends only once');
    dive.healAt(fires[1].index);
    assert.equal(dive.hearts, 3, 'the next fire mends another one');
    dive.hearts = 1;
    dive.isUnder = false;
    dive.putDiver(fires[0]);
    dive.openDive();
    dive.healAt(fires[0].index);
    assert.equal(dive.hearts, 2, 'and again in the next dive');
    dive.putDiver(dive.home);
    dive.pass(0.1);
    assert.equal(dive.hearts, 3);
});

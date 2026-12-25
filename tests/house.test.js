/** node --test tests/house.test.js: selling and keeping, equipment for coins and ores, the lift, sealed rooms, saves */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CAVE, Dive, FINDS, Gear, GEAR, HELPS } = require('./load.js');
const { STILL, diveOf, play } = require('./sketch.js');

const items = (name, count) => Array.from({ length: count }, () => ({ name, worth: FINDS[name].worth }));
const saveOf = dive => JSON.parse(JSON.stringify(dive.toSave()));

/** Everything the next step of a piece asks for. */
function payFor(dive, name) {
    const { coins, needs } = dive.stepOf(name);
    dive.coins = coins;
    for(const [thing, count] of Object.entries(needs)) dive.house.keep(items(thing, count));
}

test('each kind is sold or kept, and the choice is remembered', () => {
    const dive = diveOf(1);
    dive.pack = [...items('ruby', 2), ...items('coal', 3), ...items('glass', 1)];
    assert.equal(dive.choiceOf('coal'), 'keep', 'the first tank asks for it');
    assert.equal(dive.choiceOf('glass'), 'sell', 'nothing asks for it');
    dive.setChoice('ruby', 'keep');
    const [ruby] = dive.kindsInPack();
    assert.deepEqual({ ...ruby }, { name: 'ruby', count: 2, worth: 2 * FINDS.ruby.worth, choice: 'keep', isWanted: false });
    assert.equal(dive.unload(), FINDS.glass.worth);
    assert.equal(dive.pack.length, 0);
    assert.deepEqual({ ...dive.house.counts }, { ruby: 2, coal: 3 });
    dive.pack = items('ruby', 1);
    dive.unload();
    assert.equal(dive.house.countOf('ruby'), 3, 'as the last time');
});

test('what is kept can be sold later for the same price, and geodes keep their pair', () => {
    const dive = diveOf(1);
    dive.house.keep([...items('geode', 3), ...items('gold', 2)]);
    assert.equal(dive.sellKept('gold', 1), FINDS.gold.worth);
    assert.equal(dive.sellKept('geode', 2), FINDS.geode.habit.pair);
    assert.equal(dive.sellKept('geode'), FINDS.geode.worth);
    assert.deepEqual({ ...dive.house.counts }, { gold: 1 });
    assert.equal(dive.sellKept('gem', 5), 0);
});

test('what lies in the house is safe when you faint', () => {
    const dive = diveOf(1);
    dive.house.keep(items('gold', 4));
    dive.pack = items('gem', 2);
    dive.putDiver({ x: dive.home.x - 4, y: dive.home.y + 12 });
    dive.pass(0.01);
    dive.hurt(9);
    dive.pass(0.01);
    assert.equal(dive.house.countOf('gold'), 4);
    assert.equal(dive.pack.length, 0);
});

test('equipment asks for coins and ores, from the house first and then from the pack', () => {
    const dive = diveOf(1);
    const { coins, needs } = GEAR.tank.steps[0];
    dive.coins = coins + 5;
    assert.equal(dive.buy('tank'), false, 'no ores');
    dive.house.keep(items('coal', needs.coal - 1));
    dive.pack = items('coal', 2);
    assert.deepEqual({ ...dive.needsOf('tank')[0] }, { name: 'coal', has: needs.coal + 1, count: needs.coal });
    assert.ok(dive.buy('tank'));
    assert.equal(dive.coins, 5);
    assert.equal(dive.house.countOf('coal'), 0);
    assert.equal(dive.pack.length, 1);
    assert.equal(dive.maxAir, GEAR.tank.values[1]);
    dive.house.keep(items('silver', 50));
    assert.equal(dive.buy('tank'), false, 'no coins');
});

test('every step can be bought, and then there is no next one', () => {
    const dive = diveOf(1);
    for(const [name, { steps, values }] of Object.entries(GEAR)) {
        assert.equal(values.length, steps.length + 1, name);
        for(const { needs } of steps) for(const thing of Object.keys(needs)) assert.ok(FINDS[thing], `${name}: ${thing}`);
        while(dive.stepOf(name)) {
            payFor(dive, name);
            assert.ok(dive.buy(name), name);
        }
        assert.equal(dive.priceOf(name), null);
        assert.equal(dive.buy(name), false);
    }
    const asksForFinds = Object.values(GEAR).flatMap(({ steps }) => steps).filter(({ needs }) => {
        return Object.keys(needs).some(thing => FINDS[thing].habit);
    });
    assert.ok(asksForFinds.length <= 3);
});

test('a purchase can be given back, ores and all', () => {
    const dive = diveOf(1);
    payFor(dive, 'boots');
    dive.pack = items('copper', 1);
    const receipt = dive.keepReceipt();
    const before = JSON.stringify(dive.keepReceipt());
    dive.buy('boots');
    dive.sell();
    dive.giveBack(receipt);
    assert.equal(JSON.stringify(dive.keepReceipt()), before);
    assert.equal(dive.diver.boots, 0);
    assert.ok(dive.buy('boots'), 'and bought again');
});

test('the lift rides down to the deepest lit fire of a layer, never up, and a dive begins', () => {
    const dive = diveOf(2);
    const { things } = dive.cave;
    const firesIn = layer => [...things.keys()].filter(index => {
        return things[index].kind === 'camp' && Cave.layerIndexAt(things[index].y) === layer;
    });
    for(const layer of [2, 5, 8]) for(const index of firesIn(layer)) dive.lit.add(index);
    assert.equal(dive.rideDown(2), false, 'not without a lift');
    dive.gear.lift = 1;
    assert.deepEqual(dive.landings, [8, 5, 2]);
    assert.equal(dive.rideDown(6), false, 'no fire was lit there');
    assert.equal(dive.litFireIn(5).y, Math.max(...firesIn(5).map(index => things[index].y)));
    for(const layer of [5, 2]) {
        dive.putDiver(dive.home);
        dive.pass(0.01);
        assert.ok(dive.rideDown(layer));
        assert.equal(Cave.layerIndexAt(dive.diver.tile.y), layer);
        assert.equal(dive.rideDown(layer), false, 'only from the camp');
        dive.pass(0.01);
        assert.ok(dive.isUnder);
        assert.ok(dive.cave.goodPlaces().has(dive.diver.tile.y * dive.cave.width + dive.diver.tile.x));
    }
    assert.equal(dive.dives, 2);
});

test('a save with a lift of three levels has the lift that goes everywhere', () => {
    const saved = saveOf(diveOf(2));
    saved.gear.lift = 3;
    assert.equal(Dive.unpack(saved).gear.lift, 1);
});

test('a lever opens its room for good, also after saving', () => {
    const dive = diveOf(3);
    const { cave } = dive;
    const lever = cave.things.find(({ kind }) => kind === 'lever');
    const { door } = cave.sealed[lever.room];
    assert.ok(cave.isSolid(door.x, door.y));
    dive.putDiver(lever);
    dive.pass(0.01);
    assert.ok(!cave.isSolid(door.x, door.y));
    assert.ok(dive.events.some(({ type }) => type === 'door'));
    const again = Dive.unpack(saveOf(dive));
    assert.ok(!again.cave.isSolid(door.x, door.y));
});

test('a bell of air gives its part once in a dive', () => {
    const dive = diveOf(3);
    const bell = dive.cave.things.find(({ kind }) => kind === 'bell');
    dive.putDiver(bell);
    dive.hearts = 1;
    dive.air = 10;
    dive.touch();
    assert.ok(Math.abs(dive.air - 10 - dive.maxAir * HELPS.bells.share) < 0.01);
    assert.equal(dive.hearts, 1, 'air, but no rest');
    dive.air = 10;
    dive.touch();
    assert.equal(dive.air, 10);
});

test('a faint keeps gear, coins, ropes and the house; only the pack stays below', () => {
    const dive = diveOf(3);
    Object.assign(dive, { coins: 340, ropes: 5, pack: items('gold', 2) });
    Object.assign(dive.gear, { tank: 2, boots: 1, lift: 1 });
    dive.house.keep(items('ruby', 2));
    dive.putDiver({ x: dive.home.x - 4, y: dive.home.y + 12 });
    dive.pass(0.01);
    const before = { gear: { ...dive.gear }, coins: dive.coins, ropes: dive.ropes, kept: dive.house.counts };
    dive.hurt(9);
    dive.pass(0.01);
    assert.equal(dive.isUnder, false, 'the dive is over');
    assert.deepEqual({ gear: dive.gear, coins: dive.coins, ropes: dive.ropes, kept: dive.house.counts }, before);
    assert.deepEqual([dive.pack.length, dive.bag.pack.length], [0, 2]);
});

test('the gear of a save of older rules goes into a new cave', () => {
    const old = diveOf(3);
    Object.assign(old, { coins: 900, pack: items('gold', 2) });
    old.house.keep(items('ruby', 2));
    Object.assign(old.gear, { tank: 2, boots: 1 });
    const dive = diveOf(4);
    dive.wear(old.gear);
    assert.deepEqual(dive.gear, { ...Gear.none(), tank: 2, boots: 1 });
    assert.equal(dive.air, GEAR.tank.values[2]);
    assert.equal(dive.diver.boots, 1);
    assert.deepEqual([dive.coins, dive.pack.length, dive.house.kept.length], [0, 0, 0]);
    dive.gear.tank++;
    assert.equal(old.gear.tank, 2, 'the levels are copied');
    assert.deepEqual(Gear.from(undefined), Gear.none());
    assert.deepEqual(Gear.from({ tank: 9, lamp: 'x', boots: -1, sword: 2 }), { ...Gear.none(), tank: 3 });
});

test('house, gear, dangers and dives are saved', () => {
    const dive = diveOf(3);
    dive.house.keep(items('ruby', 2));
    dive.setChoice('gold', 'keep');
    Object.assign(dive.gear, { helmet: 2, fins: 1, lift: 1 });
    Object.assign(dive, { dives: 12, isUnder: true });
    const floor = dive.cave.dangers.find(({ kind }) => kind === 'floor');
    dive.putDiver(floor.at);
    play(dive, 1.2, STILL);
    assert.ok(dive.hazards.broken.size > 0);
    const saved = saveOf(dive);
    const again = Dive.unpack(saved);
    const same = saveOf(again);
    delete saved.camp;
    delete same.camp;
    assert.deepEqual(same, saved);
    assert.deepEqual([...again.cave.cells], [...dive.cave.cells]);
    assert.ok(again.depth > CAVE.surface);
});

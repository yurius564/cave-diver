/** node --test tests/content.test.js: moss, geode, ember, lodestone, the mole, and saves of another kind of cave */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CONTENT, Dive, FINDS, FIRE, LAYERS, MOLE, slotsOf, worthOf, loadOf } = require('./load.js');
const { diveOf } = require('./sketch.js');

const item = name => ({ name, worth: FINDS[name].worth });
const items = (...names) => names.map(item);
const namesOf = dive => dive.pack.map(({ name }) => name);
const typesOf = dive => dive.events.splice(0).map(({ type }) => type);

/** A dive that stands somewhere quiet under the grass. */
function diveUnder(seed) {
    const dive = diveOf(seed);
    dive.look = () => {};
    const { cave } = dive;
    const isQuiet = cell => {
        const x = cell % cave.width;
        const y = Math.floor(cell / cave.width);
        return y > 30 && cave.isSolid(x, y + 1) && !cave.isWater(x, y) && cave.thingsNear(x, y).length === 0;
    };
    const cell = [...cave.goodPlaces()].find(isQuiet);
    dive.putDiver({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
    dive.pass(0.01);
    dive.events.length = 0;
    return dive;
}

test('moss gives its air once, by itself, when there is none left', () => {
    const dive = diveUnder(3);
    dive.pack = items('moss', 'glass', 'moss');
    dive.air = 0.001;
    dive.diver.isMoving = true;
    dive.breathe(0.1);
    assert.equal(dive.air, FINDS.moss.habit.breath);
    assert.deepEqual([...namesOf(dive)], ['glass', 'moss'], 'one of them is gone');
    assert.deepEqual(typesOf(dive), ['breath']);
    dive.breathe(1);
    assert.equal(dive.pack.length, 2, 'the other one waits');
    dive.pack = items('glass');
    dive.air = 0.001;
    dive.breathe(0.1);
    assert.equal(dive.air, 0, 'without moss there is none');
});

test('two geodes are a pair, a third one waits for the next', () => {
    const { worth, habit } = FINDS.geode;
    assert.equal(worthOf(items('geode')), worth);
    assert.equal(worthOf(items('geode', 'glass', 'geode')), habit.pair + FINDS.glass.worth);
    assert.equal(worthOf(items('geode', 'geode', 'geode')), habit.pair + worth);
    assert.equal(worthOf(items('geode', 'geode', 'geode', 'geode')), 2 * habit.pair);
    const dive = diveOf(4);
    dive.pack = items('geode', 'geode');
    assert.equal(dive.sell(), habit.pair, 'the camp pays the same');
});

test('with an ember a fire gives twice the air, still once in a dive', () => {
    const dive = diveOf(5);
    const index = dive.cave.things.findIndex(({ kind }) => kind === 'camp');
    const share = dive.maxAir * FIRE.share;
    dive.air = 1;
    dive.warmAt(index);
    assert.ok(Math.abs(dive.air - 1 - share) < 0.01);
    dive.pack = items('ember');
    dive.air = 1;
    dive.warmAt(index);
    assert.ok(Math.abs(dive.air - 1 - share) < 0.01, 'the second half');
    dive.air = 1;
    dive.warmAt(index);
    assert.equal(dive.air, 1, 'and no more');
});

test('beside a lodestone iron takes one slot; without it the iron that no longer fits goes too', () => {
    const { slots } = FINDS.iron;
    assert.equal(slotsOf(['iron', 'iron']), 2 * slots);
    assert.equal(slotsOf(['iron', 'lode', 'iron']), 1 + 2 * FINDS.lode.habit.irons);
    assert.ok(loadOf(['iron', 'lode']).sinks, 'it still sinks');
    const dive = diveUnder(6);
    dive.pack = items('lode', 'iron', 'iron', 'iron', 'iron', 'iron', 'glass', 'glass');
    assert.equal(dive.slotsUsed, 8);
    dive.putDown(0);
    assert.ok(dive.room >= 0, `${dive.slotsUsed} slots`);
    assert.deepEqual([...namesOf(dive)], ['iron', 'iron', 'iron', 'glass', 'glass']);
    assert.equal(dive.dropped.length, 3, 'nothing is lost');
});

test('a find fits when it frees the room it needs, and a lodestone can be swapped for one', () => {
    const dive = diveUnder(7);
    dive.pack = items('iron', 'iron', 'iron', 'iron');
    assert.equal(dive.room, 0);
    assert.ok(dive.canHold('lode'), 'the lodestone shrinks the iron');
    dive.dropped = [{ ...dive.diver.tile, item: item('lode') }];
    assert.ok(dive.takeFind());
    assert.equal(dive.slotsUsed, 5);
    assert.equal(dive.canHold('glass', [4]), false, 'iron alone fills the pack');
    assert.ok(dive.canHold('glass', [4, 0]));
});

test('a mole swaps one find for another, once in a dive', () => {
    const dive = diveOf(8);
    const moles = dive.cave.things.filter(({ kind }) => kind === 'mole');
    assert.equal(moles.length, LAYERS.length - MOLE.from, 'one in every layer from the lakes on');
    dive.putDiver(moles[0]);
    assert.equal(dive.trade(), false, 'nothing to swap');
    dive.pack = items(MOLE.wants, 'glass', MOLE.wants);
    assert.ok(dive.trade());
    assert.deepEqual([...namesOf(dive)], [MOLE.gives, 'glass', MOLE.wants]);
    assert.equal(dive.diver.load.air, FINDS[MOLE.gives].habit.air, 'its habit counts at once');
    assert.equal(dive.trade(), false, 'done for this dive');
    const again = Dive.unpack(JSON.parse(JSON.stringify(dive.toSave())));
    assert.equal(again.traded.size, 1, 'saved');
    dive.isUnder = false;
    dive.openDive();
    dive.putDiver(dive.cave.things.find(({ kind }) => kind === 'mole'));
    assert.ok(dive.trade(), 'the next dive');
});

test('a cave where a trophy cannot be fetched is dug again: no room for it, or its way in closed', () => {
    const faults = {
        noRoom: { vaultSpot: tries => tries > 1 },
        wayClosed: { placeThings: tries => tries > 1 }
    };
    for(const [name, fault] of Object.entries(faults)) {
        class Unlucky extends Cave {
            build(number) {
                this.tries = (this.tries ?? 0) + 1;
                return super.build(number);
            }

            vaultSpot(...given) {
                const isFine = fault.vaultSpot?.(this.tries) ?? true;
                return isFine ? super.vaultSpot(...given) : null;
            }

            *placeThings() {
                yield* super.placeThings();
                if(fault.placeThings?.(this.tries) ?? true) return;
                const { x, y } = this.vaults[1];
                for(const side of [-5, 5]) for(let up = 0; up < 3; up++) this.cells[(y - up) * this.width + x + side] = 1;
            }
        }
        const cave = new Unlucky(63);
        assert.equal(cave.tries, 2, name);
        assert.equal(cave.countOf('treasure'), 3, name);
        assert.ok(cave.canBeWon(), name);
    }
});

test('every dive the moles are somewhere else in their layer, dry and with nothing beside them; a save keeps it', () => {
    const molesOf = ({ cave }) => cave.things.filter(({ kind }) => kind === 'mole');
    const placeOf = ({ x, y }) => `${x},${y}`;
    for(let seed = 1; seed <= 4; seed++) {
        const dive = diveOf(seed * 7919);
        const { cave } = dive;
        const good = cave.goodPlaces();
        const layers = molesOf(dive).map(({ y }) => Cave.layerIndexAt(y));
        for(let number = 1; number <= 5; number++) {
            const before = molesOf(dive).map(placeOf);
            dive.putDiver({ x: cave.mouth.x, y: cave.mouth.y + 9 });
            dive.isUnder = false;
            dive.openDive();
            const moles = molesOf(dive);
            assert.deepEqual(moles.map(({ y }) => Cave.layerIndexAt(y)), layers, 'one in every layer');
            moles.forEach((mole, at) => {
                assert.notEqual(placeOf(mole), before[at], `seed ${seed}, dive ${number}, layer ${layers[at] + 1}`);
                assert.ok(good.has(mole.y * cave.width + mole.x) && !cave.isWater(mole.x, mole.y));
                const isClose = one => one.kind !== 'mole' && Math.hypot(one.x - mole.x, one.y - mole.y) < 2;
                assert.ok(!cave.things.some(isClose), 'alone');
            });
        }
        const again = Dive.unpack(JSON.parse(JSON.stringify(dive.toSave())));
        assert.deepEqual(molesOf(again).map(placeOf), molesOf(dive).map(placeOf));
    }
});

test('a save of an older kind of cave starts a new one, without an error', () => {
    const old = { seed: 85, gear: { tank: 2, pack: 1, boots: 0, lamp: 0 }, coins: 300, day: 5, runs: [9, 9], at: { x: 9, y: 200 } };
    for(const content of [undefined, 1, 2]) {
        const dive = Dive.unpack({ ...old, content });
        assert.equal(dive.cave.seed, 85);
        assert.equal(dive.coins, 0);
        assert.equal(dive.dives, 0);
        assert.equal(dive.depth, 0);
        assert.equal(dive.toSave().content, CONTENT);
    }
});

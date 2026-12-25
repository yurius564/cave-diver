/** node --test tests/dangers.test.js: every danger is seen first, costs one heart, and can be passed by a real body */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, CELL, DANGERS, Hazards, FINDS, GEAR, HEARTS, PIT, LAYERS, AIR_USE } = require('./load.js');
const { STILL, line, diveIn, play } = require('./sketch.js');

const item = name => ({ name, worth: FINDS[name].worth });
const RIGHT = { ...STILL, x: 1 };
const HALL = [line('#', 30), ...Array(6).fill(`#${line(' ', 28)}#`), line('#', 30), line('#', 30), line('#', 30), line('#', 30)];
const FLOOR = 6;                 // the row of the feet in the hall
const lost = dive => HEARTS - dive.hearts;
const columnOf = dive => dive.diver.x / CELL - dive.left;
const typesOf = events => events.map(({ type }) => type);

const thorns = { kind: 'thorns', x: 10, y: FLOOR, width: 2 };
const embers = { ...thorns, kind: 'embers' };
const stone = { kind: 'stone', x: 12, y: 1, height: 6 };
const vent = { kind: 'vent', x: 10, y: 4, height: 3 };

/** Runs right and jumps once at a column of the drawing. */
function leapAt(column) {
    let isJumped = false;
    return (now, dive) => {
        const pressed = !isJumped && columnOf(dive) >= column;
        isJumped ||= pressed;
        return { x: 1, y: 0, jump: isJumped, pressed };
    };
}

test('what moves gives a sign for at least 0.6 s before it hurts', () => {
    for(const [kind, { warn }] of Object.entries(DANGERS)) {
        if(warn !== undefined) assert.ok(warn >= 0.6, kind);
    }
});

test('thorns cost one heart, then nothing hurts for a second; a leap goes over them', () => {
    const dive = diveIn(HALL, 9, FLOOR, { dangers: [thorns] });
    play(dive, 0.9, (now, { diver }) => (diver.x / CELL - dive.left < 11 ? RIGHT : STILL));
    assert.equal(lost(dive), 1);
    assert.deepEqual({ ...dive.hurts }, { thorns: 1 });
    play(dive, 0.7, STILL);
    assert.equal(lost(dive), 2, 'and again for who stays in them');
    const leaper = diveIn(HALL, 5, FLOOR, { dangers: [thorns] });
    play(leaper, 1.6, leapAt(8.8));
    assert.ok(columnOf(leaper) > 12.5, `at ${columnOf(leaper)}`);
    assert.equal(lost(leaper), 0);
});

test('embers throw you back to where you stood, and melt ice', () => {
    const dive = diveIn(HALL, 6, FLOOR, { dangers: [embers] });
    dive.pack = [item('ice'), item('coal')];
    let farthest = 0;
    play(dive, 0.7, () => {
        farthest = Math.max(farthest, columnOf(dive));
        return dive.hearts < HEARTS ? STILL : RIGHT;
    });
    assert.equal(lost(dive), 1);
    assert.ok(farthest > 9.4 && columnOf(dive) < 9.4, `from ${farthest} to ${columnOf(dive)}`);
    assert.deepEqual([...dive.pack.map(({ name }) => name)], ['coal']);
    const leaper = diveIn(HALL, 5, FLOOR, { dangers: [embers] });
    play(leaper, 1.6, leapAt(8.8));
    assert.equal(lost(leaper), 0);
});

test('a stone trembles, falls once in a dive, breaks glass, and can be waited for', () => {
    const under = diveIn(HALL, 12, FLOOR, { dangers: [stone] });
    under.pack = [item('glass')];
    const events = play(under, 0.65, STILL);
    assert.ok(typesOf(events).includes('tremble'));
    assert.equal(lost(under), 0, 'not before the sign is over');
    assert.ok(typesOf(play(under, 1, STILL)).includes('broken'));
    assert.equal(lost(under), 1);
    play(under, 3, STILL);
    assert.equal(lost(under), 1, 'only once');
    under.hazards.reset();
    play(under, 2, STILL);
    assert.equal(lost(under), 2, 'it hangs again in the next dive');
    const waiter = diveIn(HALL, 7, FLOOR, { dangers: [stone] });
    play(waiter, 3, now => (now < 1.6 ? STILL : RIGHT));
    assert.equal(lost(waiter), 0);
    assert.ok(columnOf(waiter) > 13);
});

test('a step aside after the sign is enough, also for slow fingers', () => {
    for(const kind of ['stone', 'icicle']) {
        const dive = diveIn(HALL, 12, FLOOR, { dangers: [{ ...stone, kind }] });
        play(dive, 2.5, now => (now > 0.4 && now < 0.8 ? RIGHT : STILL));
        assert.equal(lost(dive), 0, kind);
    }
});

test('the helmet takes the first stones of a dive', () => {
    const second = { ...stone, x: 13 };
    const dive = diveIn(HALL, 12, FLOOR, { dangers: [stone, second, { ...stone, x: 20 }] });
    dive.gear.helmet = 1;
    const events = play(dive, 2, STILL);
    assert.ok(typesOf(events).includes('helmet'));
    assert.equal(lost(dive), 0);
    play(dive, 3, (now, { diver }) => (diver.x / CELL - dive.left < 20.5 ? RIGHT : STILL));
    assert.equal(lost(dive), 1, 'the next one hurts');
    dive.hazards.reset();
    assert.equal(dive.hazards.helmet, 0);
});

test('a vent puffs in turns: a sign, then steam, and time enough to walk through', () => {
    const { calm, warn, blow } = DANGERS.vent;
    const at = { ...vent, offset: 0 };
    assert.equal(Hazards.phaseOf(at, calm / 2), 'calm');
    assert.equal(Hazards.phaseOf(at, calm + warn / 2), 'warn');
    assert.equal(Hazards.phaseOf(at, calm + warn + blow / 2), 'blow');
    const waiter = diveIn(HALL, 10, FLOOR, { dangers: [at] });
    play(waiter, calm + warn - 0.1, STILL);
    assert.equal(lost(waiter), 0);
    play(waiter, 0.5, STILL);
    assert.equal(lost(waiter), 1);
    const walker = diveIn(HALL, 7, FLOOR, { dangers: [at] });
    play(walker, calm + warn - 0.1, RIGHT);
    assert.ok(columnOf(walker) > 12);
    assert.equal(lost(walker), 0);
});

test('a floor cracks and breaks a moment later; running on is safe, standing is not, and the hollow lets you out', () => {
    const thin = { kind: 'floor', x: 8, y: FLOOR, width: 5, hollow: true };
    const runner = diveIn(HALL, 4, FLOOR, { dangers: [thin] });
    const events = play(runner, 1.8, RIGHT);
    assert.ok(typesOf(events).includes('crack') && typesOf(events).includes('collapse'));
    assert.equal(lost(runner), 0);
    assert.ok(columnOf(runner) > 13.5);
    const stander = diveIn(HALL, 10, FLOOR, { dangers: [thin] });
    play(stander, 0.55, STILL);
    assert.equal(lost(stander), 0);
    play(stander, 0.8, STILL);
    assert.equal(lost(stander), 1);
    assert.equal(stander.diver.tile.y, stander.top + FLOOR + PIT.deep, 'down in the hollow');
    play(stander, 1.6, now => ({ x: 1, y: 0, jump: true, pressed: now % 0.5 < 0.02 }));
    const { x, y } = stander.diver.tile;
    assert.ok(y <= stander.top + FLOOR && x > stander.left + 11, `out at ${x - stander.left}, ${y - stander.top}`);
});

test('the next dive mends the floors, and what lay in the hollow lies on top', () => {
    const thin = { kind: 'floor', x: 8, y: FLOOR, width: 5, hollow: true };
    const dive = diveIn(HALL, 10, FLOOR, { dangers: [thin] });
    play(dive, 1.5, STILL);
    dive.pack = [item('coal')];
    dive.putDown(0);
    assert.equal(dive.dropped[0].y, dive.top + FLOOR + PIT.deep);
    dive.hazards.reset();
    assert.equal(dive.dropped[0].y, dive.top + FLOOR);
    assert.ok(dive.cave.isSolid(dive.left + 10, dive.top + FLOOR + 1));
});

// a gap two tiles wide, nine deep
const GAP_ROWS = [
    ...Array(6).fill(`#${line(' ', 28)}#`),
    ...Array(9).fill(`${line('#', 12)}  ${line('#', 16)}`),
    line('#', 30)
];
const gust = { kind: 'gust', x: 9, y: 2, width: 6, height: 13, side: -1 };

test('a gust blows whoever leaps, not who stands; in the calm the leap is safe; iron stays where it is', () => {
    const { calm, warn, blow } = DANGERS.gust;
    const begin = calm + warn + 0.05;
    const stander = diveIn(GAP_ROWS, 11, 5, { dangers: [gust] });
    play(stander, 6, STILL);
    assert.equal(Math.round(columnOf(stander) * 10), 115, 'feet on the ground hold');
    const leap = (pack, offset) => {
        const dive = diveIn(GAP_ROWS, 9, 5, { dangers: [{ ...gust, offset }] });
        dive.pack = pack;
        dive.diver.load = dive.load;
        play(dive, 2.4, leapAt(11.6));
        return dive;
    };
    const cycle = calm + warn + blow;
    const blown = leap([], begin / cycle);
    assert.equal(lost(blown), 1, 'down, for one heart');
    assert.deepEqual({ ...blown.hurts }, { gust: 1 });
    const calmLeap = leap([], 0);
    assert.equal(lost(calmLeap), 0);
    assert.ok(columnOf(calmLeap) > 14);
    const heavy = leap([item('iron')], begin / cycle);
    assert.equal(lost(heavy), 0);
    assert.ok(calm > 0.72 * 2, 'the calm is longer than two leaps');
});

const LAKE = [...Array(3).fill(line(' ', 24)), ...Array(9).fill(line('~', 24)), line('#', 24), line('#', 24)];
const whirl = { kind: 'whirl', x: 10, y: 4, width: 3, height: 8 };

test('a whirl pulls down and hurts at its eye; cork floats out, fins help, and the side is a way out', () => {
    const sink = (pack, fins = 0) => {
        const dive = diveIn(LAKE, 11, 6, { dangers: [whirl] });
        dive.pack = pack;
        dive.gear.fins = fins;
        dive.diver.load = dive.load;
        play(dive, 3, STILL);
        return dive;
    };
    const still = sink([]);
    assert.ok(still.diver.tile.y - still.top >= 10, 'down');
    assert.equal(lost(still) >= 1, true);
    assert.equal(lost(sink([item('cork')])), 0);
    assert.equal(lost(sink([], 2)), 0, 'the best fins let you float');
    const swimmer = diveIn(LAKE, 11, 6, { dangers: [whirl] });
    play(swimmer, 3, now => (now < 1 ? RIGHT : { ...STILL, y: -1 }));
    assert.equal(lost(swimmer), 0);
    assert.ok(swimmer.diver.tile.y - swimmer.top <= 3, 'up beside it');
});

test('wind lifts whoever has neither iron nor a slab, and nobody falls hard from it', () => {
    const rows = [...Array(4).fill(line(' ', 12)), ...Array(14).fill('#####||#####'), line('#', 12)];
    const ride = pack => {
        const dive = diveIn(rows, 5, 17, {});
        dive.pack = pack;
        dive.diver.load = dive.load;
        play(dive, 3, now => ({ x: 0, y: 0, jump: true, pressed: now < 0.02 }));
        return dive;
    };
    const light = ride([]);
    assert.ok(light.diver.tile.y - light.top < 6, `up to ${light.diver.tile.y - light.top}`);
    for(const name of ['iron', 'slab']) {
        const heavy = ride([item(name)]);
        assert.ok(heavy.diver.tile.y - heavy.top > 12, name);
    }
});

test('frost is slippery, boots help, and ice does not melt there', () => {
    const slide = (layer, boots) => {
        const dive = diveIn(HALL, 4, FLOOR, { layer });
        dive.gear.boots = boots;
        play(dive, 0.8, RIGHT);
        const from = dive.diver.x;
        play(dive, 1, STILL);
        return (dive.diver.x - from) / CELL;
    };
    const frost = LAYERS.findIndex(({ grip }) => grip < 1);
    assert.ok(slide(frost, 0) > slide(0, 0) * 2.5, `${slide(frost, 0)} tiles`);
    assert.ok(slide(frost, 3) < slide(frost, 0) * 0.6);
    const dive = diveIn(HALL, 4, FLOOR, { layer: frost });
    dive.pack = [item('ice')];
    play(dive, 2, RIGHT);
    assert.equal(dive.pack[0].worth, FINDS.ice.worth);
});

test('a suit keeps a part of gas, frost and heat away, and nothing elsewhere', () => {
    const useOf = (layer, suit) => {
        const dive = diveIn(HALL, 4, FLOOR, { layer });
        dive.gear.suit = suit;
        dive.air = 100;
        dive.diver.isMoving = true;
        dive.breathe(1);
        return (100 - dive.air) / AIR_USE.cave.move;
    };
    LAYERS.forEach(({ air, isHarsh, name }, layer) => {
        assert.ok(Math.abs(useOf(layer, 0) - air) < 0.001, name);
        const kept = isHarsh ? 1 + (air - 1) * (1 - GEAR.suit.values[2]) : air;
        assert.ok(Math.abs(useOf(layer, 2) - kept) < 0.001, `${name} with a suit`);
    });
    assert.ok(Cave.layerIndexAt(Cave.layerTop(4)) === 4);
});

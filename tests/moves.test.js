/** Jumps in rhythm and the roll, with the real body in drawn caves. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { CELL, FALL, GEAR, loadOf } = require('./load.js');
const { line, sketch, standing } = require('./sketch.js');

const STEP = 1 / 60;
const FLOOR = 24;                // the row of the floor in the drawings
const WIDE = 70;

/** A hall with a floor, and a ledge on the left that is so many tiles high. */
function hall(ledge = 0) {
    const rows = [line('#', WIDE)];
    for(let row = 1; row < FLOOR; row++) {
        const isLedge = row >= FLOOR - ledge;
        rows.push(`#${line(isLedge ? '#' : '.', 6)}${line('.', WIDE - 8)}#`);
    }
    return sketch([...rows, line('#', WIDE), line('#', WIDE)]);
}

const bodyOn = (ledge, x = 3) => standing(hall(ledge), x, FLOOR - ledge - 1);

/** Plays until `until` says so; keys: a function of the body and the events so far. */
function run(body, keys, until, most = 600) {
    const events = [];
    for(let step = 0; step < most; step++) {
        body.update(STEP, { x: 0, y: 0, jump: false, pressed: false, ...keys(body, step) });
        for(const event of body.events.splice(0)) events.push({ ...event, step, y: body.y });
        if(until(body, events, step)) break;
    }
    return events;
}

const landings = events => events.filter(({ type }) => type === 'land');
const jumps = events => events.filter(({ type }) => type === 'jump');
/** Seconds until the feet are on the floor, at the speed they have. */
const timeToFloor = body => (FLOOR * CELL - body.y) / Math.max(1, body.vy);

/** Walks off the ledge and presses jump so long before the floor. */
function fall(body, before) {
    let isPressed = false;
    return run(body, () => {
        const isNow = !isPressed && body.vy > 0 && body.state === 'air' && timeToFloor(body) <= before;
        isPressed ||= isNow;
        return { x: 1, pressed: isNow, jump: isNow };
    }, (one, events) => landings(events).length > 0);
}

/** Jumps again each time so long after or before a landing; the heights in tiles. */
function rhythm(body, count, { x = 1, wait = 0 } = {}) {
    const heights = [];
    let top = body.y;
    let ground = body.y;
    let rest = wait;
    for(let step = 0; step < 900 && heights.length < count; step++) {
        const isStanding = body.state === 'stand' && step > 20;
        rest = isStanding ? rest - STEP : wait;
        const pressed = isStanding && rest <= 0;
        if(pressed) ground = top = body.y;
        body.update(STEP, { x, y: 0, jump: true, pressed });
        top = Math.min(top, body.y);
        const hasLanded = body.events.splice(0).some(({ type }) => type === 'land');
        if(hasLanded) heights.push((ground - top) / CELL);
    }
    return heights;
}

test('jumps in rhythm get higher, the third one most, then it starts over', () => {
    const [first, second, third, fourth] = rhythm(bodyOn(0), 4);
    assert.ok(second > first * 1.1, `${first} ${second}`);
    assert.ok(third > second * 1.3, `${second} ${third}`);
    assert.ok(Math.abs(fourth - first) < 0.3, `${first} ${fourth}`);
});

test('a press just before the landing keeps the rhythm too', () => {
    const body = bodyOn(0);
    const events = run(body, (one, step) => {
        const isFirst = step === 20;
        const isBefore = body.state === 'air' && body.vy > 0 && timeToFloor(body) < 0.08 && timeToFloor(body) > 0.08 - STEP;
        return { x: 1, jump: true, pressed: isFirst || isBefore };
    }, (one, all) => jumps(all).length === 3);
    assert.ok(body.chain.isLast);
    assert.ok(landings(events).every(({ isRoll }) => !isRoll), 'a jump on level ground is no roll');
});

test('the rhythm breaks with a pause, and the third jump needs a run', () => {
    const late = rhythm(bodyOn(0), 3, { wait: 0.3 });
    assert.ok(Math.max(...late) - Math.min(...late) < 0.3, `${late}`);
    const still = rhythm(bodyOn(0, 20), 3, { x: 0 });
    assert.ok(Math.abs(still[2] - still[0]) < 0.3, `${still}`);
});

test('no jump in rhythm ever hurts on level ground, with any boots', () => {
    for(const boots of GEAR.boots.values) {
        const body = bodyOn(0);
        body.boots = boots;
        const heights = rhythm(body, 3);
        assert.ok(heights[2] < FALL.safe + boots, `boots ${boots}: ${heights}`);
        assert.equal(body.harmOf(heights[2]), 0);
    }
});

test('the roll takes the harm of a fall', () => {
    const [hard] = landings(fall(bodyOn(12), -1));
    assert.equal(hard.harm, 2);
    const body = bodyOn(12);
    const [soft] = landings(fall(body, 0.1));
    assert.ok(soft.isRoll);
    assert.equal(soft.harm, 0);
    assert.ok(body.roll.isOn && body.vx >= 0);
    assert.equal(body.state, 'stand', 'and the press is no jump');
    const start = body.x;
    const after = run(body, () => ({}), () => !body.roll.isOn);
    assert.ok(body.x > start + 12, `rolled ${body.x - start}`);
    assert.equal(jumps(after).length, 0);
});

test('a press too early is no roll', () => {
    const [landing] = landings(fall(bodyOn(12), 0.25));
    assert.ok(!landing.isRoll);
    assert.equal(landing.harm, 2);
});

test('only falls of three blocks or more are rolled out', () => {
    const rolls = [2, 3, 4].map(ledge => landings(fall(bodyOn(ledge), 0.06))[0].isRoll);
    assert.deepEqual(rolls, [false, true, true]);
});

test('there is no jump in the air', () => {
    const body = bodyOn(0);
    const events = run(body, (one, step) => ({ jump: true, pressed: step === 20 || step === 40 }), (one, all) => landings(all).length > 0);
    assert.equal(jumps(events).length, 1);
});

test('with a slab only the third jump gets over three blocks', () => {
    const body = bodyOn(0);
    body.load = loadOf(['slab']);
    const heights = rhythm(body, 4);
    const goals = [2.5, 2.8, 3.1, 2.5];
    for(const [index, goal] of goals.entries()) {
        assert.ok(Math.abs(heights[index] - goal) < 0.03, `${heights}`);
    }
});

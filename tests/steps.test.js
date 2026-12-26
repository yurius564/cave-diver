/** node --test tests/steps.test.js: every step of the way to each trophy and to the core, and back to the camp, is tried
 *  with the real body and real keys. SEEDS=85,63 looks at other caves. */
const test = require('node:test');
const assert = require('node:assert');
const { Cave, Diver, CELL, loadOf } = require('./load.js');
const { waysOf, pathBy, cellOf } = require('./walker.js');

const SEEDS = (process.env.SEEDS ?? '1006').split(',').map(Number);
const STEP = 1 / 60;
const LONGEST = 130;                 // steps a move may take
const QUICK = [0.12, 0.25, 0.4, 0.6];          // s after which other keys are pressed
const FINE = Array.from({ length: 24 }, (none, at) => 0.05 + at * 0.05);
const RUN_UP = [0, 0.05, 0.1, 0.15, 0.2];      // s before the jump
const NEVER = 9;

/** Keys for a move, the likely ones first: what is held, and what from some moment on. */
function plansFor(dx, dy, changes) {
    const toward = Math.sign(dx) || 1;
    const sides = dx === 0 ? [0, 1, -1] : [toward, 0, -toward];
    const heights = [Math.sign(dy), ...[0, -1, 1].filter(y => y !== Math.sign(dy))];
    const jumps = dy < 0 || Math.abs(dx) > 1 ? [true, false] : [false, true];
    const holds = sides.flatMap(x => heights.map(y => ({ x, y })));
    const plain = jumps.flatMap(jump => holds.flatMap(first => {
        const starts = jump ? RUN_UP : [0];
        return starts.map(start => ({ jump, start, first, then: first, change: NEVER }));
    }));
    const changed = jumps.flatMap(jump => changes.flatMap(change => {
        return holds.flatMap(first => holds.map(then => ({ jump, start: 0, first, then, change })));
    }));
    return [...plain, ...changed];
}

/** A body at rest in a cell: on its floor, in its water, or holding its ladder. */
function bodyIn(cave, { x, y }) {
    const diver = new Diver(cave, (x + 0.5) * CELL, (y + 1) * CELL);
    const mustHold = !diver.isOnGround && cave.climbAt(x, y) && !cave.isWater(x, y);
    if(mustHold) diver.update(STEP, { x: 0, y: -1, jump: false, pressed: false });
    return diver;
}

function works(cave, from, to, { jump, start, first, then, change }) {
    const diver = bodyIn(cave, from);
    const jumpAt = Math.round(start / STEP);
    for(let step = 0; step < LONGEST; step++) {
        const keys = step * STEP < change ? first : then;
        diver.update(STEP, { ...keys, jump: jump && step >= jumpAt, pressed: jump && step === jumpAt });
        const { x, y } = diver.tile;
        const isThere = x === to.x && y === to.y && (diver.state !== 'air' || diver.isOnGround);
        if(isThere) return !diver.events.some(({ harm }) => harm > 0);
    }
    return false;
}

function canMove(cave, from, to) {
    return [QUICK, FINE].some(changes => {
        return plansFor(to.x - from.x, to.y - from.y, changes).some(plan => works(cave, from, to, plan));
    });
}

test('the real body can do every step to each trophy and the core, and home again', () => {
    for(const seed of SEEDS) {
        const cave = new Cave(seed);
        const ways = waysOf(cave, { ...loadOf([]), rides: false });
        const spotOf = cell => ({ x: cell % cave.width, y: Math.floor(cell / cave.width) });
        const home = cellOf(cave, cave.mouth);
        const goals = cave.things.filter(({ kind }) => kind === 'treasure' || kind === 'core');
        assert.equal(goals.length, 4);
        const moves = new Set();
        for(const goal of goals) {
            const cell = cellOf(cave, goal);
            for(const [start, end] of [[home, cell], [cell, home]]) {
                const cells = [start, ...pathBy(ways.to(end), start)];
                assert.equal(cells.at(-1), end, `seed ${seed}: a way`);
                for(let at = 1; at < cells.length; at++) if(cells[at] !== cells[at - 1]) moves.add(`${cells[at - 1]} ${cells[at]}`);
            }
        }
        for(const move of moves) {
            const [from, to] = move.split(' ').map(Number).map(spotOf);
            assert.ok(canMove(cave, from, to), `seed ${seed}: ${from.x},${from.y} to ${to.x},${to.y}`);
        }
    }
});

/** How many wrong turns does somebody take who sees only what the lamp has shown? An explorer goes down a new cave
 *  toward the lowest place in sight, and is compared with the shortest way to where it got. It also tells how much of
 *  the way of a whole game is new, by the dives of a bot. node tests/lamp.js <seed> */
const { Dive, CELL, Sight } = require('./load.js');
const { waysOf, cellOf, loadOf } = require('./walker.js');

const LEAVES = 400;              // most stretches of one search
const DEEP = 60;                 // rows below the mouth where the search ends
const LOOK = 8;                  // rows a longer way must win to be worth one bare second

class Seen {
    constructor(cave, reach) {
        this.cave = cave;
        this.reach = reach;
        this.cells = new Set();
    }

    look(cell) {
        // from the head, as `Dive.look` does; the feet are always known
        const { width } = this.cave;
        const eyes = { x: cell % width, y: Math.floor(cell / width) - 1 };
        for(const seen of Sight.cells(this.cave, eyes, this.reach)) this.cells.add(seen);
        this.cells.add(cell);
    }

    has(cell) {
        return this.cells.has(cell);
    }
}

/** Every place in sight that can be reached through places in sight, with its bare seconds and the way there. */
function known(ways, seen, start) {
    const found = new Map([[start, { seconds: 0, before: null }]]);
    const queue = [start];
    while(queue.length > 0) {
        queue.sort((a, b) => found.get(b).seconds - found.get(a).seconds);
        const cell = queue.pop();
        const here = found.get(cell);
        if(here.isDone) continue;
        here.isDone = true;
        for(const move of ways.out.get(cell)) {
            const seconds = here.seconds + move.seconds;
            if(!seen.has(move.cell) || seconds >= (found.get(move.cell)?.seconds ?? Infinity)) continue;
            found.set(move.cell, { seconds, before: cell });
            queue.push(move.cell);
        }
    }
    return found;
}

/** Down until a row, by sight alone: bare seconds walked against the shortest way. */
function explore(dive) {
    const { cave } = dive;
    const ways = waysOf(cave, loadOf([]));
    const seen = new Seen(cave, Math.floor(dive.lampReach / CELL));
    const start = cellOf(cave, dive.home);
    let cell = start;
    let walked = 0;
    seen.look(cell);
    for(let leg = 0; leg < LEAVES; leg++) {
        const row = Math.floor(cell / cave.width);
        if(row > dive.home.y + DEEP) break;
        const places = known(ways, seen, cell);
        let best = null;
        for(const [place, { seconds }] of places) {
            // a place at the edge of the light may lead on
            const isEdge = ways.out.get(place).some(move => !seen.has(move.cell));
            const score = Math.floor(place / cave.width) - seconds * 4 / LOOK;
            if(isEdge && (!best || score > best.score)) best = { place, score, seconds };
        }
        if(!best) return null;
        const path = [];
        for(let at = best.place; at !== cell; at = places.get(at).before) path.push(at);
        for(const at of path) seen.look(at);
        walked += best.seconds;
        cell = best.place;
    }
    const shortest = known(ways, { has: () => true }, start).get(cell).seconds;
    return { walked, shortest };
}

/** The part of the time on the way that a bot spends on ground no lamp had shown when it set out for the next stop. */
function newGround(seed) {
    const game = require('./choice-game.js');
    const dive = game.start(seed);
    const seen = new Seen(dive.cave, Math.floor(dive.lampReach / CELL));
    let trail = [];
    const count = { all: 0, fresh: 0 };
    const { pass } = dive;
    dive.pass = seconds => {
        const cell = cellOf(dive.cave, dive.diver.tile);
        count.all += seconds;
        if(!seen.has(cell)) count.fresh += seconds;
        trail.push(cell);
        pass.call(dive, seconds);
    };
    while(!game.over(dive)) {
        if(game.choosing(dive)) game.choose(dive, game.habits.thinker(dive, game.options(dive)));
        else game.play(dive);
        for(const cell of trail) seen.look(cell);
        trail = [];
    }
    return count;
}

const seed = Number(process.argv[2] ?? 1);
console.log(JSON.stringify({ seed, ...explore(new Dive(seed)), ...newGround(seed) }));

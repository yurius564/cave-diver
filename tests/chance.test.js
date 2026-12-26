/** node --test tests/chance.test.js: whatever somebody did, the core can still be brought up */
const test = require('node:test');
const assert = require('node:assert');
const { FINDS, GEAR, REGROW } = require('./load.js');
const { diveOf } = require('./sketch.js');
const game = require('./choice-game.js');

// what is needed at most: the bots bring the core up from every cave with these (core.js)
const NEEDED = { tank: 3, pack: 2 };

/** Down and up again, without touching anything on the way. */
function nextDive(dive) {
    dive.isUnder = false;
    dive.putDiver({ x: dive.home.x - 4, y: dive.home.y + 12 });
    dive.openDive();
    dive.putDiver(dive.home);
    dive.closeDive();
}

test('with everything taken, sold and spent, the ores for tank and pack grow again', () => {
    const dive = diveOf(1);
    const { things } = dive.cave;
    things.forEach(({ kind }, index) => { if(kind === 'ore' || kind === 'find') dive.gone.add(index); });
    dive.coins = 0;
    let dives = 0;
    while(Object.entries(NEEDED).some(([name, level]) => dive.gear[name] < level) && dives < 400) {
        nextDive(dive);
        dives++;
        things.forEach(({ kind, ore }, index) => {
            if(kind !== 'ore' || dive.gone.has(index)) return;
            dive.gone.add(index);
            dive.pack.push({ name: ore, worth: FINDS[ore].worth });
        });
        dive.unload();
        for(const name of Object.keys(NEEDED)) dive.buy(name);
        for(const { name, worth } of [...dive.house.kept]) if(worth && dive.house.countOf(name) > 10) dive.sellKept(name, 1);
    }
    assert.deepEqual([dive.gear.tank, dive.gear.pack], [3, 2], `after ${dives} dives`);
});

test('no step asks for more of an ore than a cave always has', () => {
    for(const { steps } of Object.values(GEAR)) {
        for(const { needs } of steps) {
            for(const [name, count] of Object.entries(needs)) {
                if(!FINDS[name].habit) assert.ok(count <= REGROW.least, `${count} ${name}`);
            }
        }
    }
});

test('the core comes back after a faint, and can be fetched with the needed gear in ten caves', () => {
    for(let seed = 400000; seed < 400010; seed++) {
        const dive = game.start(seed);
        Object.assign(dive.gear, NEEDED);
        dive.rest();
        assert.ok(game.canFetchCore(dive), `seed ${seed}`);
        dive.museum = [...dive.trophies];
        dive.putDiver(dive.cave.things[dive.cave.coreAt]);
        dive.pass(0.01);
        assert.ok(dive.hasCore);
        dive.hurt(9);
        dive.pass(0.01);
        assert.ok(!dive.gone.has(dive.cave.coreAt), 'back in its place');
    }
});

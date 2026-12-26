/** Everything that can lie in the pack, as data. The seven ores are plain; every other find has one habit that changes
 *  the way home.
 *  worth: coins at the camp; slots: room in the pack; layers: how many lie in each layer; bed: where it lies.
 *  Habits: breaksAt (tiles of a drop), up (highest jump in tiles), sinks, floats, air (how much faster it goes),
 *  melts (coins lost in a second out of the water), breath (air it gives when yours runs out), pair (worth of two),
 *  fires (times the air a fire gives), irons (slots of an iron beside it). */
const FINDS = {
    coal  : { worth: 2,  slots: 1 },
    copper: { worth: 3,  slots: 1 },
    silver: { worth: 6,  slots: 1 },
    gold  : { worth: 10, slots: 1 },
    cobalt: { worth: 14, slots: 1 },
    gem   : { worth: 20, slots: 1 },
    ruby  : { worth: 28, slots: 1 },

    glass : { worth: 60,  slots: 1, layers: [5, 5, 3, 3, 2, 2, 1, 1, 1], bed: 'ground', habit: { breaksAt: 2 } },
    cork  : { worth: 40,  slots: 1, layers: [4, 5, 3, 2, 2, 1, 1, 1, 1], bed: 'ground', habit: { floats: true } },
    ice   : { worth: 140, slots: 1, layers: [0, 5, 3, 1, 1, 3, 1, 1, 1], bed: 'water',  habit: { melts: 1 } },
    iron  : { worth: 55,  slots: 3, layers: [3, 4, 3, 3, 2, 2, 2, 2, 1], bed: 'ground', habit: { sinks: true } },
    pearl : { worth: 200, slots: 1, layers: [0, 0, 3, 3, 4, 4, 4, 3, 2], bed: 'ground', habit: { air: 2 } },
    slab  : { worth: 160, slots: 6, layers: [0, 0, 3, 3, 3, 3, 3, 2, 2], bed: 'ground', habit: { up: 2 } },
    moss  : { worth: 20,  slots: 1, layers: [2, 3, 2, 2, 1, 1, 1, 1, 1], bed: 'ground', habit: { breath: 60 } },
    geode : { worth: 10,  slots: 1, layers: [1, 2, 3, 2, 2, 1, 1, 2, 1], bed: 'ground', habit: { pair: 150 } },
    ember : { worth: 25,  slots: 2, layers: [1, 2, 3, 2, 2, 2, 2, 1, 1], bed: 'ground', habit: { fires: 2 } },
    lode  : { worth: 25,  slots: 1, layers: [2, 3, 2, 2, 1, 1, 1, 1, 1], bed: 'ground', habit: { irons: 1 } },

    core  : { worth: 0, slots: 20, habit: { air: 2 } },
    // the trophies: the shelf of the camp pays for them (TREASURES), they are never sold
    compass: { worth: 0, slots: 2 },
    idol   : { worth: 0, slots: 2 },
    crown  : { worth: 0, slots: 2 }
};

// the kind of cave a save belongs to: one of another number starts a new cave
const CONTENT = 4;

/** How many of a find lie in each layer. */
function layersOf(name) {
    return FINDS[name].layers ?? [];
}

// a mole sits in every layer from the lakes on; once in a dive it swaps one find for another
const MOLE = { from: 1, wants: 'cork', gives: 'pearl' };

/** The moves of a body with nothing special in the pack, in tiles. The real one does a bit more (see the tests). */
const MOVES = { up: 3, across: 3, safeFall: 7, outOfWater: 2, sinks: false, floats: false, rides: true };
// the map of moves without the wind that lifts: the cave is proven with these
const CALM = { ...MOVES, rides: false };
const SLAB = { across: 2, outOfWater: 1 };       // what else a low jump takes away

const hasHabit = name => FINDS[name].habit !== undefined;

/** The slots one of these things takes: iron needs fewer beside a lodestone. */
function slotsIn(names, name) {
    const isDrawn = name === 'iron' && names.includes('lode');
    return isDrawn ? FINDS.lode.habit.irons : FINDS[name].slots;
}

function slotsOf(names) {
    return names.reduce((sum, name) => sum + slotsIn(names, name), 0);
}

/** What the camp pays for all these things together: two geodes are a pair. */
function worthOf(items) {
    const geodes = items.filter(({ name }) => name === 'geode').length;
    const pairs = Math.floor(geodes / 2);
    const more = FINDS.geode.habit.pair - 2 * FINDS.geode.worth;
    return items.reduce((sum, { worth }) => sum + worth, pairs * more);
}

const knownLoads = new Map();

/** What the things in the pack do together, worked out once for the same things. */
function loadOf(names) {
    const key = names.join();
    if(!knownLoads.has(key)) knownLoads.set(key, workOutLoad(names));
    return knownLoads.get(key);
}

/** Iron and cork cancel each other out. Wind does not move anyone with iron or a slab. */
function workOutLoad(names) {
    const habits = names.map(name => FINDS[name].habit ?? {});
    const isLow = habits.some(({ up }) => up !== undefined);
    const breaksAt = Math.min(...habits.map(habit => habit.breaksAt ?? Infinity));
    const sinks = habits.some(habit => habit.sinks);
    const floats = habits.some(habit => habit.floats);
    return {
        up: Math.min(MOVES.up, ...habits.map(habit => habit.up ?? MOVES.up)),
        across: isLow ? SLAB.across : MOVES.across,
        outOfWater: isLow ? SLAB.outOfWater : MOVES.outOfWater,
        safeFall: Math.min(MOVES.safeFall, breaksAt),
        breaksAt,
        sinks: sinks && !floats,
        floats: floats && !sinks,
        rides: !sinks && !isLow,
        fires: Math.max(1, ...habits.map(habit => habit.fires ?? 1)),
        air: habits.reduce((product, habit) => product * (habit.air ?? 1), 1)
    };
}

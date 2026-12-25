/** Cave Diver for the bots: the choices are what to do with a find with a habit, what to sell and what to keep, and what to
 *  buy. Where to go next, when to turn home and how to fetch the core is one routine for all of them.
 *  Settings to compare: DETOUR and PAUSE clumsier or slower people (walker.js), REACT and MISS how they see dangers
 *  (risk.js), WITHOUT=stone,vent or WITHOUT=all leaves dangers out, TUNE=glass.worth=40,ice.habit.melts=1 other numbers
 *  for some finds. */
const { Cave, Diver, Dive, GEAR, LAYERS, MOLE, FIRE, DANGERS, HELPS, AIR_USE, FIRES, PLENTY, slotsOf, worthOf } = require('./load.js');
const { waysFor, cellOf, cellHere, pathBy, planTo, step, PERSON, FINDS, loadOf } = require('./walker.js');
const { PEOPLE, newRisk } = require('./risk.js');

for(const change of (process.env.TUNE ?? '').split(',').filter(text => text !== '')) tune(change);

/** Lists are written with strokes: glass.layers=7/5/5/3/2/1, GEAR.tank.values=170/230/300/420, FIRE.share=0.2 */
function tune(change) {
    const [way, value] = change.split('=');
    const keys = way.split('.');
    const last = keys.pop();
    const spot = keys.reduce((at, key) => at[key], { ...FINDS, GEAR, FIRE, DANGERS, HELPS, LAYERS, AIR_USE, FIRES, PLENTY });
    spot[last] = value.includes('/') ? value.split('/').map(Number) : Number(value);
}

const MOST_DIVES = 40;           // the test stops there; the game does not
const DIVE_WORTH = 450;          // coins a whole dive brings, about
const LEAST = 0.2;               // home when this part of the tank is left, whatever the way
const MARGIN = 0.12;             // the part of a tank somebody wants to have left at the camp
const RESERVE = 0.08;            // the same for the way with the core
const FAR_SEARCH = 50;           // bare seconds somebody goes for an ore the next steps still need
const PASSING = 3;               // coins a second worth stopping for, else further down
const SPAN = 14;                 // seconds, as measured: how far the next stop may be
const PLANS = ['small', 'slab'];  // what the careful bot has in mind for the rest of a dive
const STRIDE = 45;               // moves toward the bottom before looking around again
// what to save for, in this order; what is cheap beside the coins there are is bought in between
const SHOPPING = ['tank', 'pack', 'lamp', 'lift', 'tank', 'helmet', 'pack', 'suit', 'boots', 'tank', 'fins', 'helmet',
    'lamp', 'boots', 'suit', 'fins', 'pack', 'boots', 'helmet', 'lamp', 'suit'];
const AHEAD = 3;                 // steps of that list whose ores are kept
const CHEAP = 0.35;              // part of the coins that may go for something further down the list
const WANTED = 25;               // coins more that an ore is worth to somebody who saves for something with it
const LEVER = 60;                // coins a lever promises
const SWAP = 8;                  // coins a better ore has to bring to put another one down for it
const POOR_DIVE = 40;            // coins and things: a dive that brought less was for nothing
const POOR = 0.4;                // an ore worth less than this part of the best one here goes for something better
const SLOT_HOPE = 15;            // coins a free slot brings later in the dive, about
const TWIN_CHANCE = 0.4;         // that the other half of a geode comes along
const LATE = 0.65;               // the part of the tank under which a thinking person looks for the last things
const FIRE_KINDS = ['camp', 'bell'];

//#region [Setting up]
/** care: how often it misses a danger beside others; store: 'mix', 'sell' or 'keep' */
function start(seed, { care = 1, store = 'mix' } = {}) {
    const dive = new Dive(seed);
    const { cave } = dive;
    cave.fires = cave.things.map((fire, index) => ({ fire, index })).filter(({ fire }) => FIRE_KINDS.includes(fire.kind));
    cave.coreAt = cave.things.findIndex(({ kind }) => kind === 'core');
    Object.assign(dive, { clock: 0, asked: null, refused: new Set(), isHoming: false, mission: false, log: [], store });
    dive.risk = newRisk(Cave.rng(seed * 31 + 7), care);
    dive.bought = [];
    dive.faints = 0;
    dive.poorDives = 0;
    dive.look = () => {};
    return dive;
}

function clone(dive) {
    const copy = Object.assign(Object.create(Dive.prototype), dive);
    copy.gear = { ...dive.gear };
    copy.pack = dive.pack.map(item => ({ ...item }));
    copy.dropped = dive.dropped.map(({ x, y, item }) => ({ x, y, item: { ...item } }));
    copy.bag = dive.bag && { ...dive.bag, pack: dive.bag.pack.map(item => ({ ...item })) };
    copy.house = Object.assign(Object.create(Object.getPrototypeOf(dive.house)), dive.house, { kept: [...dive.house.kept] });
    for(const name of ['lit', 'gone', 'refused', 'traded', 'healed', 'openRooms']) copy[name] = new Set(dive[name]);
    copy.given = new Map(dive.given);
    for(const name of ['carried', 'museum', 'lines', 'log', 'bought']) copy[name] = [...dive[name]];
    copy.events = [];
    copy.hurts = { ...dive.hurts };
    copy.risk = { ...dive.risk, spent: new Set(dive.risk.spent), close: new Set(dive.risk.close), met: {} };
    // the cave is shared: a trial opens no doors and mends no floors
    copy.pull = () => {};
    copy.hazards = { reset() {} };
    copy.diver = Object.assign(Object.create(Diver.prototype), dive.diver, { events: [] });
    return copy;
}
//#endregion

//#region [The way]
const homeCell = dive => cellOf(dive.cave, dive.home);
const MOSS_AIR = FINDS.moss.habit.breath;
const mossOf = dive => dive.pack.filter(({ name }) => name === 'moss').length;
// moss in the pack is air that can be counted on
const airOf = dive => dive.air + mossOf(dive) * MOSS_AIR;
const tripOf = dive => ({ cell: cellHere(dive), air: airOf(dive), given: dive.given, load: dive.load });

/** What one more thing would bring, with what is in the pack. */
const gainOf = (dive, name) => worthOf([...dive.pack, Dive.item(name)]) - worthOf(dive.pack);

const loadKey = dive => dive.pack.filter(({ name }) => FINDS[name].habit).map(({ name }) => name).join();

/** Walks to a goal and stops early for a choice. True when it got there. */
function walkTo(dive, goal) {
    const path = pathBy(waysFor(dive).to(goal), cellHere(dive));
    if(!path) return false;
    const { dives, faints } = dive;
    const load = loadKey(dive);
    const isFetching = dive.mission;
    const isWounded = dive.hearts === 1;
    for(const cell of path) {
        step(dive, cell);
        dive.faints += dive.events.filter(({ type }) => type === 'faint').length;
        dive.events.length = 0;
        // fainted, or the ice is gone: think again
        const isGone = dive.faints > faints || dive.dives > dives + 1;
        if(isGone || cellHere(dive) !== cell || loadKey(dive) !== load) return false;
        // one heart left: first of all to a fire
        if(dive.hearts === 1 && !isWounded) return false;
        // the way for the core is the same for all bots: nothing else is picked up
        if(!isFetching && ask(dive)) {
            if(!dive.isTrial) return false;
            choose(dive, quickChoice(dive));
            if(dive.isHoming || cellHere(dive) !== cell || loadKey(dive) !== load) return false;
        }
    }
    return true;
}

/** What the careful bot expects of itself later in the dive it tries out: takes what seems worth it, or a slab. */
function quickChoice(dive) {
    const all = options(dive);
    const { find } = dive.cave.things[dive.asked.index];
    if(!find) return dearest(all);
    if(find === 'ice' || (find === 'slab') !== (dive.plan === 'slab')) return null;
    const best = dearest(all);
    const spareAir = dive.air / dive.maxAir;
    if(find === 'pearl') return spareAir < 0.75 ? { ...best, turn: true } : null;
    return best.worth >= 15 ? best : null;
}

/** Is there something to choose here? */
function ask(dive) {
    const mole = dive.pack.some(({ name }) => name === MOLE.wants) ? dive.moleHere() : null;
    const find = dive.findsHere().find(one => one.index !== undefined && !dive.refused.has(one.index));
    const index = [mole, find?.index].find(one => (one ?? null) !== null && !dive.refused.has(one));
    if(index === undefined) return false;
    dive.asked = { index };
    return true;
}

/** With a load that bars the way home, the cheapest thing that opens it stays here. */
function freeTheWay(dive) {
    const home = homeCell(dive);
    const isOpen = load => waysFor(dive, load).to(home).cost[cellHere(dive)] < Infinity;
    while(!isOpen(dive.load)) {
        const names = dive.pack.map(({ name }) => name);
        const places = names.map((name, place) => place).filter(place => FINDS[names[place]].habit);
        const opens = places.filter(place => isOpen(loadOf(names.filter((name, at) => at !== place))));
        const from = opens.length > 0 ? opens : places;
        if(from.length === 0) return;
        from.sort((a, b) => dive.pack[a].worth - dive.pack[b].worth);
        dive.putDown(from[0]);
        dive.barred = (dive.barred ?? 0) + 1;
    }
}
//#endregion

//#region [The routine]
/** The next steps to save for: { name, coins, needs }. */
function nextSteps(dive, count) {
    const levels = { ...dive.gear };
    const owned = Object.fromEntries(Object.keys(GEAR).map(name => [name, 0]));
    const steps = [];
    for(const name of SHOPPING) {
        owned[name]++;
        if(owned[name] <= levels[name]) continue;
        steps.push({ name, ...GEAR[name].steps[owned[name] - 1] });
        if(steps.length === count) break;
    }
    return steps;
}

/** Things the next steps ask for: name -> how many more than there are in the house and the pack. */
function needed(dive, isWithPack = true) {
    const missing = {};
    for(const { needs } of nextSteps(dive, AHEAD)) {
        for(const [name, count] of Object.entries(needs)) missing[name] = (missing[name] ?? 0) + count;
    }
    for(const { name } of dive.house.kept) if(missing[name] > 0) missing[name]--;
    if(isWithPack) for(const { name } of dive.pack) if(missing[name] > 0) missing[name]--;
    return missing;
}

/** In the order of the list. Something further down when it is cheap beside the coins there are, or when only ores are
 *  missing for all before it. */
function buyAll(dive) {
    for(let isNew = true; isNew;) {
        let isFree = true;
        isNew = nextSteps(dive, AHEAD * 2).some(({ name, coins }) => {
            const isNext = isFree || coins <= dive.coins * CHEAP;
            isFree &&= coins <= dive.coins;
            if(!isNext || !dive.buy(name)) return false;
            dive.bought.push({ name, dives: dive.dives });
            return true;
        });
    }
}

/** Ores the next steps ask for stay in the house, the rest is sold. */
function store(dive) {
    const missing = needed(dive, false);
    const kept = [];
    const sold = [];
    for(const item of dive.pack.splice(0)) {
        const isKept = dive.store === 'keep' || (dive.store === 'mix' && missing[item.name] > 0);
        if(missing[item.name] > 0) missing[item.name]--;
        (isKept ? kept : sold).push(item);
    }
    dive.house.keep(kept);
    dive.sellItems(sold);
}

/** After a dive that brought nothing somebody goes further the next time. */
function lookBack(dive) {
    const all = dive.earned + dive.house.kept.length;
    dive.poorDives = all - (dive.hadBefore ?? -Infinity) < POOR_DIVE ? dive.poorDives + 1 : 0;
    dive.hadBefore = all;
}

function shop(dive) {
    // somebody who sells everything may still pay with what is in the pack
    if(dive.store === 'sell') buyAll(dive);
    store(dive);
    lookBack(dive);
    buyAll(dive);
}

const fireOf = (dive, layer) => dive.litFireIn(layer);

/** The deepest landing from which the way home is still easy, not below what is looked for. */
function landingFor(dive) {
    const missing = needed(dive);
    const goals = LAYERS.map((layer, index) => index).filter(index => {
        return Object.keys(LAYERS[index].ores).some(ore => missing[ore] > 0);
    });
    const goal = dive.mission || goals.length === 0 ? LAYERS.length - 1 : goals.at(-1);
    return dive.landings.find(layer => {
        const trip = { cell: cellOf(dive.cave, fireOf(dive, layer)), air: dive.maxAir, given: new Map(), load: loadOf([]) };
        return layer <= goal && planTo(dive, homeCell(dive), trip).air > dive.maxAir * LEAST;
    });
}

/** Down to the core and up again with it, on the air there is. */
function canFetchCore(dive) {
    const [landing] = dive.landings;
    const start = landing === undefined ? cellHere(dive) : cellOf(dive.cave, fireOf(dive, landing));
    return wayToCore(dive, { ...tripOf(dive), cell: start, given: new Map(), load: loadOf([]) }).spare > dive.maxAir * RESERVE;
}

/** The better of two ways: straight down leaves the fires for the way up, stopping at each fills the tank.
 *  spare: air left at the camp, with the core. */
function wayToCore(dive, trip) {
    const core = cellOf(dive.cave, dive.cave.things[dive.cave.coreAt]);
    const ways = [false, true].map(isGreedy => {
        const down = planTo(dive, core, trip, isGreedy);
        if(!down.isFine) return { down, spare: -Infinity };
        const up = { cell: core, air: down.air, given: down.given, load: loadOf(['core']) };
        return { down, spare: planTo(dive, homeCell(dive), up, true).air };
    });
    return ways[0].spare >= ways[1].spare ? ways[0] : ways[1];
}

const swapWorth = () => FINDS[MOLE.gives].worth - FINDS[MOLE.wants].worth;
const canTrade = (dive, index) => !dive.traded.has(index) && dive.pack.some(({ name }) => name === MOLE.wants);

/** The ore with the least worth in the pack, for something better. */
function leastOre(dive) {
    const ores = dive.pack.map((item, place) => ({ ...item, place })).filter(({ name }) => !FINDS[name].habit);
    return ores.reduce((least, ore) => (!least || ore.worth < least.worth ? ore : least), null);
}

/** Coins of a thing by its price, as anyone would see it. */
function tagOf(dive, thing, index, missing) {
    if(dive.gone.has(index)) return 0;
    const more = missing[thing.ore ?? thing.find] > 0 ? WANTED : 0;
    if(thing.kind === 'ore') {
        const worth = FINDS[thing.ore].worth + more;
        if(dive.room > 0) return worth;
        const least = leastOre(dive);
        return least && worth - least.worth > SWAP && !dive.isLazy ? worth - least.worth : 0;
    }
    if(thing.kind === 'lever') return dive.isTrial || dive.openRooms.has(thing.room) ? 0 : LEVER;
    if(dive.refused.has(index)) return 0;
    if(thing.kind === 'find') return gainOf(dive, thing.find) * 0.7 + more;
    if(thing.kind === 'mole') return canTrade(dive, index) ? swapWorth() * 0.7 : 0;
    if(thing.kind === 'treasure') return 100;
    return 0;
}

/** Puts the least ore down for the better one here. */
function swapOre(dive) {
    const { x, y } = dive.diver.tile;
    const { things } = dive.cave;
    const isHere = index => things[index].kind === 'ore' && !dive.gone.has(index);
    const index = dive.cave.thingsNear(x, y).find(isHere);
    const least = leastOre(dive);
    if(index === undefined || !least || dive.room > 0 || FINDS[things[index].ore].worth - least.worth <= SWAP) return;
    dive.layDown([least.place]);
    dive.touch();
}

/** What the next steps still ask for, when the coins for them are there or nearly. */
function lookedFor(dive) {
    const coins = dive.coins + worthOf(dive.pack);
    const missing = needed(dive);
    const names = nextSteps(dive, AHEAD).filter(step => step.coins <= coins).flatMap(({ needs }) => Object.keys(needs));
    return names.filter(name => missing[name] > 0);
}

/** The nearest thing somebody goes looking for. */
function searchStop(dive, rate) {
    const names = lookedFor(dive);
    if(names.length === 0) return null;
    const ways = waysFor(dive);
    const { cost } = ways.from(cellHere(dive), FAR_SEARCH * (1 + dive.poorDives));
    let best = null;
    dive.cave.things.forEach((thing, index) => {
        const name = thing.ore ?? thing.find;
        if(!names.includes(name) || dive.gone.has(index) || (thing.find && dive.refused.has(index))) return;
        const cell = cellOf(dive.cave, thing);
        if(cost[cell] < Infinity && (!best || cost[cell] * rate < best.cost)) best = { cell, cost: cost[cell] * rate, score: 1000 };
    });
    return best;
}

/** The best stop near here that leaves enough of the tank. */
function nextStop(dive) {
    const ways = waysFor(dive);
    const reach = ways.from(cellHere(dive), SPAN);
    const trip = tripOf(dive);
    const rate = trip.load.air;
    const stops = [];
    const missing = needed(dive);
    dive.cave.things.forEach((thing, index) => {
        const tag = tagOf(dive, thing, index, missing);
        const cell = cellOf(dive.cave, thing);
        if(tag === 0 || !(reach.cost[cell] < Infinity) || reach.seconds[cell] > SPAN) return;
        stops.push({ cell, cost: reach.cost[cell] * rate, score: tag / (reach.seconds[cell] + 2) });
    });
    if(dive.bag) {
        const cell = cellOf(dive.cave, dive.bag);
        const worth = dive.bag.pack.reduce((sum, item) => sum + item.worth, 0);
        stops.push({ cell, cost: reach.cost[cell] * rate, score: worth / (reach.seconds[cell] + 2) });
    }
    const deeper = stepDown(dive, ways, reach, rate);
    if(deeper) stops.push(deeper);
    const searched = searchStop(dive, rate);
    if(searched) stops.push(searched);
    stops.sort((a, b) => b.score - a.score);
    const here = cellHere(dive);
    return stops.find(stop => {
        const air = trip.air - stop.cost;
        return stop.cell !== here && air > dive.maxAir * LEAST && canReturn(dive, { ...trip, cell: stop.cell, air });
    });
}

/** Does the air last from there to the camp, fires and all? */
function canReturn(dive, trip) {
    const toHome = waysFor(dive, trip.load).to(homeCell(dive)).cost[trip.cell] * trip.load.air;
    const air = trip.air - dive.maxAir * MARGIN;
    return air > toHome || planTo(dive, homeCell(dive), { ...trip, air }).isFine;
}

/** Some way further toward the bottom; when the load bars that way, the lowest place it can still get to. */
function stepDown(dive, ways, reach, rate) {
    const core = cellOf(dive.cave, dive.cave.things[dive.cave.coreAt]);
    const path = pathBy(ways.to(core), cellHere(dive));
    const isNear = cell => reach.cost[cell] < Infinity && reach.seconds[cell] <= SPAN;
    const cell = path ? path.slice(0, STRIDE).findLast(isNear) : lowestPlace(dive, isNear);
    if(cell === undefined) return null;
    return { cell, cost: reach.cost[cell] * rate, score: PASSING };
}

function lowestPlace(dive, isNear) {
    const { width } = dive.cave;
    const row = Math.floor(cellHere(dive) / width);
    for(let cell = (row + 40) * width; cell > (row + 3) * width; cell--) {
        if(isNear(cell)) return cell;
    }
    return undefined;
}

function goHome(dive) {
    const home = homeCell(dive);
    const plan = planTo(dive, home, tripOf(dive));
    const next = plan.fires.length > 0 ? cellOf(dive.cave, dive.cave.things[plan.fires[0]]) : home;
    walkTo(dive, next);
}

function goForCore(dive) {
    const core = cellOf(dive.cave, dive.cave.things[dive.cave.coreAt]);
    while(dive.room < FINDS.core.slots && dive.pack.length > 0) {
        const worst = dive.pack.reduce((low, item, at) => (item.worth < dive.pack[low].worth ? at : low), 0);
        dive.putDown(worst);
    }
    for(let place = dive.pack.length - 1; place >= 0; place--) {
        const isBarred = pathBy(waysFor(dive).to(core), cellHere(dive)) === null;
        if(isBarred && FINDS[dive.pack[place].name].habit) dive.putDown(place);
    }
    const plan = wayToCore(dive, tripOf(dive)).down;
    const next = plan.fires.length > 0 ? cellOf(dive.cave, dive.cave.things[plan.fires[0]]) : core;
    walkTo(dive, next);
    if(cellHere(dive) === core && !dive.gone.has(dive.cave.coreAt)) dive.touch();
}

/** One stretch of the way; in a trial the whole rest of the dive. */
function play(dive) {
    if(!dive.isTrial) {
        playStretch(dive);
        return;
    }
    const ends = PLANS.map(plan => {
        const copy = clone(dive);
        copy.plan = plan;
        playOut(copy);
        return { copy, worth: value(copy) };
    });
    Object.assign(dive, ends.reduce((best, end) => (end.worth > best.worth ? end : best)).copy);
}

function playOut(dive) {
    const { dives } = dive;
    for(let stretch = 0; stretch < 60 && dive.isUnder && dive.dives === dives; stretch++) playStretch(dive);
    if(!dive.isUnder) store(dive);
}

function playStretch(dive) {
    const { hasCore } = dive;
    if(dive.depth < 2) {
        shop(dive);
        dive.refused.clear();
        dive.isHoming = false;
        dive.log.push({ dives: dive.dives, clock: dive.clock, earned: dive.earned, bought: dive.bought.length });
        dive.mission = dive.valueOf('pack') >= FINDS.core.slots && canFetchCore(dive);
        const landing = landingFor(dive);
        if(landing !== undefined) dive.rideDown(landing);
    }
    freeTheWay(dive);
    if(dive.hearts === 1) {
        if(goToFire(dive)) return;
        turnHome(dive);
    }
    if(dive.mission && !hasCore) {
        goForCore(dive);
        return;
    }
    if(isWellFilled(dive)) turnHome(dive);
    const stop = dive.isHoming || hasCore ? null : nextStop(dive);
    if(stop) {
        if(walkTo(dive, stop.cell) && !dive.isLazy) swapOre(dive);
        return;
    }
    turnHome(dive);
    goHome(dive);
}

/** No room left, and nothing in the pack that this layer would make much better. */
function isWellFilled(dive) {
    if(dive.room > 0 || dive.isHoming) return false;
    const least = leastOre(dive);
    const { ores } = Cave.layerAt(dive.diver.tile.y);
    const best = Math.max(...Object.keys(ores).map(name => FINDS[name].worth));
    return !least || least.worth >= best * POOR;
}

/** To the nearest fire, for its rest; false when there is none on the air that is left. */
function goToFire(dive) {
    const ways = waysFor(dive);
    const here = cellHere(dive);
    const isUseful = ({ fire, index }) => fire.kind === 'camp' && dive.canMend(index);
    const fires = dive.cave.fires.filter(isUseful).map(({ fire }) => cellOf(dive.cave, fire));
    if(fires.length === 0) return false;
    const costOf = cell => ways.to(cell).cost[here];
    const near = fires.reduce((best, cell) => (costOf(cell) < costOf(best) ? cell : best));
    if(near === here || costOf(near) * dive.load.air > airOf(dive)) return false;
    return walkTo(dive, near);
}

/** What was left on the way down can be thought over again on the way up. */
function turnHome(dive) {
    if(!dive.isHoming) dive.refused.clear();
    dive.isHoming = true;
}
//#endregion

//#region [The choice]
/** Places in the pack to clear for a find: the cheapest ores first. Null when ores are not enough. */
function oresFor(dive, find, out = -1) {
    const names = dive.pack.filter((none, at) => at !== out).map(({ name }) => name);
    if(dive.hasCore) names.push('core');
    const ores = dive.pack.map((item, place) => ({ ...item, place })).filter(({ name }) => !FINDS[name].habit);
    ores.sort((a, b) => a.worth - b.worth);
    const count = Math.max(0, slotsOf([...names, find]) - dive.valueOf('pack'));
    return count <= ores.length ? ores.slice(0, count).map(({ place }) => place) : null;
}

function options(dive) {
    const { find, kind } = dive.cave.things[dive.asked.index];
    const all = [{ leave: true, worth: 0 }];
    if(kind === 'mole') {
        all.push({ isTrade: true, putDown: [], worth: swapWorth() });
        return withTurns(all);
    }
    const ores = oresFor(dive, find);
    if(ores) all.push({ putDown: ores, worth: gainOf(dive, find) });
    dive.pack.forEach(({ name }, place) => {
        const isFirst = dive.pack.findIndex(item => item.name === name) === place;
        if(!isFirst || !FINDS[name].habit) return;
        const more = oresFor(dive, find, place);
        const kept = dive.pack.filter((none, at) => at !== place);
        const change = worthOf([...kept, Dive.item(find)]) - worthOf(dive.pack);
        if(more) all.push({ putDown: [place, ...more], worth: change });
    });
    return withTurns(all);
}

const withTurns = all => all.flatMap(option => [option, { ...option, turn: true }]);

function choose(dive, option) {
    const { asked } = dive;
    dive.asked = null;
    dive.refused.add(asked.index);
    if(option?.turn) turnHome(dive);
    if(option?.isTrade) dive.trade(asked.index);
    else if(option?.putDown) dive.takeFind(option.putDown);
}

/** Coins, what lies in the house, and what the pack will be worth at the camp by the way home that is left. */
function value(dive) {
    const spent = dive.bought.reduce((sum, { name }, at) => {
        const level = dive.bought.slice(0, at).filter(other => other.name === name).length;
        return sum + GEAR[name].steps[level].coins;
    }, 0);
    const missing = needed(dive, false);
    const wanted = [...dive.pack].filter(({ name }) => missing[name]-- > 0).length * WANTED;
    const owned = dive.coins + spent + worthOf(dive.house.kept) + wanted;
    if(dive.depth < 2) return owned + packWorth(dive, 0);
    const home = waysFor(dive).to(homeCell(dive));
    const plan = planTo(dive, homeCell(dive), tripOf(dive));
    const dry = home.dry[cellHere(dive)];
    const part = plan.isFine ? 1 : 0.1;
    const spare = plan.isFine ? Math.min(plan.air, dive.maxAir) : 0;
    const air = spare / dive.maxAir / dive.load.air * DIVE_WORTH;
    // moss that has to be breathed on the way is not sold
    const breathed = Math.ceil((mossOf(dive) * MOSS_AIR - spare) / MOSS_AIR);
    const lost = Math.max(0, Math.min(mossOf(dive), breathed)) * FINDS.moss.worth;
    return owned + (packWorth(dive, dry) - lost) * part + air;
}

function packWorth(dive, dry) {
    return worthOf(dive.pack.map(({ name, worth }) => {
        const melts = FINDS[name].habit?.melts ?? 0;
        return { name, worth: Math.max(0, worth - melts * dry) };
    }));
}
//#endregion

/** What a person expects of the slots that are still free early in a dive, and of a geode that waits for its twin. */
function hopeOf(dive) {
    const ores = dive.pack.filter(({ name }) => !FINDS[name].habit).length;
    const isWaiting = dive.pack.filter(({ name }) => name === 'geode').length % 2 === 1;
    return (dive.room + ores) * SLOT_HOPE + (isWaiting ? FINDS.geode.habit.pair * TWIN_CHANCE : 0);
}

/** A person who thinks but sees no further than the lamp. Iron, ice and pearls wait until the air says home; on the
 *  way home it takes whatever makes the pack worth more up there. */
function thinker(dive, all) {
    const { find } = dive.cave.things[dive.asked.index];
    const ranked = all.filter(({ turn }) => !turn).map(option => {
        const copy = clone(dive);
        choose(copy, option);
        const isEarly = !dive.isHoming && dive.air > dive.maxAir * LATE;
        return { option, copy, worth: value(copy) + (isEarly ? hopeOf(copy) : 0) };
    });
    const { option, copy } = ranked.reduce((best, one) => (one.worth > best.worth ? one : best));
    if(dive.isHoming) return option;
    const isLate = dive.air < dive.maxAir * LATE;
    const isDrawn = find === 'iron' && dive.pack.some(({ name }) => name === 'lode');
    const isWait = ['pearl', 'ice', 'iron'].includes(find) && !isDrawn;
    if(!isLate && isWait) return null;
    const isThirsty = copy.load.air > 1 || find === 'ice';
    // ores can always go for something better
    const ores = copy.pack.filter(({ name }) => !FINDS[name].habit).length;
    return { ...option, turn: isThirsty || copy.room + ores < 2 };
}

const dearest = list => list.reduce((best, option) => (option.worth > best.worth ? option : best));

module.exports = {
    canFetchCore,
    name: `Cave Diver (detour ${PERSON.detour}, pause ${PERSON.pause}, react ${PEOPLE.react}, miss ${PEOPLE.miss})`,
    nothing: null,
    tries: 1,
    ahead: 1,
    limit: 40000,
    start,
    clone,
    reseed: dive => { dive.isTrial = true; },
    play,
    options,
    choose,
    value,
    over: dive => dive.result ?? (dive.dives >= MOST_DIVES && !dive.isUnder ? 'lost' : null),
    choosing: dive => dive.asked !== null,
    place: dive => dive.dives,
    habits: {
        /** Always what costs the most, whatever has to go for it. */
        dearest: (dive, all) => dearest(all),
        /** Takes everything until the pack is full, swaps nothing, and goes home when nothing fits any more. */
        full(dive, all) {
            const fits = all.find(({ putDown }) => putDown?.length === 0);
            return fits ?? { leave: true, turn: true };
        },
        thinker
    }
};

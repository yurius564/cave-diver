/** The game without a screen: what you carry, how much air and how many hearts are left, ropes, fires, the camp with its
 *  house and shop. It goes on for as many dives as somebody likes; the core on the shelf wins. */

const DIVE_DEPTH = 8;            // tiles down where a new dive begins
const FIRE = {
    share: 0.25                  // the part of a tank each fire can give in one dive
};
const HEARTS = 3;
const REGROW = { least: 12, count: 2 };  // with fewer ores of a kind in the cave, so many are back in the next dive
const ROPE = { own: 2, down: 16, up: 10, price: 20 };
// what the vaults hold, by the order of the vaults, and what the camp pays for each on its shelf
const TREASURES = [
    { name: 'compass', value: 60 },
    { name: 'idol',    value: 100 },
    { name: 'crown',   value: 150 }
];
const STATION_REACH = { left: 2, right: 2 };        // tiles beside the middle where a station can be used
// the camp on the grass: tiles from the mine mouth, and what it takes for each to be there
const STATIONS = {
    // the forge: the stall, the smith and the hearth
    shop:   { at: 5,   isOpen: () => true, reach: { left: 3, right: 7.5 } },
    board:  { at: 16,  isOpen: dive => dive.earned >= 200 },
    // between the hole and the forge, where everybody comes past
    lift:   { at: -1,  isOpen: dive => dive.gear.lift > 0 },
    museum: { at: -10, isOpen: dive => dive.museum.length > 0 || dive.hasWon },
    house:  { at: -15, isOpen: dive => dive.dives > 0 }
};
// air a second, on the move and at rest; layers and finds add theirs. choke: s without air for a heart
const AIR_USE = {
    cave:  { move: 1,   rest: 0.1 },
    water: { move: 2.2, rest: 0.8 },
    choke: 4
};
const REST_MELT = 0.1;           // ice at rest melts this much of what it does on the move

class Dive {
    constructor(seed, cave = new Cave(seed)) {
        this.cave = cave;
        this.gear = Gear.none();
        this.house = new House();
        this.coins = 0;
        this.ropes = ROPE.own;
        this.pack = [];
        this.lines = [];                 // own ropes that hang: { x, top, bottom }
        this.lit = new Set();            // camps that burn, as places in cave.things
        this.given = new Map();          // camp -> seconds of air it gave in this dive
        this.healed = new Set();         // fires that mended a heart in this dive
        this.traded = new Set();         // moles that swapped something in this dive
        this.dropped = [];               // finds put down: { x, y, item }
        this.dives = 0;                  // 1 from the first way down
        this.openRooms = new Set();      // sealed rooms whose lever was pulled, as places in cave.sealed
        this.isUnder = false;            // between the first tiles down and the way back to the grass
        this.result = null;              // 'won' once the core is up
        this.gone = new Set();           // things that were taken
        this.bag = null;                 // { x, y, pack }: what was left where you fell
        this.carried = [];               // on the way up: { treasure, index }, the core as treasure 'core'
        this.museum = [];                // treasures on the shelf of the camp
        this.trophies = this.cave.things.filter(({ kind }) => kind === 'treasure').map(({ treasure }) => treasure);
        this.earned = 0;                 // all coins the camp has paid
        this.hearts = HEARTS;
        this.air = this.maxAir;
        this.hasWon = false;
        this.deepest = 0;
        this.layersSeen = 0;
        this.seen = new Uint8Array(this.cave.width * this.cave.height);
        this.camp = null;
        this.choking = 0;
        this.events = [];
        this.hurts = {};                 // what took how many hearts so far
        this.putDiver(this.home);
        this.hazards = new Hazards(this);
    }

    get home() {
        return { x: this.cave.mouth.x, y: this.cave.mouth.y };
    }

    valueOf(name) {
        return Gear.valueOf(this.gear, name);
    }

    get maxAir() {
        return this.valueOf('tank');
    }

    putDiver({ x, y }) {
        this.diver = new Diver(this.cave, (x + 0.5) * CELL, (y + 1) * CELL);
        this.diver.boots = this.valueOf('boots');
    }

    tell(type, details = {}) {
        this.events.push({ type, ...details });
    }

    get depth() {
        return Math.max(0, Math.floor(this.diver.y / CELL) - CAVE.surface);
    }

    //#region [Time]
    update(dt, keys) {
        this.hazards.push();
        this.diver.update(dt, keys);
        for(const event of this.diver.events.splice(0)) {
            this.events.push(event);
            if(event.harm > 0) this.fallHard(event.harm);
            if(event.drop !== undefined) this.shake(event);
        }
        this.hazards.update(dt);
        this.look();
        this.pass(dt);
    }

    /** Wind that blew somebody off costs one heart, however deep it was. */
    fallHard(harm) {
        const { isBlown } = this.hazards;
        if(isBlown) this.hazards.strike('gust');
        else this.hurt(harm, 'fall');
    }

    /** Everything time does, wherever the body is. */
    pass(dt) {
        this.deepest = Math.max(this.deepest, this.depth);
        this.enterLayer();
        this.openDive();
        this.breathe(dt);
        this.melt(dt);
        this.touch();
        if(this.depth < 2 && this.carried.length > 0) this.shelve();
        if(this.depth < 2) this.closeDive();
        if(this.hearts <= 0) this.fallDown();
        this.diver.load = this.load;
    }

    /** A new dive begins on the way down: fires have their air again, stones hang and floors are whole. */
    openDive() {
        if(this.isUnder || this.depth < DIVE_DEPTH) return;
        this.isUnder = true;
        this.dives++;
        this.given.clear();
        this.healed.clear();
        this.traded.clear();
        this.cave.moveMoles(this.dives);
        this.hazards.reset();
        this.regrow();
        this.tell('dive', { number: this.dives });
    }

    /** No ore ever runs out, whatever was sold: of a rare kind the first ones that were taken grow again. */
    regrow() {
        const { things } = this.cave;
        const kinds = new Set(things.filter(({ kind }) => kind === 'ore').map(({ ore }) => ore));
        for(const name of kinds) {
            const all = things.map((thing, index) => index).filter(index => things[index].ore === name);
            const taken = [...this.gone].filter(index => things[index].ore === name);
            if(all.length - taken.length >= REGROW.least) continue;
            for(const index of taken.slice(0, REGROW.count)) this.gone.delete(index);
        }
    }

    closeDive() {
        if(!this.isUnder) return;
        this.isUnder = false;
        this.tell('up', { number: this.dives });
    }

    /** The first time in a layer is worth a sign. */
    enterLayer() {
        const index = Cave.layerIndexAt(this.diver.tile.y);
        if(this.depth < 2 || index <= this.layersSeen) return;
        this.layersSeen = index;
        this.tell('layer', { index });
    }

    /** How far the lamp reaches here. */
    get lampReach() {
        return this.valueOf('lamp') * Cave.layerAt(this.diver.tile.y).lamp;
    }

    /** How fast the air goes in a layer. A suit keeps a part of gas, frost and heat away. */
    airFactor({ air, isHarsh }) {
        return isHarsh ? 1 + (air - 1) * (1 - this.valueOf('suit')) : air;
    }

    /** Moving takes the air; standing still to look and think takes little. */
    breathe(dt) {
        if(this.depth < 2) {
            this.rest();
            return;
        }
        const layer = Cave.layerAt(this.diver.tile.y);
        const rates = this.diver.isHeadInWater ? AIR_USE.water : AIR_USE.cave;
        const rate = this.diver.isMoving ? rates.move : rates.rest;
        const use = rate * this.airFactor(layer) * this.load.air;
        this.air = Math.max(0, this.air - use * dt);
        if(this.air === 0) this.breatheMoss();
        if(this.air > 0) {
            this.choking = 0;
            return;
        }
        this.choking += dt;
        if(this.choking < AIR_USE.choke) return;
        this.choking = 0;
        this.hurt(1, 'choke');
    }

    /** Moss in the pack helps once, by itself, when there is no air left. */
    breatheMoss() {
        const place = this.pack.findIndex(({ name }) => FINDS[name].habit?.breath);
        if(place < 0) return;
        const [{ name }] = this.pack.splice(place, 1);
        this.air = Math.min(this.maxAir, FINDS[name].habit.breath);
        this.tell('breath', { name, air: this.air });
    }

    /** Ice loses its worth outside the water and the frost, until nothing is left of it. */
    melt(dt) {
        const isKept = this.diver.isInWater || Cave.layerAt(this.diver.tile.y).isCold;
        if(this.depth < 2 || isKept) return;
        const pace = this.diver.isMoving ? 1 : REST_MELT;
        for(const item of this.pack) {
            const { melts } = FINDS[item.name].habit ?? {};
            if(melts) item.worth = Math.max(0, item.worth - melts * pace * dt);
        }
        this.lose(item => item.worth === 0, 'melted');
    }

    /** A drop breaks glass, unless deep water takes it. */
    shake({ drop, depth = 0 }) {
        if(depth >= FALL.soft) return;
        this.lose(({ name }) => drop > (FINDS[name].habit?.breaksAt ?? Infinity) + 0.05, 'broken');
    }

    lose(isLost, type) {
        const lost = this.pack.filter(isLost);
        if(lost.length === 0) return;
        this.pack = this.pack.filter(item => !isLost(item));
        for(const { name } of lost) this.tell(type, { name });
    }

    rest() {
        this.air = this.maxAir;
        this.hearts = HEARTS;
        this.choking = 0;
    }

    /** Starts with this equipment: what a save of older rules had. */
    wear(levels) {
        this.gear = Gear.from(levels);
        this.diver.boots = this.valueOf('boots');
        this.rest();
    }

    /** by: a kind of danger, 'fall' or 'choke'. */
    hurt(amount, by = 'fall') {
        const lost = Math.min(this.hearts, amount);
        this.hearts -= lost;
        this.hurts[by] = (this.hurts[by] ?? 0) + lost;
        this.tell('hurt', { amount, by });
    }

    /** The dive is over: you wake up at the camp. What you carried stays where you fell. */
    fallDown() {
        const { x, y } = this.diver.tile;
        if(this.pack.length > 0) this.bag = { x, y, pack: this.pack };
        this.pack = [];
        // a treasure goes back to its vault
        for(const { index } of this.carried) this.gone.delete(index);
        this.carried = [];
        this.closeDive();
        this.putDiver(this.home);
        this.rest();
        this.tell('faint');
    }

    /** What the lamp has shown once stays on the map. The lamp shows no more than you can see from where you are. */
    look() {
        const { tile } = this.diver;
        const reach = Math.floor(this.lampReach / CELL);
        const place = `${tile.x},${tile.y},${reach}`;
        if(this.lookedFrom === place) return;
        this.lookedFrom = place;
        // the eyes are a tile over the feet, where there is room for a head
        const eyes = { x: tile.x, y: this.cave.isSolid(tile.x, tile.y - 1) ? tile.y : tile.y - 1 };
        for(const cell of Sight.cells(this.cave, eyes, reach)) this.seen[cell] = 1;
    }
    //#endregion

    //#region [Things]
    touch() {
        const { x, y } = this.diver.tile;
        for(const index of this.cave.thingsNear(x, y)) {
            if(!this.gone.has(index)) this.meet(this.cave.things[index], index);
        }
        if(this.bag && Math.abs(this.bag.x - x) <= 1 && Math.abs(this.bag.y - y) <= 1) this.openBag();
    }

    meet(thing, index) {
        if(thing.kind === 'camp') {
            const isNew = !this.lit.has(index);
            this.lit.add(index);
            this.camp = thing;
            const given = this.warmAt(index);
            this.healAt(index);
            if(isNew || given > 2) this.tell('camp', { ...thing, isNew });
        }
        else if(thing.kind === 'bell') {
            const given = this.warmAt(index);
            if(given > 2) this.tell('bell', thing);
        }
        else if(thing.kind === 'lever') this.pull(thing);
        else if(thing.kind === 'chest') this.openChest(thing, index);
        else if(thing.kind === 'ore') this.take(thing, index);
        else if(thing.kind === 'bundle') {
            this.gone.add(index);
            this.ropes++;
            this.tell('rope', thing);
        }
        else if(thing.kind === 'treasure') {
            if(this.room < FINDS[TREASURES[thing.treasure].name].slots) return;
            this.gone.add(index);
            this.carried.push({ treasure: thing.treasure, index });
            this.tell('treasure', thing);
        }
        else if(thing.kind === 'core') {
            if(!this.isCoreOpen) return;
            if(this.room < FINDS.core.slots) return;
            this.gone.add(index);
            this.carried.push({ treasure: 'core', index });
            this.tell('heart', thing);
        }
    }

    /** What was in it jumps out and lies beside it, where there is ground. */
    openChest({ x, y, holds }, index) {
        const { cave } = this;
        const isFree = side => !cave.isSolid(x + side, y) && cave.isSolid(x + side, y + 1) && !cave.dangerAt('floor', x + side, y);
        const away = this.diver.tile.x <= x ? 1 : -1;
        const side = [away, -away].find(isFree) ?? 0;
        this.gone.add(index);
        this.dropped.push({ x: x + side, y, item: Dive.item(holds) });
        this.tell('chest', { x, y });
    }

    /** The part of a tank a fire or a bell of air has for one dive. */
    shareOf(index) {
        const isBell = this.cave.things[index].kind === 'bell';
        return isBell ? HELPS.bells.share : FIRE.share * this.load.fires;
    }

    /** Gives what is left of its air, once in a dive. */
    warmAt(index) {
        const before = this.given.get(index) ?? 0;
        const left = this.maxAir * this.shareOf(index) - before;
        const given = Math.max(0, Math.min(left, this.maxAir - this.air));
        this.given.set(index, before + given);
        this.air += given;
        this.choking = 0;
        return given;
    }

    /** Every fire mends one heart in a dive; the camp mends all. */
    canMend(index) {
        return !this.healed.has(index);
    }

    healAt(index) {
        if(this.hearts === HEARTS || !this.canMend(index)) return;
        this.healed.add(index);
        this.hearts++;
        this.tell('heal', { index });
    }

    /** The door of a sealed room opens for good. */
    pull({ room }) {
        if(this.openRooms.has(room)) return;
        this.openRooms.add(room);
        this.cave.openHollow(this.cave.sealed[room]);
        this.tell('door', { ...this.cave.sealed[room].door, room });
    }

    /** Ores jump into the pack by themselves, as long as there is room. */
    take(thing, index) {
        if(this.room < FINDS[thing.ore].slots) return;
        this.gone.add(index);
        this.pack.push(Dive.item(thing.ore));
        this.tell('ore', thing);
    }

    openBag() {
        const fits = item => {
            if(!this.canHold(item.name)) return false;
            this.pack.push(item);
            return true;
        };
        const before = this.bag.pack.length;
        this.bag.pack = this.bag.pack.filter(item => !fits(item));
        if(this.bag.pack.length === before) return;
        this.tell('bag', this.bag);
        if(this.bag.pack.length === 0) this.bag = null;
    }
    //#endregion

    //#region [Pack]
    /** What lies in the pack keeps its own worth, because ice melts. */
    static item(name) {
        return { name, worth: FINDS[name].worth };
    }

    get slotsUsed() {
        return slotsOf([...this.pack.map(({ name }) => name), ...this.carriedNames]);
    }

    /** The trophies and the core on the way up: they fill slots beside the things of the pack. */
    get carriedNames() {
        return this.carried.map(({ treasure }) => treasure === 'core' ? 'core' : TREASURES[treasure].name);
    }

    get hasCore() {
        return this.carried.some(({ treasure }) => treasure === 'core');
    }

    /** A treasure counts as found from the moment you carry it; when you faint on the way up, it is lost again. */
    hasFound(treasure) {
        return this.museum.includes(treasure) || this.carried.some(one => one.treasure === treasure);
    }

    /** The lock of the core opens once every treasure of the cave is found. */
    get isCoreOpen() {
        return this.trophies.every(treasure => this.hasFound(treasure));
    }

    /** The treasures on the way up, each with what the camp will pay for it. */
    get prizes() {
        return this.carried.filter(({ treasure }) => treasure !== 'core').map(({ treasure }) => TREASURES[treasure]);
    }

    get room() {
        return this.valueOf('pack') - this.slotsUsed;
    }

    /** Is there room for one more thing, when those at these places are put down? */
    canHold(name, putDown = []) {
        const kept = this.pack.filter((none, place) => !putDown.includes(place)).map(item => item.name);
        return slotsOf([...kept, ...this.carriedNames, name]) <= this.valueOf('pack');
    }

    /** What the pack does to the body and the air. */
    get load() {
        const names = this.pack.map(({ name }) => name);
        return loadOf(this.hasCore ? [...names, 'core'] : names);
    }

    /** Everything close enough to pick up: things put down, then finds with a habit.
     *  Each is { item, laid } or { item, index }. */
    findsHere() {
        const { x, y } = this.diver.tile;
        const isNear = spot => Math.abs(spot.x - x) <= 1 && Math.abs(spot.y - y) <= 1;
        const laid = this.dropped.filter(isNear);
        const { things } = this.cave;
        const isFind = at => things[at].kind === 'find' && !this.gone.has(at);
        const finds = this.cave.thingsNear(x, y).filter(isFind);
        return [
            ...laid.map(one => ({ item: one.item, laid: one })),
            ...finds.map(index => ({ item: Dive.item(things[index].find), index }))
        ];
    }

    findHere() {
        return this.findsHere()[0] ?? null;
    }

    /** Picks up one of the things that lie here, and puts down first what stands at those places of the pack. */
    takeFind(putDown = [], here = this.findHere()) {
        if(!here) return false;
        const { name } = here.item;
        if(!this.canHold(name, putDown)) {
            this.tell('full', here);
            return false;
        }
        this.layDown(putDown);
        if(here.laid) this.dropped.splice(this.dropped.indexOf(here.laid), 1);
        else this.gone.add(here.index);
        this.pack.push(here.item);
        this.diver.load = this.load;
        this.tell('find', { name });
        return true;
    }

    /** The mole beside you, unless it is done for this dive. */
    moleHere() {
        const { x, y } = this.diver.tile;
        const { things } = this.cave;
        const isMole = at => things[at].kind === 'mole' && !this.traded.has(at);
        return this.cave.thingsNear(x, y).find(isMole) ?? null;
    }

    /** Swaps the one find for the other; false when there is nothing to swap. */
    trade(index = this.moleHere()) {
        const place = this.pack.findIndex(({ name }) => name === MOLE.wants);
        if(index === null || place < 0) return false;
        this.pack.splice(place, 1, Dive.item(MOLE.gives));
        this.traded.add(index);
        this.diver.load = this.load;
        this.tell('trade', { name: MOLE.gives });
        return true;
    }

    /** Puts a thing from the pack on the floor below: the way out when a load bars the way home. */
    putDown(...places) {
        const isDone = this.layDown(places);
        // without its lodestone iron may need more room than there is
        const lastIron = () => this.pack.findLastIndex(({ name }) => name === 'iron');
        while(this.room < 0 && lastIron() >= 0) this.layDown([lastIron()]);
        return isDone;
    }

    layDown(places) {
        const { x, y } = this.diver.tile;
        const items = places.map(place => this.pack[place]).filter(item => item !== undefined);
        for(const item of items) {
            this.pack.splice(this.pack.indexOf(item), 1);
            this.dropped.push({ x, y: this.cave.floorBelow(x, y), item });
            this.tell('putDown', { name: item.name });
        }
        this.diver.load = this.load;
        return items.length > 0;
    }
    //#endregion

    //#region [Ropes]
    /** Down from the edge in front of you, or up to a ledge above. On a rope of yours: take it along again. */
    useRope() {
        const line = this.lineHere();
        if(line) return this.unhang(line);
        if(this.ropes < 1) {
            this.tell('no');
            return false;
        }
        const spot = this.spotBelow() ?? this.spotAbove();
        if(!spot) {
            this.tell('no');
            return false;
        }
        this.ropes--;
        this.lines.push(spot);
        this.hang(spot);
        this.tell('hang', spot);
        return true;
    }

    hang({ x, top, bottom }) {
        for(let y = top; y <= bottom; y++) this.cave.climb.set(y * this.cave.width + x, 'rope');
    }

    lineHere() {
        const { x, y } = this.diver.tile;
        return this.lines.find(line => Math.abs(line.x - x) <= 1 && y >= line.top - 1 && y <= line.bottom + 1) ?? null;
    }

    unhang(line) {
        for(let y = line.top; y <= line.bottom; y++) this.cave.climb.delete(y * this.cave.width + line.x);
        this.lines.splice(this.lines.indexOf(line), 1);
        this.ropes++;
        this.tell('unhang', line);
        return true;
    }

    /** The drop beside you, on the side you look to first. */
    spotBelow() {
        if(!this.diver.isOnGround) return null;
        const { x, y } = this.diver.tile;
        for(const side of [this.diver.facing, -this.diver.facing]) {
            for(const far of [1, 2]) {
                const column = x + side * far;
                if(this.cave.isSolid(column, y)) break;
                if(this.cave.isSolid(column, y + 1)) continue;
                let bottom = y;
                while(bottom - y < ROPE.down && !this.cave.isSolid(column, bottom + 1)) bottom++;
                if(bottom - y < 3 || this.cave.climbAt(column, y + 1)) break;
                return { x: column, top: y, bottom };
            }
        }
        return null;
    }

    /** A ledge above: the hook needs rock beside a free column. */
    spotAbove() {
        const { x, y } = this.diver.tile;
        for(const column of [x, x + this.diver.facing, x - this.diver.facing]) {
            if(this.cave.isSolid(column, y) || this.cave.climbAt(column, y)) continue;
            let ledge = null;
            for(let top = y - 1; top >= y - ROPE.up && !this.cave.isSolid(column, top); top--) {
                const hasLedge = [-1, 1].some(side => {
                    return this.cave.isSolid(column + side, top + 1) && !this.cave.isSolid(column + side, top) && !this.cave.isSolid(column + side, top - 1);
                });
                if(hasLedge && y - top > MOVES.up) ledge = top;
            }
            if(ledge !== null) return { x: column, top: ledge, bottom: this.cave.floorBelow(column, y) };
        }
        return null;
    }
    //#endregion

    //#region [Camp]
    /** The treasures you bring up go on the shelf, and the camp pays for them. */
    shelve() {
        for(const { treasure } of this.carried) {
            if(treasure === 'core') {
                this.winWithCore();
                continue;
            }
            const { value } = TREASURES[treasure];
            this.museum.push(treasure);
            this.pay(value);
            this.tell('shelve', { treasure, earned: value });
        }
        this.carried = [];
    }

    winWithCore() {
        this.hasWon = true;
        this.result = this.result ?? 'won';
        this.tell('core', { dives: this.dives });
    }

    pay(coins) {
        this.coins += coins;
        this.earned += coins;
    }

    stationX(name) {
        return this.home.x + STATIONS[name].at;
    }

    /** The part of the camp you stand at, if it is there yet. */
    stationHere() {
        if(this.depth !== 0) return null;
        const x = this.diver.x / CELL;
        for(const name of Object.keys(STATIONS)) {
            const aside = x - (this.stationX(name) + 0.5);
            const { left, right } = STATIONS[name].reach ?? STATION_REACH;
            const isNear = aside > -left && aside < right;
            if(isNear && STATIONS[name].isOpen(this)) return name;
        }
        return null;
    }

    get isAtShop() {
        return this.stationHere() === 'shop';
    }

    buyRope() {
        if(this.coins < ROPE.price) {
            this.tell('no');
            return false;
        }
        this.coins -= ROPE.price;
        this.ropes++;
        this.tell('buyRope', { price: ROPE.price });
        return true;
    }

    /** Sells everything in the pack. */
    sell() {
        return this.sellItems(this.pack.splice(0));
    }

    sellItems(items) {
        const earned = Math.round(worthOf(items));
        if(items.length > 0) this.diver.load = this.load;
        if(earned === 0) return 0;
        this.pay(earned);
        this.tell('sell', { earned });
        return earned;
    }

    /** Every kind in the pack: { name, count, worth, choice, isWanted }. */
    kindsInPack() {
        const names = [...new Set(this.pack.map(({ name }) => name))];
        const wanted = this.wanted();
        return names.map(name => {
            const items = this.pack.filter(item => item.name === name);
            const worth = Math.round(worthOf(items));
            return { name, count: items.length, worth, choice: this.choiceOf(name), isWanted: wanted.has(name) };
        });
    }

    /** What was done with this kind the last time; at first, what the next equipment asks for is kept. */
    choiceOf(name) {
        return this.house.habits[name] ?? (this.wanted().has(name) ? 'keep' : 'sell');
    }

    /** choice: 'sell' or 'keep' */
    setChoice(name, choice) {
        this.house.habits[name] = choice;
    }

    /** Empties the pack at the camp, every kind by its choice. Returns the coins. */
    unload() {
        const items = this.pack.splice(0);
        const isKept = ({ name }) => this.choiceOf(name) === 'keep';
        const kept = items.filter(isKept);
        this.house.keep(kept);
        if(kept.length > 0) this.tell('keep', { count: kept.length });
        return this.sellItems(items.filter(item => !kept.includes(item)));
    }

    /** Sells some of what lies in the house, for the price it always had. */
    sellKept(name, count) {
        return this.sellItems(this.house.take(name, count));
    }

    /** Things the next steps of all equipment ask for and that are not in the house yet: name -> how many. */
    wanted() {
        const missing = new Map();
        for(const name of Object.keys(GEAR)) {
            for(const [thing, count] of Object.entries(this.stepOf(name)?.needs ?? {})) {
                const left = count - this.house.countOf(thing);
                if(left > 0) missing.set(thing, Math.max(left, missing.get(thing) ?? 0));
            }
        }
        return missing;
    }

    /** { coins, needs } of the next step of a piece of equipment, or null. */
    stepOf(name) {
        return Gear.nextStep(this.gear, name);
    }

    priceOf(name) {
        return this.stepOf(name)?.coins ?? null;
    }

    /** What the next step asks for: [{ name, has, count }]. The pack counts as well as the house. */
    needsOf(name) {
        return Object.entries(this.stepOf(name)?.needs ?? {}).map(([thing, count]) => {
            const inPack = this.pack.filter(item => item.name === thing).length;
            return { name: thing, has: this.house.countOf(thing) + inPack, count };
        });
    }

    canBuy(name) {
        const price = this.priceOf(name);
        return price !== null && price <= this.coins && this.needsOf(name).every(({ has, count }) => has >= count);
    }

    buy(name) {
        if(!this.canBuy(name)) return false;
        const { coins, needs } = this.stepOf(name);
        this.coins -= coins;
        for(const [thing, count] of Object.entries(needs)) this.useUp(thing, count);
        this.gear[name]++;
        this.diver.boots = this.valueOf('boots');
        this.rest();
        this.tell('buy', { name });
        return true;
    }

    /** Everything the shop and the house can change, to give back what was bought. */
    keepReceipt() {
        const { coins, earned, ropes, gear, pack, house } = this;
        const copyOf = items => items.map(item => ({ ...item }));
        const { kept, habits } = house;
        return { coins, earned, ropes, gear: { ...gear }, pack: copyOf(pack), kept: copyOf(kept), habits: { ...habits } };
    }

    giveBack({ kept, habits, gear, pack, ...purse }) {
        Object.assign(this, purse, { gear: { ...gear }, pack: pack.map(item => ({ ...item })) });
        this.house = new House({ kept: kept.map(item => ({ ...item })), habits: { ...habits } });
        this.diver.boots = this.valueOf('boots');
        this.diver.load = this.load;
        this.rest();
    }

    /** From the house first, the rest from the pack. */
    useUp(name, count) {
        const taken = this.house.take(name, count).length;
        for(let left = count - taken; left > 0; left--) {
            this.pack.splice(this.pack.findIndex(item => item.name === name), 1);
        }
        this.diver.load = this.load;
    }

    /** Is there any fire in a layer? A few caves have a layer without one. */
    hasFireIn(layer) {
        return this.cave.things.some(({ kind, y }) => kind === 'camp' && Cave.layerIndexAt(y) === layer);
    }

    /** Layers with a fire that was lit, as indexes, the deepest first. */
    get litLayers() {
        const layers = [...this.lit].map(index => Cave.layerIndexAt(this.cave.things[index].y));
        return [...new Set(layers)].sort((a, b) => b - a);
    }

    /** Layers the lift goes to, the deepest first. */
    get landings() {
        return this.gear.lift > 0 ? this.litLayers : [];
    }

    /** The deepest fire of a layer that was lit, or null. */
    litFireIn(layer) {
        const fires = [...this.lit].map(index => this.cave.things[index]);
        const inLayer = fires.filter(({ y }) => Cave.layerIndexAt(y) === layer);
        return inLayer.sort((a, b) => b.y - a.y)[0] ?? null;
    }

    /** Down to the deepest fire that was lit in a layer; there is no ride up. */
    rideDown(layer = this.landings[0]) {
        if(this.depth > 0 || !this.landings.includes(layer)) return false;
        this.putDiver(this.litFireIn(layer));
        this.diver.load = this.load;
        this.tell('ride', { layer });
        return true;
    }
    //#endregion

    //#region [Saving]
    toSave() {
        const { gear, coins, ropes, pack, lines, bag, hearts, air, hasWon, deepest, camp, layersSeen } = this;
        const { carried, museum, earned, dropped, dives, isUnder, result, hurts } = this;
        const runs = [];                         // how long seen and unseen take turns
        let last = 0;
        let count = 0;
        for(const cell of this.seen) {
            if(cell !== last) {
                runs.push(count);
                count = 0;
                last = cell;
            }
            count++;
        }
        const at = this.diver.state === 'stand' ? this.diver.tile : camp ?? this.home;
        return {
            seed: this.cave.seed, content: this.cave.content, gear, coins, ropes, pack, lines, bag, hearts, air, hasWon, deepest, camp, runs, at,
            layersSeen, carried, museum, earned, dropped, dives, isUnder, result, hurts,
            lit: [...this.lit], gone: [...this.gone], given: [...this.given],
            traded: [...this.traded], healed: [...this.healed], openRooms: [...this.openRooms],
            house: this.house.toSave(), hazards: this.hazards.toSave()
        };
    }

    /** A save of an older kind of cave cannot go on: its seed gives a new cave. */
    static unpack({ content, seed, ...saved }, cave) {
        const dive = new Dive(seed, cave);
        if(content === CONTENT) dive.goOn(saved);
        return dive;
    }

    goOn({ runs, at, lit, gone, given, traded, healed, openRooms, house, hazards, gear, ...rest }) {
        Object.assign(this, rest, {
            gear: Gear.from(gear),
            lit: new Set(lit),
            gone: new Set(gone),
            given: new Map(given),
            traded: new Set(traded),
            healed: new Set(healed),
            openRooms: new Set(openRooms),
            house: new House(house)
        });
        let cell = 0;
        let value = 0;
        for(const run of runs) {
            this.seen.fill(value, cell, cell + run);
            cell += run;
            value = 1 - value;
        }
        this.seen.fill(value, cell);
        if(this.dives > 0) this.cave.moveMoles(this.dives);
        for(const room of this.openRooms) this.cave.openHollow(this.cave.sealed[room]);
        for(const line of this.lines) this.hang(line);
        this.putDiver(at);
        this.hazards = new Hazards(this, hazards);
        this.diver.load = this.load;
    }
    //#endregion
}

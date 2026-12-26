/** The dangers while somebody dives: their time, what sets them off, and what they do to the body. No drawing here. */

const SAFE_TIME = 1;             // s after a heart is lost in which nothing hurts
const DROP = { gravity: 430, most: 300, stone: 8, icicle: 4 };       // how things fall; pixels wide
const PRICKLE = 5;               // pixels thorns and embers stand out of the floor
const WIND = { side: 62, lift: 95, down: 30, pull: 700 };             // pixels a second, and how fast the body gives in
const FIN_HOLD = 1.2;            // how much more fins help against a whirl than for swimming

class Hazards {
    constructor(dive, { time = 0, spent = [], broken = [], helmet = 0 } = {}) {
        this.dive = dive;
        this.time = time;
        this.spent = new Set(spent);         // stones and icicles that fell in this dive, as places in cave.dangers
        this.falling = new Map();            // place in cave.dangers -> when it began to tremble
        this.cracks = new Map();             // column of a floor, as its top cell -> when somebody stepped on it
        this.broken = new Set(broken);       // columns that are gone
        this.helmet = helmet;                // stones the helmet took in this dive
        this.safeFor = 0;
        this.firm = null;                    // where the feet last stood well: { x, y } in pixels
        this.isBlown = false;                // did wind push the body since it left the ground?
        this.near = this.indexDangers();
        for(const cell of this.broken) this.breakColumn(cell);
    }

    get cave() {
        return this.dive.cave;
    }

    //#region [Time]
    /** calm, warn or blow, for vents and gusts. */
    static phaseOf({ kind, offset }, time) {
        const { calm, warn, blow } = DANGERS[kind];
        const at = (time + offset * (calm + warn + blow)) % (calm + warn + blow);
        if(at < calm) return 'calm';
        return at < calm + warn ? 'warn' : 'blow';
    }

    phaseOf(danger) {
        return Hazards.phaseOf(danger, this.time);
    }

    /** Pixels a stone fell after that many seconds. */
    static fallen(seconds) {
        const speedUp = DROP.most / DROP.gravity;
        if(seconds < speedUp) return DROP.gravity * seconds * seconds / 2;
        return DROP.gravity * speedUp * speedUp / 2 + (seconds - speedUp) * DROP.most;
    }

    /** What a danger looks like now, for the picture: { phase, part } with part from 0 to 1 of that phase.
     *  stone, icicle: hang, tremble, fall (with `top`, the pixel row of its upper end), gone.
     *  vent, gust: calm, warn, blow. floor: columns from the left, each whole, crack or gone. Others: still. */
    lookOf(index) {
        const danger = this.cave.dangers[index];
        switch(danger.kind) {
            case 'stone':
            case 'icicle': return this.lookOfStone(danger, index);
            case 'vent':
            case 'gust': return this.lookOfTurns(danger);
            case 'floor': return { phase: 'columns', columns: this.lookOfFloor(danger) };
            default: return { phase: 'still', part: 0 };
        }
    }

    lookOfStone({ kind, y }, index) {
        if(this.spent.has(index)) return { phase: 'gone', part: 1 };
        if(!this.falling.has(index)) return { phase: 'hang', part: 0, top: y * CELL };
        const { warn } = DANGERS[kind];
        const seconds = this.time - this.falling.get(index);
        if(seconds < warn) return { phase: 'tremble', part: seconds / warn, top: y * CELL };
        return { phase: 'fall', part: 0, top: y * CELL + Hazards.fallen(seconds - warn) };
    }

    lookOfTurns({ kind, offset }) {
        const { calm, warn, blow } = DANGERS[kind];
        const at = (this.time + offset * (calm + warn + blow)) % (calm + warn + blow);
        if(at < calm) return { phase: 'calm', part: at / calm };
        if(at < calm + warn) return { phase: 'warn', part: (at - calm) / warn };
        return { phase: 'blow', part: (at - calm - warn) / blow };
    }

    lookOfFloor({ x, y, width }) {
        return Array.from({ length: width }, (none, at) => {
            const cell = y * this.cave.width + x + at;
            if(this.broken.has(cell)) return { phase: 'gone', part: 1 };
            if(!this.cracks.has(cell)) return { phase: 'whole', part: 0 };
            return { phase: 'crack', part: (this.time - this.cracks.get(cell)) / DANGERS.floor.warn };
        });
    }

    /** A new dive: stones hang again and floors are whole. What lies in a hollow comes up to the floor. */
    reset() {
        for(const { kind, x, y, width, hollow } of this.cave.dangers) {
            if(kind !== 'floor') continue;
            const { bag, dropped } = this.dive;
            for(const thing of [bag, ...dropped]) {
                const isInside = thing && thing.x >= x && thing.x < x + width && thing.y > y && thing.y <= y + PIT.deep;
                if(isInside) thing.y = y;
            }
            this.cave.closeHollow(hollow);
        }
        this.spent.clear();
        this.falling.clear();
        this.cracks.clear();
        this.broken.clear();
        this.helmet = 0;
    }
    //#endregion

    //#region [Around]
    /** Row -> dangers that can matter to somebody there. */
    indexDangers() {
        const near = new Map();
        this.cave.dangers.forEach((danger, index) => {
            if(danger.height === 0) return;
            const deep = danger.hollow ? PIT.deep : 0;
            for(let row = danger.y - 3; row <= danger.y + danger.height + deep + 2; row++) {
                if(!near.has(row)) near.set(row, []);
                near.get(row).push({ danger, index });
            }
        });
        return near;
    }

    /** The dangers within so many tiles of the body. */
    around(reach) {
        const { x, y } = this.dive.diver.tile;
        const row = this.near.get(y) ?? [];
        return row.filter(({ danger }) => x >= danger.x - reach && x < danger.x + danger.width + reach);
    }

    /** Does the body touch a box of pixels? */
    touches(left, top, right, bottom) {
        const { x, y } = this.dive.diver;
        const half = BODY.width / 2;
        return x + half > left && x - half < right && y > top && y - BODY.height < bottom;
    }
    //#endregion

    //#region [Before the body moves]
    /** Wind, whirls and ice under the feet: what the body has to work against in the next moment. */
    push() {
        const { diver, cave } = this.dive;
        const { x, y } = diver.tile;
        const layer = Cave.layerAt(y);
        const hold = this.dive.valueOf('boots') / GEAR.boots.values.at(-1);
        const grip = layer.grip ?? 1;
        diver.grip = grip + (1 - grip) * hold * 0.7;
        diver.fins = this.dive.valueOf('fins');
        diver.wind = 0;
        diver.isLifted = diver.load.rides && cave.rising[y * cave.width + x] === 1;
        diver.pull = 0;
        for(const { danger } of this.around(0)) this.pushBy(danger, diver);
    }

    pushBy(danger, diver) {
        const { x, y } = diver.tile;
        if(!DangerPlacer.covers(danger, x, y)) return;
        if(danger.kind === 'gust' && diver.load.rides && this.phaseOf(danger) === 'blow') {
            diver.wind = danger.side * WIND.side;
            if(diver.state === 'air') this.isBlown = true;
        }
        const isPulled = danger.kind === 'whirl' && !diver.load.floats;
        if(isPulled) diver.pull = DANGERS.whirl.pull * Math.max(0, 1 - diver.fins * FIN_HOLD);
    }
    //#endregion

    //#region [After the body moved]
    update(dt) {
        const { dive } = this;
        this.time += dt;
        this.safeFor = Math.max(0, this.safeFor - dt);
        this.markFirm();
        for(const { danger, index } of this.around(DANGERS.stone.reach)) this.meet(danger, index);
        for(const [index, since] of this.falling) this.dropStone(index, since);
        for(const [cell, since] of this.cracks) {
            if(this.time - since >= DANGERS.floor.warn) this.collapse(cell);
        }
        if(dive.diver.state !== 'air') this.isBlown = false;
    }

    meet(danger, index) {
        const { kind } = danger;
        if(kind === 'stone' || kind === 'icicle') this.loosen(danger, index);
        else if(kind === 'floor') this.crack(danger);
        else if(kind === 'vent') this.scald(danger);
        else if(kind === 'whirl') this.swallow(danger);
        else if(kind === 'thorns' || kind === 'embers') this.prick(danger);
    }

    /** Remembers where embers throw you back to: a floor that is not theirs and does not break. */
    markFirm() {
        const { diver } = this.dive;
        if(diver.state !== 'stand' || !diver.isOnGround) return;
        const { x, y } = diver.tile;
        const isClear = this.around(1).every(({ danger }) => {
            return !['embers', 'thorns', 'floor'].includes(danger.kind) || Math.abs(danger.y - y) > 1;
        });
        if(isClear && this.cave.isPlace(x, y)) this.firm = { x: diver.x, y: diver.y };
    }

    /** A stone trembles when somebody comes near under it. */
    loosen(danger, index) {
        if(this.spent.has(index) || this.falling.has(index)) return;
        const { diver } = this.dive;
        const { x, y } = diver.tile;
        const isNear = Math.abs(danger.x - x) <= DANGERS[danger.kind].reach;
        if(!isNear || y < danger.y || Math.abs(danger.at.y - y) > 2) return;
        this.falling.set(index, this.time);
        this.dive.tell('tremble', { x: danger.x, y: danger.y, kind: danger.kind });
    }

    dropStone(index, since) {
        const danger = this.cave.dangers[index];
        const { kind, x, y, height } = danger;
        const seconds = this.time - since - DANGERS[kind].warn;
        if(seconds < 0) return;
        const top = y * CELL + Hazards.fallen(seconds);
        const floor = (y + height) * CELL;
        const middle = (x + 0.5) * CELL;
        const half = DROP[kind] / 2;
        const isHit = this.touches(middle - half, top, middle + half, Math.min(floor, top + CELL));
        if(isHit) this.strike(kind);
        if(!isHit && top + CELL < floor) return;
        this.falling.delete(index);
        this.spent.add(index);
        this.dive.tell('crash', { x, y: danger.at.y, kind });
    }

    /** Every column of a thin floor breaks on its own, a moment after somebody stood on it. */
    crack({ x, y, width }) {
        const { diver } = this.dive;
        const spot = diver.tile;
        const isOn = spot.y === y && spot.x >= x && spot.x < x + width && diver.isOnGround;
        const cell = y * this.cave.width + spot.x;
        if(!isOn || this.broken.has(cell) || this.cracks.has(cell)) return;
        this.cracks.set(cell, this.time);
        this.dive.tell('crack', { x: spot.x, y });
    }

    collapse(cell) {
        const { diver } = this.dive;
        const { width } = this.cave;
        const x = cell % width;
        const y = Math.floor(cell / width);
        const isOn = diver.tile.x === x && diver.tile.y === y && diver.isOnGround;
        this.cracks.delete(cell);
        this.broken.add(cell);
        this.breakColumn(cell);
        this.dive.tell('collapse', { x, y });
        if(isOn) this.strike('floor');
    }

    breakColumn(cell) {
        for(let down = 1; down <= PIT.deep; down++) this.cave.cells[cell + down * this.cave.width] = AIR;
    }

    scald(danger) {
        if(this.phaseOf(danger) !== 'blow') return;
        const { x, y, height } = danger;
        if(this.touches(x * CELL + 1, y * CELL, (x + 1) * CELL - 1, (y + height) * CELL)) this.strike('vent');
    }

    /** The eye of a whirl is at the lake floor. */
    swallow({ x, y, height }) {
        if(this.dive.diver.load.floats) return;
        const floor = (y + height) * CELL;
        if(this.touches((x + 1) * CELL, floor - PRICKLE, (x + 2) * CELL, floor)) this.strike('whirl');
    }

    prick({ kind, x, y, width }) {
        const floor = (y + 1) * CELL;
        if(!this.touches(x * CELL + 1, floor - PRICKLE, (x + width) * CELL - 1, floor)) return;
        if(this.strike(kind) && kind === 'embers') this.throwBack();
    }

    throwBack() {
        const { dive } = this;
        dive.lose(({ name }) => FINDS[name].habit?.melts !== undefined, 'melted');
        if(!this.firm) return;
        const { diver } = dive;
        Object.assign(diver, { x: this.firm.x, y: this.firm.y, vx: 0, vy: 0, state: 'stand' });
        diver.fallFrom = diver.y;
        diver.footing = diver.y;
    }

    /** One heart, then a moment of peace. The helmet takes the first stones; a stone breaks glass. */
    strike(kind) {
        if(this.safeFor > 0) return false;
        this.safeFor = SAFE_TIME;
        const isFalling = kind === 'stone' || kind === 'icicle';
        if(isFalling && this.helmet < this.dive.valueOf('helmet')) {
            this.helmet++;
            this.dive.tell('helmet', { left: this.dive.valueOf('helmet') - this.helmet });
            return false;
        }
        if(isFalling) this.dive.lose(({ name }) => FINDS[name].habit?.breaksAt !== undefined, 'broken');
        this.dive.hurt(1, kind);
        return true;
    }
    //#endregion

    toSave() {
        const { time, helmet } = this;
        return { time, helmet, spent: [...this.spent], broken: [...this.broken] };
    }
}

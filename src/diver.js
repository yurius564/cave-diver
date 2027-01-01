/** The body: walking, jumping, rolling, climbing, hanging, swimming and falling. In pixels and seconds, 8 pixels a tile. */

const CELL = 8;
const BODY = { width: 6, height: 8 };
const PACE = {
    walk: 74, run: 900, gravity: 430, fall: 300, jump: 158, cut: 0.45,
    climb: 52, swim: 56, float: 26, waterDrag: 5, leap: 168,
    still: 4,                                          // pixels a second that count as standing still
    lowJump: 134.8, lowLeap: 134, sink: 60, hop: 100,     // with a slab; with iron: down, and up from a lake floor
    camp: { walk: 0.65, jump: 0.79 }                    // parts of it on the grass, where everything is close together
};
const GRACE = { edge: 0.09, press: 0.12 };       // s: a jump just after the edge, or just before landing
const FALL = { safe: 7, perHeart: 3, soft: 3 };   // tiles: no harm up to safe; soft = water this deep takes it all

class Diver {
    constructor(cave, x, y) {
        this.cave = cave;
        this.x = x;                // middle of the feet
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.facing = 1;
        this.state = 'stand';      // stand, air, climb, swim
        this.sinceGround = 0;
        this.sincePress = 9;
        this.fallFrom = y;
        this.footing = y;          // where the feet last held on to something
        this.isMoving = false;     // did the last moment change where the body is?
        this.load = MOVES;         // what the pack does to the body (`loadOf`)
        this.boots = 0;            // a level more: softer landings and higher jumps
        this.grip = 1;             // how well the feet hold: less on ice
        this.fins = 0;             // the part it swims faster
        this.wind = 0;             // pixels a second to the side, in the air only
        this.isLifted = false;     // in wind that blows up
        this.jumpedOff = null;     // the column of the climb it jumped off, until it may be taken again
        this.isLettingGo = false;  // dropped off a climb: down takes none until it was let go once
        this.pull = 0;             // pixels a second a whirl pulls down
        this.chain = new JumpChain();
        this.roll = new Roll();
        this.events = [];
    }

    //#region [Around]
    get tile() {
        return { x: Math.floor(this.x / CELL), y: Math.floor((this.y - 1) / CELL) };
    }

    /** On the grass around the mine mouth or over it, not in the cave. */
    get isAtCamp() {
        const { mouth } = this.cave;
        return mouth !== undefined && this.y <= (mouth.y + 1) * CELL;
    }

    get walkPace() {
        return this.isAtCamp ? PACE.walk * PACE.camp.walk : PACE.walk;
    }

    /** Does a body with its feet there touch rock? */
    isBlocked(x, y) {
        const left = Math.floor((x - BODY.width / 2) / CELL);
        const right = Math.floor((x + BODY.width / 2 - 0.01) / CELL);
        const top = Math.floor((y - BODY.height) / CELL);
        const bottom = Math.floor((y - 0.01) / CELL);
        for(let row = top; row <= bottom; row++) for(let column = left; column <= right; column++) if(this.cave.isSolid(column, row)) return true;
        return false;
    }

    get isOnGround() {
        if(this.vy < 0) return false;
        return this.isBlocked(this.x, this.y + 1) || this.isOnClimbTop(this.x, this.y);
    }

    /** The top of a ladder or rope holds the feet like a floor, level with the ledge beside it. */
    isOnClimbTop(x, y) {
        const level = Math.round(y / CELL);
        if(Math.abs(y - level * CELL) > 0.01) return false;
        return this.climbTopsUnder(x).includes(level);
    }

    /** Feet levels, in rows, of the climb tops under the body. */
    climbTopsUnder(x) {
        const left = Math.floor((x - BODY.width / 2) / CELL);
        const right = Math.floor((x + BODY.width / 2 - 0.01) / CELL);
        const levels = [];
        for(let column = left; column <= right; column++) {
            const level = this.climbTopOf(column);
            if(level !== null) levels.push(level);
        }
        return levels;
    }

    /** The row under the topmost cell of the climb in this column near the body, or null. */
    climbTopOf(column) {
        const feet = Math.round(this.y / CELL);
        for(let row = feet - 1; row <= feet; row++) {
            const isTop = this.cave.climbAt(column, row) && !this.cave.climbAt(column, row - 1);
            const goesOn = this.cave.climbAt(column, row + 1);
            if(isTop && goesOn) return row + 1;
        }
        return null;
    }

    /** The chest is under water. */
    get isInWater() {
        return this.cave.isWater(Math.floor(this.x / CELL), Math.floor((this.y - BODY.height * 0.45) / CELL));
    }

    get isHeadInWater() {
        return this.cave.isWater(Math.floor(this.x / CELL), Math.floor((this.y - BODY.height + 1) / CELL));
    }

    /** The ladder or rope the body can hold: { kind, x } with the middle of it. */
    holdAt(offset = 0, reach = 3) {
        const row = Math.floor((this.y - 5 + offset) / CELL);
        for(const dx of [0, -reach, reach]) {
            const column = Math.floor((this.x + dx) / CELL);
            const kind = this.cave.climbAt(column, row);
            if(kind) return { kind, x: (column + 0.5) * CELL };
        }
        return null;
    }
    //#endregion

    //#region [Moving]
    /** keys: { x: -1..1, y: -1..1, jump: held, pressed: jump just went down, isFlat: a thumb that points more to the
     *  side than up or down } */
    update(dt, keys) {
        const before = { x: this.x, y: this.y };
        this.sincePress = keys.pressed ? 0 : this.sincePress + dt;
        this.countMoves(dt);
        if(keys.x !== 0 && !this.roll.isOn) this.facing = keys.x;
        if(this.state !== 'climb' && this.wantsHold(keys) && this.grab(keys)) this.state = 'climb';
        if(this.state === 'climb') this.climbOn(dt, keys);
        else if(this.isInWater) this.swimOn(dt, keys);
        else this.walkOn(dt, keys);
        if(this.state !== 'air') this.footing = this.y;
        const way = Math.abs(this.x - before.x) + Math.abs(this.y - before.y);
        this.isMoving = way > PACE.still * dt;
    }

    countMoves(dt) {
        this.chain.update(this.state !== 'air', dt);
        this.roll.update(dt);
        if(this.state !== 'stand') this.roll.stop();
    }

    get isLow() {
        return this.load.up < MOVES.up;
    }

    /** The speed up of a jump, the same from the ground and from a climb. */
    get push() {
        const push = this.isLow ? PACE.lowJump : PACE.jump * (1 + this.boots * 0.06);
        return this.isAtCamp ? push * PACE.camp.jump : push;
    }

    /** Off the ground: in rhythm every jump is higher, with a slab only a little. */
    jump() {
        const factor = this.chain.jump(Math.abs(this.vx) / this.walkPace, this.isLow);
        this.vy = -this.push * factor;
        this.sincePress = 9;
        this.sinceGround = 9;
        this.roll.stop();
        this.events.push({ type: 'jump', step: this.chain.step });
    }

    /** tiles: from the highest place; drop: from where the feet last held on. A jump on level ground is not hard. */
    isHardLanding(tiles, drop) {
        return drop >= this.roll.least - 0.05 || this.harmOf(tiles) > 0;
    }

    /** Up and down take a ladder or rope, nothing else does. */
    wantsHold(keys) {
        const isFalling = this.vy >= 0;
        if(keys.y === 0 || isFalling) this.jumpedOff = null;
        if(keys.y <= 0) this.isLettingGo = false;
        if(keys.y === 0 || keys.isFlat) return false;
        return !this.isLettingGo;
    }

    grab({ y }) {
        // from the ground down takes the ladder under the feet, or one a step aside; else it is the one beside the chest
        const isFromTop = y > 0 && this.isOnGround;
        const hold = isFromTop ? this.holdAt(8) ?? this.holdAt(8, 7) : this.holdAt(0);
        if(!hold || this.isBlocked(hold.x, this.y)) return false;
        // from above the top, the body lands on it first: holding on to nothing froze it in the air
        const column = Math.floor(hold.x / CELL);
        const chest = Math.floor((this.y - 5) / CELL);
        if(!this.cave.climbAt(column, chest)) return false;
        if(!isFromTop && column === this.jumpedOff) return false;
        if(y < 0 && this.y <= this.topOf(column, chest)) return false;
        if(isFromTop && !this.cave.climbAt(Math.floor(hold.x / CELL), Math.floor(this.y / CELL))) return false;
        this.hold = hold;
        this.x = hold.x;
        this.vx = 0;
        this.vy = 0;
        this.fallFrom = this.y;
        return true;
    }

    climbOn(dt, keys) {
        const hold = this.holdAt();
        if(!hold) {
            this.state = 'air';
            return;
        }
        this.hold = hold;
        this.fallFrom = this.y;
        this.sinceGround = 0;
        const y = keys.isFlat ? 0 : keys.y;
        if(this.sincePress < GRACE.press) {
            this.jumpOff({ x: keys.x, y });
            return;
        }
        const dy = y * PACE.climb * dt;
        if(y < 0) this.climbUp(dy);
        else if(dy !== 0) this.slideY(dy);
        // feet on the floor: it stands there and lets go
        if(y >= 0 && this.isBlocked(this.x, this.y + 1)) {
            this.state = 'stand';
            return;
        }
        // sideways off the ladder, where there is ground or room
        if(keys.x !== 0 && y === 0) this.leaveAside(keys, dt);
    }

    /** A jump as from the ground; straight down only lets go. */
    jumpOff({ x, y }) {
        const isDrop = y > 0 && x === 0;
        this.sincePress = 9;
        this.sinceGround = 9;
        this.state = 'air';
        this.jumpedOff = Math.floor(this.hold.x / CELL);
        this.isLettingGo = isDrop;
        this.vx = x * this.walkPace;
        this.vy = isDrop ? 0 : -this.push;
        this.events.push({ type: 'jump' });
    }

    /** Where the feet are on top of a climb that has this cell. */
    topOf(column, row) {
        let top = row;
        while(this.cave.climbAt(column, top - 1)) top--;
        return (top + 1) * CELL;
    }

    /** Up the climb; at its top the body stands on it, level with the ledge beside. */
    climbUp(dy) {
        const level = this.topOf(Math.floor(this.x / CELL), Math.floor((this.y - 5) / CELL));
        if(this.y + dy > level) {
            this.slideY(dy);
            return;
        }
        if(this.isBlocked(this.x, level)) return;
        this.y = level;
        this.vy = 0;
        this.state = 'stand';
        this.fallFrom = level;
    }

    leaveAside(keys, dt) {
        const before = this.x;
        // a ledge a few pixels higher than the feet: step up onto it
        const ledge = Math.floor(this.y / CELL) * CELL;
        const isSnag = this.y - ledge < 3 && this.isBlocked(this.x + keys.x, this.y);
        if(isSnag && !this.isBlocked(this.x + keys.x, ledge)) this.y = ledge;
        this.slideX(keys.x * PACE.walk * 0.7 * dt);
        if(this.x !== before && !this.holdAt()) this.state = 'air';
    }

    walkOn(dt, keys) {
        const wasOnGround = this.isOnGround;
        this.sinceGround = wasOnGround ? 0 : this.sinceGround + dt;
        const goal = keys.x * this.walkPace + (wasOnGround ? 0 : this.wind);
        const pull = PACE.run * dt * (wasOnGround ? this.grip : 0.6);
        if(this.roll.isOn) this.vx = this.roll.speed;
        else this.vx += Math.max(-pull, Math.min(pull, goal - this.vx));
        const isPressed = this.sincePress < GRACE.press;
        const isByGround = this.sinceGround < GRACE.edge;
        if(isPressed && isByGround && this.roll.isLeavable) this.jump();
        // letting go early makes a small jump
        if(this.vy < 0 && !keys.jump) this.vy += PACE.gravity * PACE.cut * dt * 2;
        if(this.isLifted && !wasOnGround) this.riseBy(dt, keys);
        else this.vy = Math.min(PACE.fall, this.vy + PACE.gravity * dt);
        this.slideX(this.vx * dt);
        if(this.vy < 0) this.fallFrom = this.y;
        const speed = this.vy;
        this.slideY(this.vy * dt);
        if(this.isInWater && speed > 0) this.splash();
        else if(this.isOnGround) this.land(wasOnGround);
        else this.state = 'air';
        this.fallFrom = Math.min(this.fallFrom, this.y);
    }

    /** The wind carries the body up; down lets it sink slowly. It never lands hard from there. */
    riseBy(dt, keys) {
        const goal = keys.y > 0 ? WIND.down : -WIND.lift;
        const most = WIND.pull * dt;
        this.vy += Math.max(-most, Math.min(most, goal - this.vy));
        this.fallFrom = this.y;
        this.footing = this.y;
    }

    swimOn(dt, keys) {
        if(this.state !== 'swim') this.state = 'swim';
        const drag = Math.max(0, 1 - PACE.waterDrag * dt);
        const isUp = keys.jump || keys.y < 0;
        const canPush = !this.load.sinks || this.isOnGround;
        this.vx = this.vx * drag + keys.x * PACE.swim * (1 + this.fins) * (1 - drag);
        this.vy = this.vy * drag + (this.swimGoal(keys, isUp) + this.pull) * (1 - drag);
        if(this.load.sinks && canPush && isUp) this.vy = -PACE.hop;
        // at the surface you float; a push up leaps out of the water
        if(!this.isHeadInWater && canPush) {
            if(!isUp && keys.y <= 0) this.vy = Math.max(0, this.vy);
            if(keys.jump) {
                this.vy = this.isLow ? -PACE.lowLeap : -PACE.leap;
                this.sincePress = 9;
                this.events.push({ type: 'jump' });
            }
        }
        this.slideX(this.vx * dt);
        this.slideY(this.vy * dt);
        this.fallFrom = this.y;
        this.sinceGround = 9;
        if(!this.isInWater) this.state = 'air';
    }

    /** The speed up or down the water settles at. Iron always sinks, cork always rises. */
    swimGoal(keys, isUp) {
        if(this.load.sinks) return PACE.sink;
        const pace = PACE.swim * (1 + this.fins);
        if(isUp || this.load.floats) return -pace;
        return keys.y > 0 ? pace : -PACE.float;
    }

    slideX(distance) {
        const step = Math.sign(distance);
        for(let left = Math.abs(distance); left > 0; left -= 1) {
            const part = Math.min(1, left) * step;
            if(!this.isBlocked(this.x + part, this.y)) {
                this.x += part;
                continue;
            }
            this.vx = 0;
            return;
        }
    }

    slideY(distance) {
        const step = Math.sign(distance);
        for(let left = Math.abs(distance); left > 0; left -= 1) {
            const part = Math.min(1, left) * step;
            if(step > 0 && this.state !== 'climb' && this.landsOnClimbTop(part)) {
                this.vy = 0;
                return;
            }
            if(!this.isBlocked(this.x, this.y + part)) {
                this.y += part;
                continue;
            }
            // the floor is less than a pixel away, on either side
            if(step > 0) this.y = Math.round(this.y / CELL) * CELL;
            this.vy = 0;
            return;
        }
    }

    /** Falling onto the top of a ladder or rope stops there. */
    landsOnClimbTop(part) {
        for(const level of this.climbTopsUnder(this.x)) {
            const floor = level * CELL;
            if(this.y > floor + 0.01 || this.y + part <= floor) continue;
            this.y = floor;
            return true;
        }
        return false;
    }
    //#endregion

    //#region [Landing]
    /** Hearts a fall of that many tiles costs. */
    harmOf(tiles, depth = 0) {
        const hard = tiles - FALL.safe - this.boots;
        if(hard <= 0) return 0;
        const kept = Math.max(0, 1 - depth / FALL.soft);
        return Math.ceil(hard / FALL.perHeart * kept);
    }

    /** How far down it went since the feet last held on: a jump on level ground is no drop. */
    get drop() {
        return (this.y - this.footing) / CELL;
    }

    land(wasOnGround) {
        const tiles = (this.y - this.fallFrom) / CELL;
        this.state = 'stand';
        this.fallFrom = this.y;
        if(wasOnGround) return;
        const isRoll = this.rollsOut(tiles);
        const harm = isRoll ? 0 : this.harmOf(tiles);
        this.events.push({ type: 'land', tiles, drop: this.drop, harm, isRoll });
    }

    /** Jump pressed just before the ground: the roll takes the fall. */
    rollsOut(tiles) {
        const isInTime = this.sincePress < this.roll.press;
        if(!isInTime || !this.isHardLanding(tiles, this.drop)) return false;
        this.sincePress = 9;
        this.roll.start(this.vx, this.facing, this.walkPace);
        return true;
    }

    /** Deep water takes a fall, shallow water a part of it. */
    splash() {
        const column = Math.floor(this.x / CELL);
        const top = Math.floor((this.y - BODY.height * 0.45) / CELL);
        let depth = 0;
        while(this.cave.isWater(column, top + depth)) depth++;
        const tiles = (this.y - this.fallFrom) / CELL;
        this.events.push({ type: 'splash', tiles, drop: this.drop, depth, harm: this.harmOf(tiles, depth) });
        this.fallFrom = this.y;
        this.state = 'swim';
        this.vy *= 0.6;
    }
    //#endregion
}

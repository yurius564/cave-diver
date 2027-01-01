/** What a body can do beside walking and jumping: jumps in rhythm, and a roll out of a fall. They only count and
 *  answer; the diver moves. */

/** Jumps in rhythm get higher: one right after landing takes the next step. */
class JumpChain {
    window = 0.18;               // s on the ground until it starts over
    steps = [1, 1.1, 1.35];      // the speed of each jump
    lowSteps = [1, 1.058, 1.113];    // the same with a slab: only the last one gets over 3 tiles
    runNeeded = 0.6;             // the part of the walking pace the last one asks for
    step = -1;                   // of the jump in the air, 0 is the first
    #onGround = Infinity;

    constructor(options = {}) {
        Object.assign(this, options);
    }

    get isLast() {
        return this.step === this.steps.length - 1;
    }

    update(isHeld, dt) {
        this.#onGround = isHeld ? this.#onGround + dt : 0;
        if(this.#onGround > this.window) this.reset();
    }

    reset() {
        this.step = -1;
    }

    /** A jump starts; the answer is how much faster it is. */
    jump(runShare, isLow = false) {
        let next = this.step + 1;
        const isTooSlow = next === this.steps.length - 1 && runShare < this.runNeeded;
        if(next >= this.steps.length || isTooSlow) next = 0;
        this.step = next;
        return isLow ? this.lowSteps[next] : this.steps[next];
    }
}

/** A roll along the ground that takes the harm out of a landing. */
class Roll {
    time = 0.36;                 // s
    press = 0.15;                // s before the ground in which a press counts
    least = 3;                   // tiles of a fall
    keep = 0.85;                 // the part of the speed that stays
    slowest = 0.5;               // parts of the walking pace, for a fall straight down
    leave = 0.6;                 // the part of it after which a jump may end it
    part = 1;                    // how much of it is done
    speed = 0;

    constructor(options = {}) {
        Object.assign(this, options);
    }

    get isOn() {
        return this.part < 1;
    }

    get isLeavable() {
        return this.part >= this.leave;
    }

    start(vx, facing, pace) {
        const speed = Math.max(Math.abs(vx) * this.keep, pace * this.slowest);
        this.speed = speed * facing;
        this.part = 0;
    }

    stop() {
        this.part = 1;
    }

    update(dt) {
        this.part = Math.min(1, this.part + dt / this.time);
    }
}

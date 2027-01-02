/** The scene of the engine: it takes the steps of the game and holds the layers of the picture. */
class CaveScene extends Scene {
    background = INK;

    /** The steps and the pictures are asked for by the game: screens of 90 and 120 Hz show more pictures than there are
     *  steps, and the diver is shown on the way between two of them. */
    onEnter({ cave }) {
        this.engine.stop();
        window.game = new Game(cave, this);
        opening.close();
    }

    onUpdate() {
        game.step();
    }
}

/** The game on the page: time, keys, what happens in the cave, the numbers in the corners, saving. */

class Game {
    static KEY = 'shaft.cavern.r6b';
    static STEP = 1 / 60;
    static LOW = 205;            // drawn pixels: in a lower window the panels use the whole width
    // drawn pixels at the foot of the window that the card takes, on a phone with the thumbs under it
    static UNDER = { phone: 118, wide: 44 };
    static MOST = 0.1;           // s of the cave for each picture, at most
    static TENSE = { on: 0.3, off: 0.4 };       // parts of a tank
    static GOAL = 'Bring up the core';
    static GOAL_TIME = 7;        // s the goal stands on the screen in a new cave
    static FIRST = 25;           // the cave of the very first run: a find on each side of the start, ladder in sight
    static KEYS = {
        left: ['KeyA', 'ArrowLeft'],
        right: ['KeyD', 'ArrowRight'],
        up: ['KeyW', 'ArrowUp'],
        down: ['KeyS', 'ArrowDown'],
        jump: ['Space']
    };
    // keys shown once, where they are needed first
    static LESSONS = {
        walk:  { keys: ['A', 'D'], icon: 'walk' },
        jump:  { keys: ['space'], icon: 'jump' },
        climb: { keys: ['W', 'S'], icon: 'climb' },
        rope:  { keys: ['E'], icon: 'rope' },
        map:   { keys: ['M'], icon: 'map' }
    };
    // air a second from which one, two and three marks are lit
    static USE_MARKS = [0.6, 1.7, 2.9];

    /** Starts with a cave that is dug already: the one of `firstSeed`. */
    constructor(cave, scene) {
        this.engine = scene.engine;
        this.sounds = new Sounds();
        this.view = new CaveView(scene);
        this.menus = new Menus(this);
        this.use = 0;
        this.learned = Game.savedLessons();
        this.packPanel = new PackPanel(this);
        this.thumbs = new Thumbs({
            onJump: () => this.jump(),
            onRope: () => this.act(),
            onMove: thumb => this.learnMove(thumb.y !== 0)
        });
        this.isDigging = false;          // another cave is on its way
        this.flights = [];
        this.prizes = [];                // of the trophies that just came up: { name, earned }
        this.fillIcons();
        this.bind();
        this.begin(cave);
        this.fitPixel();
        requestAnimationFrame(now => this.frame(now));
    }

    //#region [Run]
    /** A cave that was left goes on, but waits for a press; a new one starts at once. */
    begin(cave) {
        const kept = Game.saved(cave);
        if(kept) {
            this.start(kept.dive, kept.facts);
            this.menus.pause();
            return;
        }
        // a save that does not work may have changed the cave already
        const fresh = Game.savedCave() ? new Cave(Game.anySeed()) : cave;
        this.startOver(fresh.seed, Game.savedGear(), fresh);
    }

    /** The number of the cave the page starts with: the one that was left, or a new one. */
    static firstSeed() {
        const kept = Game.savedCave();
        if(kept) return kept.dive.seed;
        const isFirst = Game.savedLessons().size === 0;
        return isFirst ? Game.FIRST : Game.anySeed();
    }

    static anySeed() {
        return Math.floor(Math.random() * 1e9);
    }

    static savedLessons() {
        return new Set(JSON.parse(localStorage.getItem(`${Game.KEY}.learned`) ?? '[]'));
    }

    /** The equipment of a save whose cave can't go on after an update: nobody chose to start anew. */
    static savedGear() {
        try { return Gear.from(JSON.parse(localStorage.getItem(Game.KEY))?.dive?.gear); }
        catch { return Gear.none(); }
    }

    /** The save as it was written, or null; a cave of older rules can't go on. */
    static savedCave() {
        try {
            const kept = JSON.parse(localStorage.getItem(Game.KEY));
            return kept?.dive.content === CONTENT ? kept : null;
        }
        catch {
            return null;
        }
    }

    static saved(cave) {
        const kept = Game.savedCave();
        if(!kept) return null;
        try { return { dive: Dive.unpack(kept.dive, cave), facts: new Facts(kept.facts) }; }
        catch { return null; }
    }

    save() {
        const kept = { dive: this.dive.toSave(), facts: this.facts.toSave() };
        try { localStorage.setItem(Game.KEY, JSON.stringify(kept)); }
        catch { /* private window: the game works, nothing is kept */ }
    }

    /** A new cave starts below, in the first hall: the first dive has begun. Everything starts from zero; only a save
     *  that can't go on hands its gear over. */
    startOver(seed = Game.anySeed(), gear = Gear.none(), cave = undefined) {
        const dive = new Dive(seed, cave);
        dive.putDiver(Game.firstHall(dive.cave) ?? dive.home);
        dive.wear(gear);
        this.start(dive, new Facts());
        this.goalLeft = Game.GOAL_TIME;
        this.save();
    }

    /** Dry ground near the middle of the first hall; its floor may have a hole. */
    static firstHall(cave) {
        const [hall] = cave.halls;
        for(let aside = 0; aside <= hall.w; aside++) {
            for(const x of [hall.x + aside, hall.x - aside]) {
                const y = cave.floorBelow(x, hall.y);
                const isNear = y - hall.y <= hall.h + 1;
                const isFree = cave.thingsNear(x, y).length === 0 && !cave.isWater(x, y);
                if(isNear && isFree && cave.isPlace(x, y)) return { x, y };
            }
        }
        return null;
    }

    /** Another cave from the menu: the bar shows while it is dug, and the old one stands still behind it. */
    async digAnother() {
        if(this.isDigging) return;
        this.isDigging = true;
        await opening.open();
        const cave = await opening.makeCave(Game.anySeed());
        this.startOver(cave.seed, Gear.none(), cave);
        this.isDigging = false;
        opening.close();
    }

    start(dive, facts) {
        this.dive = dive;
        this.facts = facts;
        this.left = 0;
        this.way = { x: 0, y: 0 };       // of the diver in the last tick
        this.goalLeft = 0;
        this.view.show(dive);
        this.packPanel.reset();
        this.refresh();
    }

    get isWaiting() {
        return this.isDigging || this.menus.isOpen || this.view.isMapOpen || this.packPanel.isChoosing || this.view.fallen;
    }

    frame(now) {
        // asked for first: a picture that fails must not be the last one
        requestAnimationFrame(next => this.frame(next));
        if(this.isDigging) return;
        const seconds = Math.min(Game.MOST, (now - (this.last ?? now)) / 1000);
        this.last = now;
        if(!this.isWaiting) this.run(seconds);
        this.showHere();
        this.sounds.music.play(this.mood(), this.isWaiting);
        this.view.draw(now, seconds);
    }


    /** The tense song while the breath runs short, until there is clearly more of it again. */
    mood() {
        const { air, maxAir, depth } = this.dive;
        const isTense = this.sounds.music.mood === 'tense';
        const limit = isTense ? Game.TENSE.off : Game.TENSE.on;
        return depth >= 2 && air / maxAir < limit ? 'tense' : 'calm';
    }

    /** One step of the engine, always a sixtieth of a second. */
    step() {
        const keys = this.keys();
        const { x, y } = this.body;
        this.dive.climbing = keys.y;
        this.dive.update(Game.STEP, keys);
        this.way = { x: this.body.x - x, y: this.body.y - y };
        if(this.dive.isUnder) this.facts.note(this.dive);
    }

    run(seconds) {
        this.left += seconds;
        this.goalLeft = Math.max(0, this.goalLeft - seconds);
        const { air, isUnder } = this.dive;
        let steps = 0;
        while(this.left >= Game.STEP) {
            this.left -= Game.STEP;
            this.engine.advance();
            steps++;
            // a dive that ends stops the clock at once
            if(isUnder && !this.dive.isUnder) this.left = 0;
        }
        this.view.setWay(this.way, this.left / Game.STEP);
        if(steps === 0) return;
        this.feelAir(air, steps * Game.STEP);
        this.takeEvents();
        if(isUnder && !this.dive.isUnder) this.endDive();
        this.packPanel.update();
        this.refresh();
        this.sendFlights();
    }

    /** What was picked up goes from the diver to its slot. */
    sendFlights() {
        for(const name of this.flights.splice(0)) {
            const $slot = this.packPanel.slotOf(name);
            if($slot) Flight.go(name, this.placeOnPage(), Flight.middleOf($slot));
        }
    }

    /** Where the diver is in the window. */
    placeOnPage() {
        const { camera, cavePixel: pixel } = this.view;
        return { x: (this.body.x - camera.x) * pixel, y: (this.body.y - 4 - camera.y) * pixel };
    }

    /** How fast the air goes right now, read from the air itself. */
    feelAir(before, seconds) {
        const used = Math.max(0, before - this.dive.air) / seconds;
        const part = Math.min(1, seconds * 8);
        this.use += (used - this.use) * part;
    }

    /** Up with a pack: it is unloaded. Without one there is nothing to tell, unless you fainted or won. */
    endDive() {
        const { hasFainted, hasWonNow, dive } = this;
        this.hasFainted = false;
        this.hasWonNow = false;
        this.save();
        if(hasFainted) this.view.showFall(() => this.menus.fainted());
        else if(hasWonNow) this.menus.won();
        else if(dive.pack.length > 0) this.menus.unload();
        else this.prizes = [];
    }

    keys() {
        const has = name => Number(Input.down(name));
        const pressed = this.hasPressed || Input.pressed('jump');
        this.hasPressed = false;
        return {
            x: Math.sign(has('right') - has('left') + this.thumbs.x),
            y: Math.sign(has('down') - has('up') + this.thumbs.y),
            jump: Input.down('jump') || this.thumbs.isJumping,
            isFlat: this.thumbs.isFlat && !Input.down('up') && !Input.down('down'),
            pressed
        };
    }

    /** Nothing is held any more. */
    letGo() {
        Input.clear();
        this.hasPressed = false;
        this.thumbs?.reset();
    }
    //#endregion

    //#region [What you can do here]
    /** Which keys to show right now, if any. */
    lesson() {
        const { dive } = this;
        const { diver, cave } = dive;
        const { x, y } = diver.tile;
        const isNew = name => !this.learned.has(name);
        if(isNew('walk')) return 'walk';
        const isAtStep = diver.isOnGround && diver.isBlocked(diver.x + diver.facing, diver.y);
        if(isNew('jump') && isAtStep) return 'jump';
        const isByLadder = [-1, 0, 1].some(side => cave.climbAt(x + side, y));
        if(isNew('climb') && diver.state === 'stand' && isByLadder) return 'climb';
        const canHang = dive.depth > 3 && dive.ropes > 0 && dive.spotBelow() !== null;
        if(isNew('rope') && canHang) return 'rope';
        return isNew('map') && dive.depth > 24 ? 'map' : null;
    }

    /** The goal, a key that is needed for the first time, or what E does at the camp: one of them, below the diver. */
    showHere() {
        const isFree = !this.isWaiting && $('card').hidden;
        const station = isFree ? this.dive.stationHere() : null;
        const lesson = isFree && !station ? this.lesson() : null;
        const isGoal = this.goalLeft > 0 && isFree;
        const look = `${station}|${lesson}|${isGoal}|${this.dive.coins}`;
        $('touch-rope').classList.toggle('off', !this.canUseRope());
        if(this.hereLook === look) return;
        this.hereLook = look;
        $('goal').hidden = !isGoal;
        if(isGoal) $('goal').replaceChildren(...Game.goalParts(this.dive));
        document.body.dataset.lesson = lesson ?? '';
        $('lesson').hidden = lesson === null;
        if(lesson) this.fillLesson(Game.LESSONS[lesson]);
        $('act').hidden = station === null;
        if(station) this.fillAct(station);
        this.snapHere();
    }

    /** What stands in the middle of the window goes to the nearest drawn pixel. */
    snapHere() {
        const pixel = pagePixel();
        for(const $one of $('here').children) {
            $one.style.translate = '';
            const { left } = $one.getBoundingClientRect();
            $one.style.translate = `${Math.round(left / pixel) * pixel - left}px 0`;
        }
    }

    /** The goal in a few words, and the way to it: the trophies open its lock, and it needs that much room. */
    static goalParts(dive) {
        const $trophies = countOf('crown', dive.trophies.length, 'Trophies that open the lock of the core');
        const $pack = countOf('pack', FINDS.core.slots, 'Slots the core needs');
        const next = () => Icons.img('next');
        const $way = make('span', 'need', $trophies, next(), $pack, next(), Icons.img('core'));
        return [Game.GOAL, $way];
    }

    fillLesson({ keys, icon }) {
        const $keys = keys.map(key => make('kbd', '', key));
        $('lesson').replaceChildren(...$keys, Icons.img(icon));
    }

    fillAct(station) {
        const icons = { shop: 'hammer', board: 'map', museum: 'crown', house: 'house', lift: 'lift' };
        const parts = [make('kbd', '', 'E'), Icons.img(icons[station])];
        if(station === 'shop') parts.push(Icons.img('coin'));
        $('act').replaceChildren(...parts);
    }

    canUseRope() {
        const { dive } = this;
        if(dive.stationHere() || dive.lineHere()) return true;
        return dive.ropes > 0 && (dive.spotBelow() ?? dive.spotAbove()) !== null;
    }

    learn(name) {
        if(this.learned.has(name)) return;
        this.learned.add(name);
        localStorage.setItem(`${Game.KEY}.learned`, JSON.stringify([...this.learned]));
    }

    learnMove(isUpOrDown) {
        if(this.isWaiting) return;
        if(!isUpOrDown) this.learn('walk');
        else if(this.dive.diver.holdAt(0) ?? this.dive.diver.holdAt(8)) this.learn('climb');
    }
    //#endregion

    //#region [Events]
    takeEvents() {
        for(const event of this.dive.events.splice(0)) {
            const name = `on${event.type[0].toUpperCase()}${event.type.slice(1)}`;
            this[name]?.(event);
        }
    }

    get body() {
        return this.dive.diver;
    }

    /** A number or word that rises from the diver. */
    say(text, color, time, icon) {
        this.view.say(text, this.body.x, this.body.y - 12, color, time, icon);
    }

    burst(color, count, up) {
        this.view.burst(this.body.x, this.body.y - 4, color, count, up);
    }

    onDive() {
        this.facts.openDive();
        this.save();
    }

    onLand({ tiles }) {
        if(tiles < 2) return;
        if(tiles > 5) this.sounds.play('land');
        this.view.burst(this.body.x, this.body.y, '#8e6f55', tiles > 5 ? 7 : 4, 12);
    }

    onSplash() {
        this.sounds.play('splash');
        this.burst('#9cc7c8', 9, 46);
    }

    onHurt({ amount }) {
        this.view.showHurt();
        this.sounds.play('hurt');
        this.say(`-${amount}`, '#e08a5c', 1.1, 'heart');
        nudge($('cave'), [{ filter: 'brightness(1.4)' }, { filter: 'none' }], 160);
    }

    onFaint() {
        this.hasFainted = true;
        this.sounds.play('faint');
    }

    onOre({ ore }) {
        this.sounds.play('take');
        this.flights.push(ore);
        this.say(`+${FINDS[ore].worth}`, ORE_COLORS[ore], 1.1, 'coin');
    }

    onFind({ name }) {
        if(FINDS[name].habit) this.facts.finds++;
        this.sounds.play('take');
        this.flights.push(name);
    }

    onChest({ x, y }) {
        this.sounds.play('coins');
        this.view.burst((x + 0.5) * CELL, y * CELL, '#ffd75a', 10, 60);
        this.view.hop = { thing: this.dive.dropped.at(-1), x, start: performance.now() };
        this.save();
    }

    onTrade({ name }) {
        this.sounds.play('take');
        this.flights.push(name);
    }

    onPutDown() {
        this.sounds.play('drop');
    }

    onBroken({ name }) {
        this.facts.spoiled++;
        this.sounds.play('spoil');
        this.burst(ORE_COLORS[name], 9, 50);
        this.say('', '#ffffff', 1.6, 'breaks');
    }

    onMelted({ name }) {
        this.facts.spoiled++;
        this.sounds.play('spoil');
        this.burst(ORE_COLORS[name], 7);
        this.say('', '#ffffff', 1.6, 'melts');
    }

    onBreath({ name, air }) {
        this.sounds.play('fire');
        this.burst(ORE_COLORS[name], 7);
        this.say(`+${air}`, '#a5e8fa', 1.6, 'breath');
    }

    onHeart() {
        this.sounds.play('win');
        this.burst('#ffd75a', 9, 70);
        this.save();
    }

    /** What a danger does is heard when it happens; its signs are only seen. */
    onCrash() {
        this.sounds.play('land');
    }

    onCollapse() {
        this.sounds.play('spoil');
    }

    /** A fire mends a heart; its sound comes with the event `camp`. */
    onHeal() {
        this.say('+1', '#ff9a78', 1.6, 'heart');
    }

    /** The helmet took a stone: how many more it can take. */
    onHelmet({ left }) {
        this.sounds.play('land');
        this.say(`${left}`, '#ffd75a', 1.6, 'helmet');
    }

    onBell() {
        this.sounds.play('fire');
        this.say('', '#a5e8fa', 1.6, 'air');
    }

    onDoor() {
        this.sounds.play('win');
        this.save();
    }

    onKeep() {
        this.sounds.play('drop');
        this.save();
    }

    /** Down with the lift: the view is there at once. */
    onRide() {
        this.sounds.play('rope');
        this.view.at = { x: this.body.x, y: this.body.y };
        this.save();
    }

    onFull() {
        this.say(`${this.dive.slotsUsed}/${this.dive.valueOf('pack')}`, '#ffffff', 1.1, 'pack');
    }

    onRope() {
        this.sounds.play('take');
        this.say('+1', WOOD.light, 1.1, 'rope');
    }

    onHang() {
        this.learn('rope');
        this.sounds.play('rope');
    }

    onUnhang() {
        this.sounds.play('rope');
    }

    /** Nothing to hang a rope on, or none left: the number of ropes shakes. */
    onNo() {
        nudge($('ropes').parentElement, CaveView.SHAKE, 260);
    }

    onBag() {
        this.sounds.play('take');
        this.say('', '#8fd6d8', 1.6, 'pack');
    }

    onCamp({ x, y, isNew }) {
        if(isNew) this.view.burst((x + 0.5) * CELL, y * CELL, '#ffd98a', 9);
        this.sounds.play('fire');
        this.save();
    }

    onSell() {
        this.sounds.play('coins');
        this.save();
    }

    onBuy() {
        this.sounds.play('coins');
        this.save();
    }

    /** Nothing is won yet: the prize comes with the shelf. */
    onTreasure({ treasure }) {
        this.sounds.play('take');
        this.say('', '#ffd75a', 2, TREASURES[treasure].name);
        this.save();
    }

    onShelve({ treasure, earned }) {
        this.prizes.push({ name: TREASURES[treasure].name, earned });
        this.sounds.play('coins');
        this.burst('#ffd75a', 9, 70);
        this.say(`+${earned}`, '#ffd98a', 2, 'coin');
        this.save();
    }

    onBuyRope({ price }) {
        this.sounds.play('coins');
        this.say(`-${price}`, '#ffd98a', 1.1, 'coin');
        this.save();
    }

    onLayer({ index }) {
        this.view.showLayer(index);
    }

    onCore() {
        this.hasWonNow = true;
        this.sounds.play('win');
    }
    //#endregion

    //#region [Input]
    bind() {
        // the engine hears the keys after the page: what a menu uses stops here and moves nobody
        document.addEventListener('keydown', event => {
            if(this.isWaiting || event.ctrlKey || event.metaKey || event.altKey) event.stopPropagation();
            this.onKey(event);
        });
        window.addEventListener('blur', () => this.letGo());
        window.addEventListener('resize', () => this.fitPixel());
        window.addEventListener('pagehide', () => this.save());
        document.addEventListener('visibilitychange', () => {
            if(document.hidden && !this.isWaiting) this.menus.pause();
        });
        $('pause').onclick = () => this.pause();
        $('map').onclick = () => this.toggleMap();
        $('act').onclick = () => this.act();
        $('cave').onclick = () => {
            if(this.view.isMapOpen) this.toggleMap();
        };
        // a long press on a phone is no right click
        document.addEventListener('contextmenu', event => event.preventDefault());
    }

    onKey(event) {
        if(event.ctrlKey || event.metaKey || event.altKey || this.isDigging) return;
        const key = event.key.toLowerCase();
        if(key === 'n' && !event.repeat) this.toggleSound();
        if(this.menus.isOpen) {
            if(!event.repeat) this.menus.onKey(key);
            return;
        }
        if(this.packPanel.isChoosing) {
            event.preventDefault();
            this.packPanel.onKey(key);
            return;
        }
        if(event.repeat) return;
        if(key === 'm') this.toggleMap();
        else if(key === 'escape' || key === 'p') this.pause();
        else if(!this.view.isMapOpen) this.playKey(key, event.code);
    }

    playKey(key, code) {
        const move = Object.keys(Game.KEYS).find(name => Game.KEYS[name].includes(code));
        if(move) this.learnKey(move);
        else if(key === 'x') this.packPanel.open();

        else if(key === 'e' && this.packPanel.here) this.packPanel.take();
        else if(key === 'e') this.act();
    }

    /** The engine holds the keys; here they only show that somebody knows them. */
    learnKey(move) {
        if(this.isWaiting) return;
        if(move === 'jump') this.learn('jump');
        else this.learnMove(move === 'up' || move === 'down');
    }

    /** With a thumb, on the page. */
    jump() {
        if(this.isWaiting) return;
        this.hasPressed = true;
        this.learn('jump');
    }

    /** The part of the camp you stand at, a rope everywhere else. */
    act() {
        if(this.isWaiting) return;
        switch(this.dive.stationHere()) {
            case 'shop': return this.menus.shop();

            case 'board': return this.toggleMap();
            case 'museum': return this.menus.facts();
            case 'house': return this.menus.house();
            case 'lift': return this.menus.lift();
            default: return this.dive.useRope();
        }
    }

    pause() {
        if(this.view.isMapOpen) this.toggleMap();
        else if(!this.isWaiting) this.menus.pause();
    }

    toggleMap() {
        if(this.menus.isOpen || this.packPanel.isChoosing) return;
        this.learn('map');
        this.view.isMapOpen = !this.view.isMapOpen;
        document.body.classList.toggle('map', this.view.isMapOpen);
        this.letGo();
    }

    toggleSound() {
        this.sounds.toggle();
        this.menus.showSound?.();
    }

    /** One pixel size for the panels, the letters and the cave at the camp; under ground the camera goes closer. */
    fitPixel() {
        const least = Math.min(innerWidth / VIEW.least.width, innerHeight / VIEW.least.height);
        const pixel = Math.max(2, Math.floor(least));
        document.documentElement.style.setProperty('--px', `${pixel}px`);
        const isTall = innerHeight > innerWidth;
        document.body.classList.toggle('tall', isTall);
        document.body.classList.toggle('low', !isTall && innerHeight / pixel < Game.LOW);
        this.view.fit(innerWidth, innerHeight, pixel);
        const { bottom, left } = $('wealth').getBoundingClientRect();
        // the map stays left of the numbers in the corner, where there is room for both
        this.view.signs.mapRight = isTall ? this.view.signs.width : left / pixel - 6;
        const thumbs = this.thumbs.isShown ? $('touch').offsetHeight / pixel : 0;
        this.view.under = isTall ? Game.UNDER.phone : Game.UNDER.wide;
        this.view.signs.placeDepth(bottom / pixel, isTall ? Game.UNDER.phone : thumbs);
        this.snapHere();
        this.packPanel.placeCard();
        this.menus.snap();
    }
    //#endregion

    //#region [Numbers]
    /** Every [data-icon] gets its picture. */
    fillIcons() {
        for(const $spot of document.querySelectorAll('[data-icon]')) {
            $spot.replaceChildren(Icons.img($spot.dataset.icon));
        }
    }

    refresh() {
        const { dive } = this;
        this.setCount('coins', dive.coins);
        this.setCount('ropes', dive.ropes);
        this.refreshLife();
        this.refreshAir();
        this.packPanel.render();
    }

    /** A number that changed jumps once. */
    setCount(id, value) {
        const $count = $(id);
        if($count.textContent === String(value)) return;
        $count.textContent = value;
        nudge($count, CaveView.POP, 220);
    }

    refreshAir() {
        const { dive } = this;
        const part = dive.air / dive.maxAir;
        // the bar is 50 drawn pixels: it fills whole pixels only
        $('air').style.setProperty('--fill', Math.round(part * 50));
        $('air').title = `Air: ${Math.round(dive.air)}/${dive.maxAir}`;
        $('air').classList.toggle('low', part < 0.25);
        const isFree = dive.depth < 2;
        const marks = Game.USE_MARKS.filter(mark => !isFree && this.use > mark).length;
        $('use').dataset.marks = marks;
    }

    refreshLife() {
        const { hearts } = this.dive;
        if(this.lifeLook === hearts) return;
        const wasHurt = this.lifeLook !== undefined && hearts < this.lifeLook;
        this.lifeLook = hearts;
        const $hearts = Array.from({ length: HEARTS }, (none, index) => {
            return Icons.img(index < hearts ? 'heart' : 'heartLost');
        });
        $('life').replaceChildren(...$hearts);
        if(wasHurt) nudge($('life'), CaveView.SHAKE, 260);
    }
    //#endregion
}

/** `move`, `use`, `pause` and `reset` are names the engine knows by itself: without keys they take none from the page. */
function prepareKeys() {
    Input.map({ ...Game.KEYS, move: { axis2: [] }, use: [], pause: [], reset: [] });
}

async function openGame() {
    await document.fonts.load(Pictures.FONT).catch(() => []);
    const cave = await opening.makeCave(Game.firstSeed());
    prepareKeys();
    Sounds.prepare();
    await Pictures.prepare();
    Beyond.scene('cave', CaveScene);
    // a unit of the scene is a pixel of the screen: `CaveView.fit` sets how many there are
    Beyond.run('cave', {
        canvas: $('cave'),
        render: { pixelPerfect: false, filter: 'nearest', fill: true, snap: false },
        autoPause: false,
        compat: '1.1.0',
        data: { cave }
    });
}
openGame().catch(error => Beyond.fail(error));

/** The pack in the corner, and below the diver the card of the find that lies here: what it does, what the pack would
 *  be like with it, and which things to put down for it. Nothing is final until it is confirmed. */

/** What a habit does, in a few words, and the icon it has everywhere. */
const HABITS = {
    breaksAt: { icon: 'breaks', text: tiles => `no drops over ${tiles}` },
    floats:   { icon: 'floats', text: () => 'floats in water' },
    melts:    { icon: 'melts',  text: () => 'melts in air' },
    sinks:    { icon: 'sinks',  text: () => 'sinks in water' },
    air:      { icon: 'leaks',  text: times => `air goes x${times}` },
    breath:   { icon: 'breath', text: air => `${air} spare air` },
    pair:     { icon: 'pair',   text: worth => `two pay ${worth}` },
    fires:    { icon: 'fires',  text: times => `fires give x${times}` },
    irons:    { icon: 'irons',  text: slots => `iron takes ${slots}` },
    up:       { icon: 'low',    text: tiles => `jumps only ${tiles}` }
};

// names that are written out on the card
const LABELS = { lode: 'lodestone' };

class PackPanel {
    static DRAG = 6;             // px the mouse or finger moves before it carries something
    static TOGGLES = [' ', 'x', 'w', 's', 'arrowup', 'arrowdown'];

    constructor(game) {
        this.game = game;
        this.here = null;        // what lies here, as `Dive.findsHere` tells it
        this.leftAlone = new Set();  // finds that were turned down, until you walk away from them
        this.out = new Set();    // places of the pack that would be put down
        this.isChoosing = false; // the cave waits while things are picked to put down
        this.cursor = 0;
        this.bind();
    }

    get dive() {
        return this.game.dive;
    }

    reset() {
        this.here = null;
        this.leftAlone.clear();
        this.close();
    }


    //#region [What would be]
    /** Everything that would be in the pack if this were confirmed now. */
    get nextThings() {
        const { dive, here, out } = this;
        const kept = dive.pack.filter((none, place) => !out.has(place));
        if(here?.isMole) kept.splice(kept.findIndex(({ name }) => name === MOLE.wants), 1);
        return here ? [...kept, here.item] : kept;
    }

    get nextNames() {
        return this.nextThings.map(({ name }) => name);
    }

    /** What the pack would be like then. */
    get next() {
        const { dive, nextThings: things } = this;
        const names = this.nextNames;
        if(dive.hasCore) names.push('core');
        return {
            slots: slotsOf(names),
            worth: Math.round(worthOf(things)),
            loads: PackPanel.loadsOf(names)
        };
    }

    get size() {
        return this.dive.valueOf('pack');
    }

    get fits() {
        return this.next.slots <= this.size;
    }

    /** Would it fit into an empty pack? The core needs a bigger one than the first two. */
    get canFit() {
        return this.here === null || FINDS[this.here.item.name].slots <= this.size;
    }

    get isChange() {
        return this.here !== null || this.out.size > 0;
    }

    /** The habits at work with these things, each with its number. Iron and cork cancel each other out. */
    static loadsOf(names) {
        const load = loadOf(names);
        const loads = [];
        const add = (key, number) => loads.push({ key, number, ...HABITS[key] });
        if(load.breaksAt < Infinity) add('breaksAt', load.breaksAt);
        if(load.sinks) add('sinks', '');
        if(load.floats) add('floats', '');
        if(names.some(name => FINDS[name].habit?.melts)) add('melts', '');
        if(load.air > 1) add('air', load.air);
        if(load.up < MOVES.up) add('up', load.up);
        const count = name => names.filter(one => one === name).length;
        if(count('moss') > 0) add('breath', FINDS.moss.habit.breath * count('moss'));
        if(count('geode') > 1) add('pair', Math.floor(count('geode') / 2));
        if(load.fires > 1) add('fires', load.fires);
        if(count('lode') > 0 && count('iron') > 0) add('irons', '');
        return loads;
    }
    //#endregion

    //#region [Choosing]
    /** Looks at what lies here; called while the cave runs. */
    update() {
        const finds = [...this.moleHere(), ...this.dive.findsHere(), ...this.coreHere()];
        const keys = finds.map(PackPanel.keyOf);
        for(const key of this.leftAlone) if(!keys.includes(key)) this.leftAlone.delete(key);
        const [here = null] = finds.filter(find => !this.leftAlone.has(PackPanel.keyOf(find)));
        const isSame = here && this.here && PackPanel.keyOf(here) === PackPanel.keyOf(this.here);
        if(!isSame) this.out.clear();
        this.here = here;
        this.render();
    }

    /** The core goes into the pack by itself; without room for it, it is shown like a find. */
    coreHere() {
        const { dive } = this;
        const { things } = dive.cave;
        const { x, y } = dive.diver.tile;
        const isCore = index => things[index].kind === 'core' && !dive.gone.has(index);
        const cores = dive.cave.thingsNear(x, y).filter(isCore);
        return cores.map(index => ({ item: { name: 'core', worth: 0 }, index }));
    }

    /** A mole with something to swap: the card shows what you would get. */
    moleHere() {
        const { dive } = this;
        const index = dive.moleHere();
        const hasWish = dive.pack.some(({ name }) => name === MOLE.wants);
        return index !== null && hasWish ? [{ item: Dive.item(MOLE.gives), index, isMole: true }] : [];
    }

    static keyOf(find) {
        return find.laid ?? find.index;
    }

    /** E: takes the find; when there is no room, first asks what to put down. */
    take() {
        if(this.fits) this.confirm();
        else if(this.dive.pack.length > 0 && this.canFit) this.open();
        else this.game.onNo();
    }

    /** The cave waits while you pick. */
    open(place = this.dive.pack.length - 1) {
        if(this.dive.pack.length === 0) return;
        // things are put down for a find, never for a swap
        if(this.here?.isMole) this.here = null;
        this.isChoosing = true;
        this.cursor = Math.max(0, place);
        this.game.letGo();
        this.render();
    }

    close() {
        this.isChoosing = false;
        this.out.clear();
        this.render();
    }

    leave() {
        if(this.here) this.leftAlone.add(PackPanel.keyOf(this.here));
        this.here = null;
        this.close();
    }

    toggle(place) {
        if(!this.isChoosing) this.open(place);
        this.cursor = place;
        if(!this.out.delete(place)) this.out.add(place);
        this.render();
    }

    confirm() {
        const { dive, here, out } = this;
        if(!this.fits || !this.isChange) {
            this.game.onNo();
            return;
        }
        if(here?.isMole) {
            dive.trade(here.index);
            this.here = null;
            this.close();
            this.game.save();
            return;
        }
        const places = [...out].toSorted((a, b) => b - a);
        for(const place of places) this.dropFrom(place);
        const isFind = here !== null && here.item.name !== 'core';
        if(isFind) dive.takeFind(places, here);
        else dive.putDown(...places);
        // what was just put down lies here now: it is not offered again before you walk away
        const laid = dive.findsHere().filter(find => find.laid);
        if(places.length > 0) for(const find of laid) this.leftAlone.add(find.laid);
        this.here = null;
        this.close();
        this.game.save();
    }

    /** A thing that is put down goes from its slot to the diver's feet. */
    dropFrom(place) {
        const $slot = $('pack').querySelector(`[data-place="${place}"]`);
        const { name } = this.dive.pack[place];
        Flight.go(name, Flight.middleOf($slot), this.game.placeOnPage());
    }

    /** The slot of the newest thing with that name. */
    slotOf(name) {
        const place = this.dive.pack.findLastIndex(thing => thing.name === name);
        return $('pack').querySelector(`[data-place="${place}"]`);
    }

    /** Keys while the cave waits. */
    onKey(key) {
        const { length } = this.dive.pack;
        const steps = { a: -1, arrowleft: -1, d: 1, arrowright: 1 };
        if(steps[key]) {
            this.cursor = (this.cursor + steps[key] + length) % length;
            this.render();
        }
        else if(PackPanel.TOGGLES.includes(key)) this.toggle(this.cursor);
        else if(key === 'e' || key === 'enter') this.confirm();
        else if(key === 'escape') this.leave();
    }
    //#endregion

    //#region [Mouse and finger]
    bind() {
        $('take').onclick = () => {
            if(this.isChoosing) this.confirm();
            else this.take();
        };
        $('leave').onclick = () => this.leave();

        $('pack').addEventListener('pointerdown', event => this.onDown(event));
        $('card-top').addEventListener('pointerdown', event => this.onDown(event));
        $('pack').addEventListener('pointerover', event => this.onOver(event));
        window.addEventListener('pointermove', event => this.onMove(event));
        window.addEventListener('pointerup', event => this.onUp(event));
        window.addEventListener('pointercancel', () => this.stopDrag());
    }

    /** A thing of the pack, or the picture on the card, is taken in the hand. */
    onDown(event) {
        if(this.game.menus.isOpen || this.drag) return;
        const $slot = event.target.closest('[data-place]');
        const isFind = event.target.closest('#card-top') !== null && this.here !== null;
        if(!$slot && !isFind) return;
        event.preventDefault();
        const place = $slot ? Number($slot.dataset.place) : null;
        const { name } = isFind ? this.here.item : this.dive.pack[place];
        const { pointerId, clientX: x, clientY: y } = event;
        this.drag = { pointerId, x, y, place, name, $ghost: null };
    }

    /** While the cave waits, the marker follows the mouse. */
    onOver({ target }) {
        const $slot = target.closest('[data-place]');
        if(!$slot || !this.isChoosing || this.drag) return;
        this.cursor = Number($slot.dataset.place);
        this.render();
    }

    onMove({ pointerId, clientX, clientY }) {
        const { drag } = this;
        if(!drag || drag.pointerId !== pointerId) return;
        const way = Math.hypot(clientX - drag.x, clientY - drag.y);
        if(!drag.$ghost && way < PackPanel.DRAG) return;
        if(!drag.$ghost) {
            drag.$ghost = make('div', 'carried', thingOf(drag.name));
            document.body.append(drag.$ghost);
            if(drag.place !== null && !this.isChoosing) this.open(drag.place);
        }
        drag.$ghost.style.left = `${clientX}px`;
        drag.$ghost.style.top = `${clientY}px`;
    }

    /** Dropped outside the pack: to put down. Dropped on the pack: to keep, or to take. Not moved: a click. */
    onUp({ pointerId, clientX, clientY }) {
        const { drag } = this;
        if(!drag || drag.pointerId !== pointerId) return;
        this.stopDrag();
        if(!drag.$ghost) {
            if(drag.place !== null) this.toggle(drag.place);
            return;
        }
        const box = $('left').getBoundingClientRect();
        const isInside = clientX > box.left && clientX < box.right;
        const isOnPack = isInside && clientY > box.top && clientY < box.bottom;
        if(drag.place === null) {
            if(isOnPack) $('take').click();
            return;
        }
        if(isOnPack) this.out.delete(drag.place);
        else this.out.add(drag.place);
        this.render();
    }

    stopDrag() {
        this.drag?.$ghost?.remove();
        this.drag = null;
    }
    //#endregion

    //#region [Drawing]
    /** Draws again only when something changed. */
    render() {
        const { dive, here, out, isChoosing, cursor } = this;
        const things = dive.pack.map(({ name, worth }) => `${name}${Math.round(worth)}`);
        const offer = here ? `${here.isMole}${here.item.name}${Math.round(here.item.worth)}` : '';
        const core = dive.hasCore ? 'core' : '';
        const state = [[...out], isChoosing, cursor];
        const look = [this.size, things, core, offer, ...state].join('|');
        if(this.look === look) return;
        this.look = look;
        this.renderNumbers();
        this.renderSlots();
        this.renderLoads();
        this.renderCard();
        $('left').classList.toggle('choosing', isChoosing);
    }

    renderNumbers() {
        const { dive, next, size } = this;
        const now = dive.slotsUsed;
        const worth = Math.round(worthOf(dive.pack));
        setText('slots', this.isChange ? `${next.slots}/${size}` : `${now}/${size}`);
        setText('worth', this.isChange ? next.worth : worth);
        $('pack-row').classList.toggle('preview', this.isChange && this.fits);
        $('pack-row').classList.toggle('over', this.isChange && !this.fits);
    }

    renderSlots() {
        const { size, here } = this;
        const $slots = this.dive.pack.flatMap((thing, place) => this.slotsOf(thing.name, place));
        const add = (name, look) => {
            const count = slotsIn(this.nextNames, name);
            for(let slot = 0; slot < count; slot++) {
                const $slot = make('i', look);
                $slot.style.setProperty('--color', ORE_COLORS[name] ?? '#ffd75a');
                if(slot === 0) $slot.append(thingOf(name));
                $slots.push($slot);
            }
        };
        if(this.dive.hasCore) add('core', 'taken');
        if(here && !here.isMole) add(here.item.name, 'ghost');
        while($slots.length < size) $slots.push(make('i'));
        $('pack').style.setProperty('--columns', size / 2);
        $('pack').style.setProperty('--columns-phone', 6);
        $('pack').replaceChildren(...$slots.slice(0, size));
    }

    /** A thing fills as many slots as it needs: its picture first, then its color. */
    slotsOf(name, place) {
        const isOut = this.out.has(place);
        const isAt = this.isChoosing && this.cursor === place;
        return Array.from({ length: slotsIn(this.nextNames, name) }, (none, slot) => {
            const $slot = make('i', 'taken');
            $slot.dataset.place = place;
            $slot.title = name;
            $slot.classList.toggle('out', isOut);
            $slot.classList.toggle('at', isAt);
            $slot.style.setProperty('--color', ORE_COLORS[name]);
            if(slot === 0) $slot.append(isOut ? Icons.img('down') : thingOf(name));
            return $slot;
        });
    }

    /** What the pack does right now; what would come with the find blinks, what would go is dim. */
    renderLoads() {
        const names = this.dive.pack.map(({ name }) => name);
        if(this.dive.hasCore) names.push('core');
        const now = PackPanel.loadsOf(names);
        const { loads } = this.isChange ? this.next : { loads: now };
        const isIn = (list, load) => list.some(({ key, number }) => key === load.key && number === load.number);
        // a habit whose number changes is shown once, with the new number
        const gone = now.filter(({ key }) => !loads.some(load => load.key === key));
        const draw = (load, look) => {
            const text = ['air', 'fires'].includes(load.key) ? `x${load.number}` : load.number;
            const $load = countOf(load.icon, text, load.text(load.number));
            $load.classList.add(look);
            $load.dataset.load = load.key;
            return $load;
        };
        const $now = loads.map(load => draw(load, isIn(now, load) ? 'on' : 'new'));
        const $gone = gone.map(load => draw(load, 'gone'));
        $('loads').replaceChildren(...$now, ...$gone);
        $('loads').hidden = loads.length + gone.length === 0;
    }

    renderCard() {
        const { here, isChoosing } = this;
        $('card').hidden = here === null && !isChoosing;
        if($('card').hidden) return;
        const isTooMuch = !this.fits;
        const picture = here?.isMole ? 'mole' : here?.item.name;
        $('card-picture').replaceChildren(picture ? thingOf(picture) : Icons.img('down'));
        const title = here?.isMole ? 'mole' : LABELS[here?.item.name] ?? here?.item.name;
        setText('card-name', title ?? 'Put down');
        $('card-numbers').hidden = here === null;
        $('card-worth').parentElement.hidden = here?.item.name === 'core';
        if(here) {
            const { pack } = this.dive;
            const names = pack.map(({ name }) => name);
            // the second geode brings the worth of the pair
            const more = here.isMole ? this.next.worth : worthOf([...pack, here.item]);
            setText('card-worth', Math.round(more - worthOf(pack)));
            setText('card-slots', slotsIn(names, here.item.name));
        }
        if(here?.isMole) this.renderOffer();
        else this.renderHabit(here?.item.name);
        this.renderSwap();
        const isToSwap = isTooMuch && !isChoosing && this.canFit;
        const take = isToSwap || here?.isMole ? 'Swap' : 'Take';
        setText('take-label', here ? take : 'Drop');
        setText('leave', here ? 'Leave' : 'Back');
        const isWaiting = isChoosing && (isTooMuch || !this.isChange);
        $('take').disabled = isWaiting || !this.canFit;
        this.placeCard();
    }

    /** The card stands in the middle of the window, on whole drawn pixels. */
    placeCard() {
        const pixel = pagePixel();
        const room = innerWidth - $('card').offsetWidth;
        $('card').style.left = `${Math.floor(room / 2 / pixel) * pixel}px`;
    }

    renderOffer() {
        $('card-habit').hidden = false;
        $('card-habit').title = `Swaps a ${MOLE.wants} for a ${MOLE.gives}`;
        const $parts = [thingOf(MOLE.wants), Icons.img('next'), thingOf(MOLE.gives)];
        $('card-habit').replaceChildren(...$parts);
    }

    renderHabit(name) {
        const [habit] = Object.entries(FINDS[name]?.habit ?? {});
        // while things are picked, the line tells about the thing under the marker instead
        $('card-habit').hidden = habit === undefined || this.isChoosing;
        $('card-habit').title = '';
        if(!habit) return;
        const [key, value] = habit;
        const { icon, text } = HABITS[key];
        $('card-habit').replaceChildren(Icons.img(icon), make('span', '', text(value)));
    }

    /** The thing under the marker: what putting it down would cost, free and end. */
    renderSwap() {
        const thing = this.dive.pack[this.cursor];
        $('card-swap').hidden = !this.isChoosing || !thing;
        if($('card-swap').hidden) return;
        const { pack } = this.dive;
        const { name } = thing;
        const { habit = {} } = FINDS[name];
        const slots = slotsIn(pack.map(one => one.name), name);
        const worth = worthOf(pack) - worthOf(pack.filter(one => one !== thing));
        const $habits = Object.keys(habit).map(key => Icons.img(HABITS[key].icon));
        $('card-swap').replaceChildren(
            Icons.img('down'),
            thingOf(name),
            countOf('coin', Math.round(worth), 'Worth at the camp'),
            countOf('slot', slots, 'Slots it takes'),
            ...$habits
        );
    }
    //#endregion
}

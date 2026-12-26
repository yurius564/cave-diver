/** The panels that stop the cave: pause with the sound, the end of a dive, won, the house, the forge, the lift. */

/** What each thing of the forge is good for, in two to five words. */
const WARE_WORDS = {
    tank: 'More air for diving',
    pack: 'Carry more things home',
    boots: 'Soft landings, high jumps',
    lamp: 'Light reaches further',
    helmet: 'Stops falling stones',
    suit: 'Saves air in harsh layers',
    fins: 'Swim faster, resist whirls',
    lift: 'Ride down to lit fires',
    rope: 'One more to hang'
};
class Menus {
    static CARRIED = 350;        // ms a new panel does not listen: a key may still be held from playing
    static STEPS = {
        a: -1, arrowleft: -1, w: -1, arrowup: -1,
        d: 1, arrowright: 1, s: 1, arrowdown: 1
    };

    constructor(game) {
        this.game = game;
        this.name = null;
        this.canClose = false;
    }

    get dive() {
        return this.game.dive;
    }

    get isOpen() {
        return this.name !== null;
    }

    //#region [Opening and closing]
    /** buttons: { label, work, stays }: the first is the one to press; `stays` keeps the panel open. */
    open(name, title, parts, buttons, canClose = true) {
        this.name = name;
        this.canClose = canClose;
        this.openedAt = performance.now();
        this.game.letGo();
        $('menu').dataset.name = name;
        $('menu-title').textContent = title;
        $('menu-body').replaceChildren(...parts);
        $('menu-buttons').replaceChildren(...buttons.map(button => this.buttonOf(button)));
        $('menu').hidden = false;
        $('menu-buttons').firstElementChild.focus();
        this.snap();
    }

    /** Again after every change of what the panel shows. */
    snap() {
        if(this.isOpen) snapAll($('sheet'));
    }

    buttonOf({ label, work, stays = false }) {
        const $button = make('button', '', make('span', '', label));
        $button.onclick = () => {
            if(performance.now() - this.openedAt < Menus.CARRIED) return;
            if(!stays) this.close();
            work?.($button);
        };
        return $button;
    }

    close() {
        this.name = null;
        $('menu').hidden = true;
        document.activeElement?.blur();
    }

    /** Arrows walk over the buttons, E and Enter press, Esc goes back. */
    onKey(key) {
        if(key === 'escape' || key === 'p') {
            const isEarly = performance.now() - this.openedAt < Menus.CARRIED;
            if(this.canClose && !isEarly) this.close();
            return;
        }
        if(key === 'e') document.activeElement?.click();
        const step = Menus.STEPS[key];
        const isSlider = document.activeElement?.type === 'range';
        const isAlongSlider = isSlider && ['a', 'd', 'arrowleft', 'arrowright'].includes(key);
        if(!step || isAlongSlider) return;
        const $all = [...$('menu').querySelectorAll('button:not(:disabled), input')];
        const at = $all.indexOf(document.activeElement);
        $all[(at + step + $all.length) % $all.length]?.focus();
    }

    /** A second press is needed: another cave ends this one for good. */
    get anotherCave() {
        const work = $button => {
            if($button.dataset.isSure) {
                this.close();
                this.game.digAnother();
                return;
            }
            $button.dataset.isSure = 'yes';
            $button.firstElementChild.textContent = 'End this one?';
            this.snap();
        };
        return { label: 'New cave', work, stays: true };
    }
    //#endregion

    //#region [Parts]

    /** The whole run in numbers. */
    factsRow() {
        const { dive } = this;
        const { finds, spoiled } = this.game.facts;
        return make(
            'div', 'facts',
            countOf('climb', dive.dives, 'Dives'),
            countOf('coin', dive.earned, 'Coins earned in this cave'),
            countOf('depth', `${dive.deepest}/${dive.cave.meters}`, 'Deepest point, in meters'),
            countOf('pack', finds, 'Finds taken'),
            countOf('breaks', spoiled, 'Finds broken or melted'),
            countOf('crown', `${dive.museum.length}/${dive.trophies.length}`, 'Trophies on the shelf')
        );
    }

    goalLine() {
        const isOver = this.dive.result !== null;
        const parts = isOver ? ['The core is up'] : Game.goalParts(this.dive);
        return make('p', 'goal', ...parts);
    }

    soundRow() {
        const { sounds } = this.game;
        const $slider = make('input');
        $slider.type = 'range';
        $slider.id = 'volume';
        $slider.title = 'Sound (N)';
        $slider.max = 100;
        const $icon = make('span');
        const show = () => {
            $slider.value = Math.round(sounds.volume * 100);
            $slider.style.setProperty('--part', `${$slider.value}%`);
            $icon.replaceChildren(Icons.img(sounds.volume > 0 ? 'sound' : 'mute'));
        };
        $slider.oninput = () => {
            sounds.setVolume(Number($slider.value) / 100);
            show();
        };
        this.showSound = show;
        show();
        return make('label', 'sound', $icon, $slider);
    }
    //#endregion

    //#region [Panels]
    pause() {
        const parts = [this.goalLine(), this.factsRow(), this.soundRow()];
        this.open('pause', 'Cave Diver', parts, [{ label: 'Go on' }, this.anotherCave]);
    }

    facts() {
        this.open('facts', 'This cave', [this.factsRow()], [{ label: 'Back' }]);
    }

    /** The pack stayed where you fell. */
    fainted() {
        const { bag, dives } = this.dive;
        const words = bag ? `The pack waits at ${bag.y - CAVE.surface} m` : 'Nothing was lost';
        const { deepest } = this.game.facts;
        const $depth = countOf('depth', deepest, 'Deepest point of the dive, in meters');
        const parts = [make('p', '', words), make('div', 'facts', $depth)];
        this.open('fainted', `Fainted in dive ${dives}`, parts, [{ label: 'Go on' }]);
    }

    won() {
        const parts = [make('b', 'core'), make('p', '', `Up in dive ${this.dive.dives}`), this.factsRow()];
        const newCave = { label: 'New cave', work: () => this.game.digAnother() };
        const walkOn = { label: 'Walk on', work: () => this.unloadRest() };
        this.open('won', 'The core is up', parts, [walkOn, newCave]);
    }

    /** What came up with the core is unloaded after the good news. */
    unloadRest() {
        if(this.dive.pack.length > 0) this.unload();
    }
    //#endregion

    //#region [House]
    /** Every kind in the pack is sold or kept: a press on it changes that. Afterwards `then` goes on. */
    unload(then) {
        const $total = make('div', 'facts');
        const $kinds = make('div', 'kinds-of-things');
        const work = () => {
            this.game.prizes = [];
            this.dive.unload();
            this.game.takeEvents();
            this.game.save();
            then?.();
        };
        this.open('unload', 'Unload', [$kinds, $total], [{ label: 'Done', work }]);
        this.fillUnload($kinds, $total);
    }

    fillUnload($kinds, $total) {
        const { dive } = this;
        const kinds = dive.kindsInPack();
        const buttons = kinds.map(({ name, count, worth, choice, isWanted }) => {
            const isKept = choice === 'keep';
            const $kind = this.kindButton({ name, count, worth, isWanted });
            $kind.classList.toggle('kept', isKept);
            $kind.append(Icons.img(isKept ? 'keep' : 'sell'));
            $kind.title += isKept ? ': goes into the house' : ': is sold';
            $kind.onclick = () => {
                dive.setChoice(name, isKept ? 'sell' : 'keep');
                this.fillUnload($kinds, $total);
            };
            return $kind;
        });
        Menus.replaceKinds($kinds, buttons);
        const sold = kinds.filter(({ choice }) => choice === 'sell');
        const coins = sold.reduce((sum, { worth }) => sum + worth, 0);
        const kept = kinds.filter(({ choice }) => choice === 'keep');
        const count = kept.reduce((sum, one) => sum + one.count, 0);
        const $coins = countOf('sell', `+${coins}`, 'Coins for what is sold');
        const $count = countOf('keep', count, 'Things to keep');
        const $prizes = this.game.prizes.map(({ name, earned }) => countOf(name, `+${earned}`, `Paid for the ${name}`));
        $total.replaceChildren(...$prizes, $coins, $count);
        this.snap();
    }

    /** What is kept. A press sells one of a kind; geodes only pay in pairs. */
    house() {
        if(this.dive.pack.length > 0) {
            this.unload(() => this.house());
            return;
        }
        this.receipt = this.dive.keepReceipt();
        this.$wallet = make('div', 'facts');
        const parts = [make('div', 'kinds-of-things'), this.$wallet];
        this.open('house', 'House', parts, this.doneAndUndo(() => this.fillHouse()));
        this.fillHouse();
    }

    fillHouse() {
        const { dive } = this;
        const wanted = dive.wanted();
        const counts = Object.entries(dive.house.counts);
        const buttons = counts.map(([name, count]) => {
            const some = name === 'geode' ? Math.min(2, count) : 1;
            const items = dive.house.kept.filter(item => item.name === name);
            // the least worth goes first
            const next = items.toSorted((a, b) => a.worth - b.worth).slice(0, some);
            const worth = Math.round(worthOf(next));
            const $kind = this.kindButton({ name, count, worth, isWanted: wanted.has(name) });
            $kind.append(Icons.img('sell'));
            $kind.title += some === 1 ? ': sell one' : ': sell two';
            $kind.onclick = () => {
                dive.sellKept(name, some);
                this.game.takeEvents();
                this.fillHouse();
            };
            return $kind;
        });
        const $kinds = $('menu-body').querySelector('.kinds-of-things');
        Menus.replaceKinds($kinds, buttons);
        if(buttons.length === 0) $kinds.append(Icons.img('keep'), '0');
        this.$wallet.replaceChildren(countOf('coin', dive.coins, 'Your coins'));
        this.showUndo();
    }

    /** Picture, number and worth of a kind; a mark when the next equipment asks for it. */
    kindButton({ name, count, worth, isWanted }) {
        const $thing = make('span', 'count', thingOf(name), make('b', '', String(count)));
        const $kind = make('button', 'kind-button', $thing, countOf('coin', worth, 'Worth'));
        $kind.classList.toggle('wanted', isWanted);
        $kind.dataset.kind = name;
        $kind.title = LABELS[name] ?? name;
        if(isWanted) $kind.title += ' (the next equipment needs it)';
        return $kind;
    }

    /** New buttons for the old ones; the one that was pressed keeps the focus. */
    static replaceKinds($kinds, buttons) {
        const { kind } = document.activeElement?.dataset ?? {};
        $kinds.replaceChildren(...buttons);
        const $same = buttons.find($button => $button.dataset.kind === kind);
        if($same) $same.focus();
        else if(kind) $('menu-buttons').firstElementChild.focus();
    }

    doneAndUndo(fill) {
        return [{ label: 'Done' }, { label: 'Undo', work: () => this.undo(fill), stays: true }];
    }

    /** Everything as it was when the panel was opened. */
    undo(fill) {
        this.dive.giveBack(this.receipt);
        this.receipt = this.dive.keepReceipt();
        this.game.save();
        fill();
    }

    showUndo() {
        $('menu-buttons').lastElementChild.disabled = this.dive.coins === this.receipt.coins;
        this.game.refresh();
        this.snap();
    }
    //#endregion

    //#region [Lift]
    /** Every layer with fires that was reached: the lift goes to those where one was lit. The deepest is ready to press. */
    lift() {
        const { dive } = this;
        const { landings } = dive;
        const ride = layer => {
            this.close();
            dive.rideDown(layer);
            this.game.takeEvents();
        };
        const deepest = Math.max(dive.layersSeen, landings[0] ?? 0);
        const reached = LAYERS.map((layer, index) => index).filter(index => index <= deepest && dive.hasFireIn(index));
        const $landings = reached.map(layer => {
            const isLit = landings.includes(layer);
            const $number = make('span', '', String(layer + 1));
            const $landing = make('button', 'landing', Icons.img(LAYERS[layer].name), $number);
            $landing.title = isLit ? `Down to the fire in layer ${layer + 1}` : `No fire lit in layer ${layer + 1}`;
            $landing.dataset.landing = layer;
            $landing.classList.toggle('deepest', layer === landings[0]);
            $landing.disabled = !isLit;
            $landing.onclick = () => ride(layer);
            return $landing;
        });
        const $hint = make('p', 'lift-hint', Icons.img('fires'), make('span', '', 'Goes to the fires you lit'));
        this.open('lift', 'Lift', [$hint, make('div', 'landings', ...$landings)], [{ label: 'Back' }]);
        $landings[reached.indexOf(landings[0])]?.focus();
    }
    //#endregion

    //#region [Forge]
    /** The pack is unloaded first. What is bought here can be given back until you leave. */
    shop() {
        if(this.dive.pack.length > 0) {
            this.unload(() => this.shop());
            return;
        }
        this.receipt = this.dive.keepReceipt();
        this.$wallet = make('div', 'facts wallet');
        const parts = [this.$wallet, make('div', 'wares')];
        this.open('shop', 'Forge', parts, this.doneAndUndo(() => this.fillShop()));
        this.fillShop();
    }

    fillShop() {
        const { dive } = this;
        this.$wallet.replaceChildren(countOf('coin', dive.coins, 'Your coins'));
        const $wares = $('menu-body').querySelector('.wares');
        const names = Object.keys(GEAR);
        const focused = [...$wares.children].indexOf(document.activeElement);
        $wares.replaceChildren(...names.map(name => this.wareOf(name)), this.ropeWare());
        if(focused >= 0) $wares.children[focused].focus();
        this.showUndo();
    }

    /** What it is now and what it would be, the levels it has, the coins and ores of the next step. */
    wareOf(name) {
        const { dive } = this;
        const level = dive.gear[name];
        const hasNext = dive.stepOf(name) !== null;
        const next = hasNext ? this.measure(name, level + 1) : '';
        const $change = this.changeOf(this.measure(name, level), next);
        const $costs = hasNext ? this.costsOf(dive.priceOf(name), dive.needsOf(name)) : [];
        const parts = { title: GEAR[name].name, $change, $costs, $pips: this.pipsOf(name) };
        const $ware = this.ware(name, parts, dive.canBuy(name), () => dive.buy(name));
        $ware.classList.toggle('finished', !hasNext);
        return $ware;
    }

    changeOf(now, next) {
        return make('span', 'change', make('span', '', now), make('b', '', next));
    }

    ropeWare() {
        const { dive } = this;
        const $change = this.changeOf(String(dive.ropes), String(dive.ropes + 1));
        const parts = { title: 'Rope', $change, $costs: this.costsOf(ROPE.price, []), $pips: make('span', 'pips') };
        return this.ware('rope', parts, dive.coins >= ROPE.price, () => dive.buyRope());
    }

    /** The coins, then every ore as "has/needs"; what is missing has another color. */
    costsOf(price, needs) {
        const $price = countOf('coin', price, 'Price');
        $price.classList.toggle('missing', this.dive.coins < price);
        const $needs = needs.map(({ name, has, count }) => {
            const $need = make('span', 'count', thingOf(name), make('b', '', `${Math.min(has, count)}/${count}`));
            $need.title = `${LABELS[name] ?? name}: ${has} of ${count}`;
            $need.classList.toggle('missing', has < count);
            return $need;
        });
        return [$price, ...$needs];
    }

    /** The picture on the left; beside it name, change and costs over the words and the levels. */
    ware(name, { title, $change, $costs, $pips }, canBuy, work) {
        const $picture = make('span', 'ware-picture', thingOf(`${name}Ware`));
        const $numbers = make('span', 'ware-line', make('span', 'ware-name', title), $change, make('span', 'costs', ...$costs));
        const $words = make('span', 'ware-line', make('span', 'ware-words', WARE_WORDS[name]), $pips);
        const $ware = make('button', 'ware', $picture, make('span', 'ware-lines', $numbers, $words));
        $ware.dataset.ware = name;
        $ware.disabled = !canBuy;
        $ware.onclick = () => {
            work();
            this.game.takeEvents();
            this.fillShop();
        };
        return $ware;
    }

    /** The number a level stands for: seconds of air, slots, tiles of a safe fall, tiles of light, stones, percent,
     *  the layers the lift goes to. */
    measure(name, level) {
        const value = GEAR[name].values[level];
        switch(name) {
            case 'boots': return String(FALL.safe + value);
            case 'lamp': return String(Math.round(value / CELL));
            case 'suit':
            case 'fins': return `${Math.round(value * 100)}%`;
            case 'lift': return value === 0 ? '-' : String(this.dive.litLayers.length);
            default: return String(value);
        }
    }

    /** One pip for every level of the gear, the bought ones lit. */
    pipsOf(name) {
        const $pips = make('span', 'pips');
        GEAR[name].values.slice(1).forEach((value, index) => {
            const $pip = make('i');
            $pip.classList.toggle('on', index < this.dive.gear[name]);
            $pips.append($pip);
        });
        return $pips;
    }
    //#endregion
}

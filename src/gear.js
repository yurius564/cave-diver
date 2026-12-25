/** What the camp makes for coins and ores: what each step does, what it costs and which things it asks for. */

const GEAR = {
    tank  : { name: 'Air tank', unit: 's', values: [190, 280, 340, 550], steps: [
        { coins: 80, needs: { coal: 4 } },
        { coins: 250, needs: { silver: 8 } },
        { coins: 450, needs: { cobalt: 8 } }
    ] },
    pack  : { name: 'Pack', unit: '', values: [12, 16, 20, 24], steps: [
        { coins: 120, needs: { copper: 6 } },
        { coins: 600, needs: { silver: 10 } },
        { coins: 700, needs: { gem: 6 } }
    ] },
    // softer landings, higher jumps, and a better hold on ice
    boots : { name: 'Boots', unit: '', values: [0, 1, 2, 3], steps: [
        { coins: 30, needs: { copper: 3 } },
        { coins: 100, needs: { silver: 6 } },
        { coins: 220, needs: { cobalt: 5 } }
    ] },
    // pixels of light
    lamp  : { name: 'Lamp', unit: '', values: [70, 86, 104, 126], steps: [
        { coins: 30, needs: { coal: 5 } },
        { coins: 90, needs: { gold: 6 } },
        { coins: 220, needs: { gem: 4 } }
    ] },
    // stones and icicles of a dive that do nothing
    helmet: { name: 'Helmet', unit: '', values: [0, 1, 2, 3], steps: [
        { coins: 50, needs: { copper: 6 } },
        { coins: 150, needs: { silver: 8 } },
        { coins: 300, needs: { cobalt: 6 } }
    ] },
    // the part of what gas, frost and heat add to the air that it keeps away
    suit  : { name: 'Suit', unit: '', values: [0, 0.35, 0.6, 0.8], steps: [
        { coins: 110, needs: { silver: 6 } },
        { coins: 280, needs: { gold: 8 } },
        { coins: 480, needs: { ruby: 5 } }
    ] },
    // the part a swimmer is faster, and a whirl weaker
    fins  : { name: 'Fins', unit: '', values: [0, 0.25, 0.5], steps: [
        { coins: 60, needs: { cork: 2 } },
        { coins: 180, needs: { gold: 6 } }
    ] },
    // 1: it rides down to every layer where a fire was lit
    lift  : { name: 'Lift', unit: '', values: [0, 1], steps: [
        { coins: 100, needs: { iron: 2 } }
    ] }
};

/** The levels somebody has, and what the next one asks for. */
class Gear {
    /** Nothing bought yet. */
    static none() {
        return Object.fromEntries(Object.keys(GEAR).map(name => [name, 0]));
    }

    /** Levels from a save, also from one of older rules: what is missing or makes no sense counts as not bought. */
    static from(kept) {
        const levels = Gear.none();
        for(const [name, { steps }] of Object.entries(GEAR)) {
            const level = kept?.[name];
            if(Number.isInteger(level) && level > 0) levels[name] = Math.min(level, steps.length);
        }
        return levels;
    }

    static valueOf(levels, name) {
        return GEAR[name].values[levels[name]];
    }

    /** { coins, needs } of the next step, or null when there is none. */
    static nextStep(levels, name) {
        return GEAR[name].steps[levels[name]] ?? null;
    }
}

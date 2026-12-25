/** With which equipment can the core be brought up at all? node tests/core.js <from> <count>
 *  lift: the deepest layer with a lit fire, 0 for no lift */
const { Cave } = require('./load.js');
const game = require('./choice-game.js');

const SETS = [
    { tank: 1, lift: 2 }, { tank: 2, lift: 0 }, { tank: 2, lift: 2 }, { tank: 2, lift: 2, suit: 1 }, { tank: 2, lift: 4, suit: 1 },
    { tank: 3, lift: 0 }, { tank: 3, lift: 2, suit: 1 }, { tank: 3, lift: 4, suit: 1 }, { tank: 3, lift: 6, suit: 2 }
];
const from = Number(process.argv[2] ?? 1000);
for(let seed = from; seed < from + Number(process.argv[3] ?? 10); seed++) {
    const dive = game.start(seed);
    const fits = SETS.map(({ lift, ...set }) => {
        Object.assign(dive.gear, { pack: 2, tank: 0, suit: 0 }, set, { lift: lift > 0 ? 1 : 0 });
        const isLit = ({ kind, y }) => kind === 'camp' && Cave.layerIndexAt(y) <= lift;
        dive.lit = new Set(dive.cave.things.keys().filter(index => isLit(dive.cave.things[index])));
        dive.rest();
        return game.canFetchCore(dive) ? 1 : 0;
    });
    console.log(JSON.stringify({ seed, fits }));
}

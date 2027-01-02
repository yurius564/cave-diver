/** Loads the browser scripts of the rules into Node: they share globals, so they run as one script. */
const fs = require('fs');
const path = require('path');

const folder = path.join(__dirname, '..', 'src');
const files = ['finds.js', 'gear.js', 'house.js', 'dangers.js', 'features.js', 'ruins.js', 'cave.js', 'moves.js', 'diver.js', 'sight.js', 'hazards.js', 'dive.js'].filter(file => fs.existsSync(path.join(folder, file)));
const source = files.map(file => fs.readFileSync(path.join(folder, file), 'utf8')).join('\n');
const names = ['Cave', 'CAVE', 'LAYERS', 'MOVES', 'FINDS', 'CONTENT', 'MOLE', 'CALM', 'DANGERS', 'DangerPlacer', 'HELPS', 'PIT', 'KEEP_OFF', 'FIRES', 'PLENTY', 'Gear', 'GEAR', 'House', 'slotsIn', 'slotsOf', 'worthOf', 'loadOf', 'Diver', 'CELL', 'BODY', 'FALL', ...(files.includes('hazards.js') ? ['Dive', 'Hazards', 'WIND', 'SAFE_TIME', 'Sight', 'FIRE', 'REGROW', 'HEARTS', 'AIR_USE', 'REST_MELT', 'TREASURES', 'STATIONS', 'ROPE', 'VAULT'] : [])];
// a plain function, not a script of its own: the bots run three times as fast
const load = new Function('console', `${source}\nreturn { ${names.join(', ')} };`);
module.exports = load(console);

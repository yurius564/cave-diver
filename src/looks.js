/** How the game is drawn: flat silhouettes in two or three tones under rings of lamp light.
 *  zones, one for every layer. rock: the silhouettes, stone: shapes in it, moss and edge: where it ends,
 *  far and back: two walls behind the open places. */
const LOOK = {
    zones: [
        { rock: '#14373d', stone: '#1b4449', moss: '#8ed081', edge: '#4f9d78', far: '#3b8a83', back: '#2f7672' },
        { rock: '#16285a', stone: '#1d3269', moss: '#a5d4f7', edge: '#5f92d6', far: '#4477bd', back: '#3866a8' },
        { rock: '#3d2a18', stone: '#4a3420', moss: '#f0c27a', edge: '#c98a4a', far: '#8a5c34', back: '#76502e' },
        { rock: '#26343c', stone: '#2f404a', moss: '#d0e4dc', edge: '#8fb0ae', far: '#5f7f84', back: '#547378' },
        { rock: '#26301a', stone: '#2f3b20', moss: '#d8e87a', edge: '#9ab04a', far: '#5f7436', back: '#52652f' },
        { rock: '#1c3c58', stone: '#24496a', moss: '#f0fcff', edge: '#a4dcec', far: '#6aaac8', back: '#5c9aba' },
        { rock: '#1e1030', stone: '#271540', moss: '#c9a3ff', edge: '#7a5ab8', far: '#3e2a66', back: '#352458' },
        { rock: '#3a3222', stone: '#463d2a', moss: '#f4e0a0', edge: '#c8ac62', far: '#8a7a48', back: '#7c6d40' },
        { rock: '#3a1414', stone: '#4a1a1a', moss: '#ffb070', edge: '#d0603a', far: '#8a2e2e', back: '#762828' }
    ],
    sky: ['#f7a98a', '#fbc496', '#fddca6', '#fdeec4'],
    grass: { blade: '#b9e08a', main: '#6fb86a', dark: '#4a9a66' },
    water: { top: '#d8fbf2', main: '#58c9cf' },
    wood: { light: '#e0aa6a', main: '#b0713f', dark: '#6b3f33' },
    light: { color: [12, 18, 48], levels: [0, 46, 92, 138, 180], seen: 180, unseen: 255 },
    panel: { fill: '#14224d', line: '#4477bd' }
};

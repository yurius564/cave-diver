/** Small icons for the panels, drawn by hand as rows of letters: one letter a pixel, '.' is empty. */

const ICON_COLORS = {
    k: '#0c1230',
    w: '#ffffff',
    r: '#ee5a52',
    R: '#ff9a78',
    d: '#a83250',
    y: '#ffd75a',
    a: '#d08a30',
    E: '#ffe6b0',
    e: '#ff9a4a',
    c: '#4fb8e6',
    C: '#a5e8fa',
    b: '#2a7fb8',
    n: '#6b3f33',
    q: '#b0713f',
    Q: '#e0aa6a',
    m: '#2a3d73',
    s: '#56648f',
    S: '#b3c0e0',
    g: '#5f7436',
    h: '#9ab04a',
    G: '#d8e87a',
    p: '#9a78e0'
};

const ICONS = {
    sun: [
        '.........',
        '....y....',
        '.y.....y.',
        '...yyy...',
        'y..yEy..y',
        '...yyy...',
        '.y.....y.',
        '....y....',
        '.........'
    ],
    core: [
        '....E....',
        '...EeE...',
        '.y.Eee.y.',
        '.yaEeeya.',
        '.eaEeeae.',
        '.eaEeeae.',
        '.deeeeed.',
        '..ddddd..'
    ],
    next: [
        '......',
        '.S....',
        '.SS...',
        '.SSS..',
        '.SS...',
        '.S....',
        '......',
        '......'
    ],
    slot: [
        '........',
        '.SSSSSS.',
        '.S....S.',
        '.S....S.',
        '.S....S.',
        '.S....S.',
        '.SSSSSS.',
        '........'
    ],
    airUsed: [
        '.......',
        '..sss..',
        '.s...s.',
        '.s...s.',
        '.s...s.',
        '..sss..',
        '.......'
    ],
    breaks: [
        '.........',
        '..www....',
        '.wwww.S..',
        '.www.SSS.',
        '.wwww.SS.',
        '.www.SSS.',
        '..www.SS.',
        '.....SS..',
        '.........'
    ],
    sinks: [
        '.........',
        '..SSSSS..',
        '..SSSSS..',
        '....S....',
        '.S..S..S.',
        '..S.S.S..',
        '...SSS...',
        '....S....',
        '.........'
    ],
    floats: [
        '.........',
        '....Q....',
        '...QQQ...',
        '..Q.Q.Q..',
        '.Q..Q..Q.',
        '....Q....',
        '..QQQQQ..',
        '..QQQQQ..',
        '.........'
    ],
    melts: [
        '.........',
        '.CCCCCCC.',
        '.CwCCCCC.',
        '.CC.CC.C.',
        '..C..C...',
        '.....C...',
        '..c......',
        '..c..c...',
        '.........'
    ],
    leaks: [
        '.........',
        '..ccc....',
        '.cwcc.c..',
        '.cccc....',
        '.cccc..c.',
        '..cc.....',
        '......c..',
        '....c....',
        '.........'
    ],
    low: [
        '.........',
        '.rrrrrrr.',
        '.........',
        '....w....',
        '...www...',
        '..w.w.w..',
        '....w....',
        '....w....',
        '.........'
    ],
    breath: [
        '.........',
        '...GG..C.',
        '..GhhG...',
        '.GhhhhGC.',
        '.hhghhhh.',
        '.hhhhghh.',
        '.sssssss.',
        '..sssss..',
        '.........'
    ],
    pair: [
        '.........',
        '.........',
        '.SS...SS.',
        'SppS.SppS',
        'SppS.SppS',
        '.SS...SS.',
        '.........',
        '.........',
        '.........'
    ],
    fires: [
        '.........',
        '..e...e..',
        '..e...e..',
        '.ee..ee..',
        '.eye.eye.',
        '.eye.eye.',
        '.eye.eye.',
        '..e...e..',
        '.........'
    ],
    irons: [
        '.........',
        '.ww...ww.',
        '.rr...cc.',
        '.rr...cc.',
        '.rr...cc.',
        '.rrr.ccc.',
        '..rrccc..',
        '...rcc...',
        '.........'
    ],
    walk: [
        '...........',
        '...w...w...',
        '..w.....w..',
        '.wwwwwwwww.',
        '..w.....w..',
        '...w...w...',
        '...........'
    ],
    jump: [
        '.........',
        '....w....',
        '...www...',
        '..w.w.w..',
        '....w....',
        '....w....',
        '.........',
        '.wwwwwww.',
        '.........'
    ],
    climb: [
        '.........',
        '....w....',
        '...www...',
        '..w.w.w..',
        '....w....',
        '..w.w.w..',
        '...www...',
        '....w....',
        '.........'
    ],
    depth: [
        '.........',
        '.sssssss.',
        '....y....',
        '....y....',
        '..y.y.y..',
        '...yyy...',
        '....y....',
        '.sssssss.',
        '.........'
    ],
    up: [
        '.......',
        '...w...',
        '..www..',
        '.w.w.w.',
        '...w...',
        '...w...',
        '.......'
    ],
    down: [
        '.......',
        '...w...',
        '...w...',
        '.w.w.w.',
        '..www..',
        '...w...',
        '.......'
    ],
    heart: [
        '.........',
        '.Rr...rr.',
        '.Rrr.rrr.',
        '.rrrrrrd.',
        '..rrrrd..',
        '...rrd...',
        '....d....',
        '.........'
    ],
    heartLost: [
        '.........',
        '.ss...ss.',
        '.smm.mmm.',
        '.mmmmmmm.',
        '..mmmmm..',
        '...mmm...',
        '....m....',
        '.........'
    ],
    coin: [
        '........',
        '..yyya..',
        '.yywyya.',
        '.ywyyya.',
        '.yyyyya.',
        '.yyyyaa.',
        '..aaaa..',
        '........'
    ],
    rope: [
        '........',
        '.QQQQQQ.',
        'qqqqqqqq',
        '.nnnnnn.',
        '.QQQQQQ.',
        'qqqqqqqq',
        '......q.',
        '......Q.'
    ],
    air: [
        '.......',
        '..CCc..',
        '.Cwccc.',
        '.Ccccb.',
        '.ccccb.',
        '..cbb..',
        '.......'
    ],
    map: [
        '.........',
        '.EEEEEEE.',
        '.EqqEEEE.',
        '.EEEqErE.',
        '.EEEEqEE.',
        '.EEEErqq.',
        '.EEEEEEE.',
        '.........'
    ],
    sound: [
        '.........',
        '.......S.',
        '...S..S.S',
        '.SSS..S.S',
        '.SSS..S.S',
        '...S..S.S',
        '.......S.',
        '.........'
    ],
    mute: [
        '.........',
        '.........',
        '...S.r.r.',
        '.SSS..r..',
        '.SSS.r.r.',
        '...S.....',
        '.........',
        '.........'
    ],
    pause: [
        '.......',
        '.......',
        '.SS.SS.',
        '.SS.SS.',
        '.SS.SS.',
        '.SS.SS.',
        '.SS.SS.',
        '.......'
    ],
    tank: [
        '.........',
        '...SSs...',
        '....s....',
        '..Ccccb..',
        '..Cwccb..',
        '..Ccccb..',
        '..Ccccb..',
        '..cccbb..',
        '.........'
    ],
    pack: [
        '.........',
        '...qqq...',
        '..q...q..',
        '.QQQQQqq.',
        '.Qqqqqqn.',
        '.Qqyyqqn.',
        '.Qqqqqqn.',
        '.qqqqqnn.',
        '.........'
    ],
    // the pack that was left where you fell, on the map
    fallen: [
        '...kkkkk...',
        '..kkqqqkk..',
        '.kkqkkkqkk.',
        'kkQQQQQQQkk',
        'kQQQQQQQQqk',
        'kqqwwwwwqnk',
        'kqqwkwkwqnk',
        'kqqwwwwwqnk',
        'kqqqwkwqqnk',
        'kqqqqqqqqnk',
        'kknnnnnnnkk',
        '.kkkkkkkkk.'
    ],
    boots: [
        '.........',
        '..QQ.....',
        '..Qq.....',
        '..Qq.....',
        '..Qqq....',
        '..Qqqqq..',
        '..nnnnnn.',
        '.........'
    ],
    lamp: [
        '.........',
        '....q....',
        '..qQQQq..',
        '...yEa...',
        '..yEwya..',
        '..yEwya..',
        '...yya...',
        '..qqqqq..',
        '.........'
    ],
    roots: [
        '.........',
        '......G..',
        '....GGh..',
        '...GGh...',
        '..Ghh....',
        '..h......',
        '.q.......',
        '.........'
    ],
    lakes: [
        '.........',
        '....c....',
        '...Ccc...',
        '..Cwccc..',
        '..Ccccb..',
        '..ccccb..',
        '...cbb...',
        '.........'
    ],
    narrows: [
        '.........',
        '.Q.....Q.',
        '.QQ...qq.',
        '.QQq.Qqq.',
        '.QQq.Qqq.',
        '.Qq...qq.',
        '.q.....q.',
        '.........'
    ],
    gas: [
        '.........',
        '...GGh...',
        '...Ghh...',
        '.GGhhhhh.',
        '.Ghhhhhg.',
        '.hhhhhgg.',
        '.........'
    ],
    dark: [
        '.........',
        '...ppp...',
        '..pwp....',
        '..pp.....',
        '..pp.....',
        '..ppp..p.',
        '...pppp..',
        '.........'
    ],
    compass: [
        '...........',
        '...yyyya...',
        '..yEEEEEa..',
        '.yEEErEEEa.',
        '.yEEErEEEa.',
        '.yEEEkEEEa.',
        '.yEEEsEEEa.',
        '.yEEEsEEEa.',
        '..aEEEEEa..',
        '...aaaaa...',
        '...........'
    ],
    idol: [
        '.........',
        '..GGGGh..',
        '..GkGkh..',
        '..GGGGh..',
        '...hhg...',
        '..GGGGh..',
        '.GkGGhkg.',
        '.GkGhhkg.',
        '..kGhgk..',
        '..Gh.hg..',
        '.........'
    ],
    crown: [
        '...........',
        '.....y.....',
        '.y...y...y.',
        '.yy.yyy.yy.',
        '.yyyyyyyya.',
        '.yryyCyyra.',
        '.yyyyyyyya.',
        '.aaaaaaaaa.',
        '...........'
    ],
    ember: [
        '.........',
        '....e....',
        '....e....',
        '...eEe...',
        '..eEyEe..',
        '..eyyye..',
        '..deyed..',
        '.........'
    ],
    drafts: [
        '.........',
        '...www...',
        '......w..',
        '.wwwwww..',
        '.........',
        '..SSSSSS.',
        '.......S.',
        '.....SS..'
    ],
    frost: [
        '....w....',
        '.w..w..w.',
        '..wCwCw..',
        '...CwC...',
        '.wwwwwww.',
        '...CwC...',
        '..wCwCw..',
        '.w..w..w.',
        '....w....'
    ],
    ruins: [
        '.........',
        '.EEE.EEE.',
        '.yyy.yyy.',
        '..y...y..',
        '..y...y..',
        '..y...e..',
        '..y......',
        '.yyy.yyy.'
    ],
    helmet: [
        '.........',
        '...yyy...',
        '..yEyyy..',
        '.yEyyyya.',
        '.yyyyyya.',
        '.yyyyyya.',
        'aaaaaaaaa',
        '.........',
        '.........'
    ],
    suit: [
        '.........',
        '..C...C..',
        '.CCcccCC.',
        '.CcccccC.',
        '.c.ccc.c.',
        '...ccc...',
        '...c.c...',
        '...b.b...',
        '.........'
    ],
    fins: [
        '.........',
        '..GG.....',
        '..Gh.....',
        '..Ghh....',
        '..Ghhh...',
        '..Ghhhh..',
        '..GhGhGh.',
        '..hhhhhh.',
        '.........'
    ],
    lift: [
        '.qqqqqqq.',
        '.q..y..q.',
        '.q..y..q.',
        '.q.nnn.q.',
        '.q.n.n.q.',
        '.q.QQQ.q.',
        '.q.qqq.q.',
        '.q.....q.',
        '.........'
    ],
    house: [
        '.........',
        '....r....',
        '...rrr...',
        '..rrrrr..',
        '.rrrrrrr.',
        '..EEEEE..',
        '..EEnEE..',
        '..EEnEE..',
        '.........'
    ],
    hammer: [
        '.........',
        '..SSSSS..',
        '.SSSSSSs.',
        '.SSSSSSs.',
        '...qQ.ss.',
        '...qQ....',
        '...qQ....',
        '...qQ....',
        '...qq....'
    ],
    sell: [
        '.........',
        '.........',
        '.yyy.....',
        'yEyyy..w.',
        'yyyya.www',
        'yyyaa..w.',
        '.yaa.....',
        '.........',
        '.........'
    ],
    keep: [
        '....w....',
        '..w.w.w..',
        '...www...',
        '....w....',
        '.........',
        '.QQQQQQQ.',
        '.qqqyqqq.',
        '.nnnnnnn.',
        '.........'
    ]
};

class Icons {
    static #made = new Map();

    /** The icon as a small canvas, made once. */
    static canvas(name) {
        if(Icons.#made.has(name)) return Icons.#made.get(name);
        const rows = ICONS[name];
        const $cvn = document.createElement('canvas');
        $cvn.width = rows[0].length;
        $cvn.height = rows.length;
        const ctx = $cvn.getContext('2d');
        rows.forEach((row, y) => {
            [...row].forEach((letter, x) => {
                if(letter === '.') return;
                ctx.fillStyle = ICON_COLORS[letter];
                ctx.fillRect(x, y, 1, 1);
            });
        });
        Icons.#made.set(name, $cvn);
        return $cvn;
    }

    /** An <img> of the icon, sized on the pixel grid by --w and --h. */
    static img(name) {
        const $cvn = Icons.canvas(name);
        const $img = document.createElement('img');
        $img.src = $cvn.toDataURL();
        $img.className = 'icon';
        $img.style.setProperty('--w', $cvn.width);
        $img.style.setProperty('--h', $cvn.height);
        $img.alt = '';
        return $img;
    }
}

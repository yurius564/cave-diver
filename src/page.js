/** Small helpers for the elements of the page. */

const $ = id => document.getElementById(id);

/** Where to draw on a canvas. The pictures are small and change all the time: the processor draws them, so that the
 *  game never has to wait for the graphics part of a phone. */
function brushOf($canvas) {
    return $canvas.getContext('2d', { willReadFrequently: true });
}

/** An element with a class and children (elements or text). */
function make(tag, name = '', ...children) {
    const $element = document.createElement(tag);
    if(name) $element.className = name;
    $element.append(...children);
    return $element;
}

/** An icon with a number beside it; the words only show on hover. */
function countOf(icon, text, title) {
    const $count = make('span', 'count', Icons.img(icon), make('b', '', String(text)));
    $count.title = title;
    return $count;
}

/** The picture of a thing from the pack. */
function thingOf(name) {
    if(name === 'core') return Icons.img('core');
    // a trophy has a larger picture for the panels, and this one for the cave and the slots
    const { x, y, w, h } = ART[`${name}Find`] ?? ART[name];
    const $thing = make('b', 'ore');
    $thing.style.setProperty('--x', x);
    $thing.style.setProperty('--y', y);
    $thing.style.setProperty('--w', w);
    $thing.style.setProperty('--h', h);
    return $thing;
}

/** The style sheet cuts the pictures out of the same sheet as the cave. */
function placeSheet() {
    const { style } = document.documentElement;
    style.setProperty('--sheet-w', SHEET.w);
    style.setProperty('--sheet-h', SHEET.h);
    style.setProperty('--core-x', ART.core.x);
}
placeSheet();

/** Screen pixels of a drawn pixel of the interface; the cave may be drawn larger. */
function pagePixel() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px'));
}

/** Moves everything inside an element to the nearest drawn pixel: what stands in the middle of something may lie
 *  between two. From the outside in, because the inner ones move along. */
function snapAll($root) {
    const pixel = pagePixel();
    const $all = [$root, ...$root.querySelectorAll('*')];
    for(const $one of $all) $one.style.translate = '';
    const restOf = value => Math.round(value / pixel) * pixel - value;
    for(const $one of $all) {
        const { left, top, width } = $one.getBoundingClientRect();
        const [x, y] = [restOf(left), restOf(top)];
        const isOff = Math.abs(x) > 0.05 || Math.abs(y) > 0.05;
        if(width > 0 && isOff) $one.style.translate = `${x}px ${y}px`;
    }
}

/** Changes the text only when it is another one, so that nothing is laid out again for nothing. */
function setText(id, text) {
    if($(id).textContent !== String(text)) $(id).textContent = text;
}

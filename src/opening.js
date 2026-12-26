/** What the page shows until a cave is there: the name of the game and a bar that fills with the work. */
class Opening {
    static LONG = 100;           // drawn pixels of the bar
    static SLICE = 120;          // ms of work between two pictures of the bar
    // how full the bar is after each part, by the time it takes on a phone; the light of the cave is the rest
    static DONE = { files: 0.15, cave: 0.64, rock: 0.91 };

    constructor() {
        this.part = 0;
        const $files = [...document.querySelectorAll('script[src]')];
        let count = 0;
        const step = () => {
            count++;
            this.show(count / $files.length * Opening.DONE.files);
        };
        for(const $file of $files) $file.addEventListener('load', step);
    }

    /** The bar never goes back, and fills whole pixels only. */
    show(part) {
        this.part = Math.max(this.part, part);
        const fill = Math.round(this.part * Opening.LONG);
        document.getElementById('opening-bar').style.setProperty('--fill', fill);
    }

    /** Digs a cave and paints its rock. The bar goes on from where it is. */
    async makeCave(seed) {
        const { cave: dug, rock } = Opening.DONE;
        const cave = new Cave(seed, true);
        await this.work(cave.digging(), this.part, dug);
        await this.work(new Rock(cave).painting(), dug, rock);
        return cave;
    }

    /** Goes through the steps of a work and lets the page draw now and then. */
    async work(steps, from, to) {
        let since = performance.now();
        for(const part of steps) {
            if(performance.now() - since < Opening.SLICE) continue;
            this.show(from + (to - from) * part);
            await Opening.pause();
            since = performance.now();
        }
        this.show(to);
        await Opening.pause();
    }

    static pause() {
        return new Promise(resolve => { setTimeout(resolve); });
    }

    /** Over the game again, with an empty bar. */
    async open() {
        this.part = 0;
        this.show(0);
        document.getElementById('opening').hidden = false;
        await Opening.pause();
    }

    close() {
        document.getElementById('opening').hidden = true;
    }
}

const opening = new Opening();

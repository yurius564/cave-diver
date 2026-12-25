/** Two songs of the same speed and length that run side by side: going from one to the other only moves their volumes,
 *  so the beat never breaks. They are Opus inside scripts (SONGS), because a page opened from disk can't read files. */
class Music {
    static FADE = 0.7;          // s, about a third of the way from one song to the other
    static QUICK = 0.04;        // s, the same while the volume slider moves
    static QUIET = 0.35;        // share of the volume while the game stands still

    constructor() {
        this.mood = 'calm';
        this.isQuiet = false;
        this.volume = 0;
        this.gains = {};
        // browsers play nothing before the first click or key, and not every key counts
        const start = () => {
            if(navigator.userActivation?.hasBeenActive) this.start();
        };
        for(const type of ['pointerup', 'keydown']) addEventListener(type, start);
        document.addEventListener('visibilitychange', () => this.rest());
    }

    async start() {
        if(this.context) return;
        this.context = new AudioContext();
        const names = Object.keys(SONGS);
        const buffers = await Promise.all(names.map(name => this.read(SONGS[name].data)));
        const when = this.context.currentTime + 0.1;
        names.forEach((name, index) => {
            const { start, length } = SONGS[name];
            const gain = this.context.createGain();
            gain.gain.value = 0;
            gain.connect(this.context.destination);
            const song = this.context.createBufferSource();
            Object.assign(song, { buffer: buffers[index], loop: true, loopStart: start, loopEnd: start + length });
            song.connect(gain);
            song.start(when, start);
            this.gains[name] = gain;
        });
        this.mix();
    }

    read(text) {
        const bytes = Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
        return this.context.decodeAudioData(bytes.buffer);
    }

    /** mood: 'calm' or 'tense'; isQuiet: a menu or a pause is open */
    play(mood, isQuiet = false) {
        if(mood === this.mood && isQuiet === this.isQuiet) return;
        this.mood = mood;
        this.isQuiet = isQuiet;
        this.mix();
    }

    /** @param {number} volume 0 to 1 */
    setVolume(volume) {
        this.volume = volume;
        this.mix(Music.QUICK);
    }

    mix(fade = Music.FADE) {
        const volume = this.volume * (this.isQuiet ? Music.QUIET : 1);
        for(const name in this.gains) {
            const target = name === this.mood ? volume : 0;
            this.gains[name].gain.setTargetAtTime(target, this.context.currentTime, fade);
        }
    }

    /** Silent while the page is not in view */
    rest() {
        if(!this.context) return;
        if(document.hidden) this.context.suspend();
        else this.context.resume();
    }
}

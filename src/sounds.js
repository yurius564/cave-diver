/** One volume for the music and the effects. Effects only answer results: something taken, spoiled, earned or lost. */
class Sounds {
    static KEY = 'shaft.volume';
    static USUAL = 0.5;
    static VOICES = 2;           // players for each effect: how often it can sound at the same time
    // of the music: how loud an effect is
    static SHARE = 2 / 3;
    // what makes each effect as loud as the music
    static LEVELS = {
        take: 0.13, drop: 0.14, rope: 0.14, splash: 0.16, land: 0.22, hurt: 0.13,
        faint: 0.11, fire: 0.09, spoil: 0.14, coins: 0.10, win: 0.10
    };

    constructor() {
        const kept = localStorage.getItem(Sounds.KEY);
        this.volume = kept === null ? Sounds.USUAL : Number(kept);
        this.before = this.volume || Sounds.USUAL;
        this.voices = {};
        for(const name of Object.keys(Sounds.LEVELS)) {
            this.voices[name] = Array.from({ length: Sounds.VOICES }, () => new Audio(`assets/sfx/${name}.wav`));
        }
        this.music = new Music();
        this.music.setVolume(this.volume);
    }

    /** From 0, silent, to 1. */
    setVolume(volume) {
        this.volume = volume;
        if(volume > 0) this.before = volume;
        localStorage.setItem(Sounds.KEY, String(volume));
        this.music.setVolume(volume);
    }

    /** Silent, or back to the volume it had. */
    toggle() {
        this.setVolume(this.volume > 0 ? 0 : this.before);
    }

    play(name) {
        // browsers allow sound only after a click or a key
        if(this.volume === 0 || !navigator.userActivation?.hasBeenActive) return;
        // the one that waited longest: a new player for every sound would pile up on a phone
        const sound = this.voices[name].shift();
        this.voices[name].push(sound);
        sound.volume = this.volume * Sounds.SHARE * Sounds.LEVELS[name];
        sound.currentTime = 0;
        sound.play().catch(() => { /* a file that is blocked stays silent */ });
    }
}

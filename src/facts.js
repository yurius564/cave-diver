/** What happened in a run, dive by dive, for the panel after a dive and the facts of the cave. */
class Facts {
    constructor(kept = {}) {
        this.finds = kept.finds ?? 0;            // finds with a habit that were taken
        this.spoiled = kept.spoiled ?? 0;        // broken or melted
        this.deepest = kept.deepest ?? 0;        // of the dive that goes on
    }

    openDive() {
        this.deepest = 0;
    }

    note(dive) {
        this.deepest = Math.max(this.deepest, dive.depth);
    }

    toSave() {
        const { finds, spoiled, deepest } = this;
        return { finds, spoiled, deepest };
    }
}

/** The house at the camp: what is kept there, without a limit, and what is done with each kind on unloading. */

class House {
    constructor({ kept = [], habits = {} } = {}) {
        this.kept = kept;              // things as they lay in the pack: { name, worth }
        this.habits = habits;          // name -> 'sell' or 'keep': what was chosen last
    }

    countOf(name) {
        return this.kept.filter(item => item.name === name).length;
    }

    /** name -> how many are kept. */
    get counts() {
        const counts = {};
        for(const { name } of this.kept) counts[name] = (counts[name] ?? 0) + 1;
        return counts;
    }

    keep(items) {
        this.kept.push(...items);
    }

    /** Takes some of a kind out, the least worth first. */
    take(name, count = Infinity) {
        const some = this.kept.filter(item => item.name === name);
        some.sort((a, b) => a.worth - b.worth);
        const taken = some.slice(0, count);
        this.kept = this.kept.filter(item => !taken.includes(item));
        return taken;
    }

    toSave() {
        const { kept, habits } = this;
        return { kept, habits };
    }
}

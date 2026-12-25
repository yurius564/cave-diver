/** Playing with thumbs: a pad on the left that is dragged, jump and rope on the right. */
class Thumbs {
    static DEAD = 0.22;          // part of the pad around its middle that does nothing
    static TILT = 0.5;           // how far off an axis still counts as that axis alone

    constructor({ onJump, onRope, onMove }) {
        this.x = 0;
        this.y = 0;
        this.isFlat = false;         // points more to the side than up or down
        this.isJumping = false;
        this.onJump = onJump;
        this.onMove = onMove;
        this.bindPad();
        this.bindJump();
        $('touch-rope').onclick = onRope;
        const isPhone = matchMedia('(pointer: coarse)').matches;
        this.show(isPhone);
        const showOnTouch = event => {
            if(event.pointerType === 'touch') this.show(true);
        };
        window.addEventListener('pointerdown', showOnTouch, true);
    }

    show(isOn) {
        document.body.classList.toggle('touch', isOn);
    }

    get isShown() {
        return document.body.classList.contains('touch');
    }

    bindPad() {
        const $pad = $('pad');
        $pad.onpointerdown = event => {
            $pad.setPointerCapture(event.pointerId);
            this.finger = event.pointerId;
            this.tilt(event);
        };
        $pad.onpointermove = event => {
            if(event.pointerId === this.finger) this.tilt(event);
        };
        $pad.onpointerup = event => this.letGo(event);
        $pad.onpointercancel = event => this.letGo(event);
    }

    bindJump() {
        const $jump = $('touch-jump');
        $jump.onpointerdown = event => {
            $jump.setPointerCapture(event.pointerId);
            this.isJumping = true;
            this.onJump();
        };
        const stop = () => { this.isJumping = false; };
        $jump.onpointerup = stop;
        $jump.onpointercancel = stop;
    }

    /** Where the thumb is on the pad, as left/right and up/down. */
    tilt({ clientX, clientY }) {
        const box = $('pad').getBoundingClientRect();
        const reach = box.width / 2;
        const dx = (clientX - box.left - reach) / reach;
        const dy = (clientY - box.top - reach) / reach;
        const far = Math.hypot(dx, dy);
        const isOn = far > Thumbs.DEAD;
        this.x = isOn && Math.abs(dx) > Math.abs(dy) * Thumbs.TILT ? Math.sign(dx) : 0;
        this.y = isOn && Math.abs(dy) > Math.abs(dx) * Thumbs.TILT ? Math.sign(dy) : 0;
        this.isFlat = Math.abs(dx) > Math.abs(dy);
        const shown = Math.min(1, 0.6 / Math.max(far, 0.01));
        $('stick').style.translate = `${dx * shown * reach}px ${dy * shown * reach}px`;
        if(isOn) this.onMove(this);
    }

    letGo(event) {
        if(event.pointerId === this.finger) this.reset();
    }

    reset() {
        this.finger = null;
        this.x = 0;
        this.y = 0;
        this.isFlat = false;
        this.isJumping = false;
        $('stick').style.translate = '';
    }
}

// Skylark Courier — keyboard and mouse input. One object owns the pressed
// keys and the last click, so the game loop reads a snapshot each frame and
// the title screen can answer clicks without touching the DOM elsewhere.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.click = null;
    this.onFirstGesture = null;

    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(event.key.toLowerCase());
      this.keys.add(event.key.toLowerCase());
      if (this.onFirstGesture) {
        const fn = this.onFirstGesture;
        this.onFirstGesture = null;
        fn();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    canvas.addEventListener('mousedown', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.click = {
        x: (event.clientX - rect.left) * (canvas.width / rect.width),
        y: (event.clientY - rect.top) * (canvas.height / rect.height),
      };
      if (this.onFirstGesture) {
        const fn = this.onFirstGesture;
        this.onFirstGesture = null;
        fn();
      }
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  // True while the key is held down.
  down(key) {
    return this.keys.has(key.toLowerCase());
  }

  // True once, for the frame after the key went down.
  hit(key) {
    return this.pressed.has(key.toLowerCase());
  }

  // The pitch stick: -1 (nose down) to +1 (nose up), from ArrowUp/Down.
  pitchAxis() {
    let v = 0;
    if (this.down('arrowup')) v += 1;
    if (this.down('arrowdown')) v -= 1;
    return v;
  }

  // The roll stick: -1 (bank left) to +1 (bank right), from ArrowLeft/Right.
  rollAxis() {
    let v = 0;
    if (this.down('arrowright')) v += 1;
    if (this.down('arrowleft')) v -= 1;
    return v;
  }

  // Throttle keys: W raises it, S lowers it; Shift/Ctrl are shortcuts.
  throttleAxis() {
    let v = 0;
    if (this.down('w') || this.down('shift')) v += 1;
    if (this.down('s') || this.down('control')) v -= 1;
    return v;
  }

  endFrame() {
    this.pressed.clear();
    this.click = null;
  }
}

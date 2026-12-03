// Sample mode runs on a demo clock you can play, pause and speed up.
// Live mode uses the real time.

export class SimClock {
  constructor(start, speed = 20) {
    this.base = start;
    this.realBase = performance.now();
    this.speed = speed;
    this.running = false;
    this.isSim = true;
  }

  now() {
    return this.running ? this.base + (performance.now() - this.realBase) * this.speed : this.base;
  }

  play() {
    if (this.running) return;
    this.realBase = performance.now();
    this.running = true;
  }

  pause() {
    if (!this.running) return;
    this.base = this.now();
    this.running = false;
  }

  setSpeed(speed) {
    this.base = this.now();
    this.realBase = performance.now();
    this.speed = speed;
  }

  set(ts) {
    this.base = ts;
    this.realBase = performance.now();
  }
}

export class RealClock {
  constructor() {
    this.running = true;
    this.isSim = false;
    this.speed = 1;
  }

  now() {
    return Date.now();
  }

  play() {}
  pause() {}
  setSpeed() {}
  set() {}
}

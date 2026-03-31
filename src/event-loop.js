// event-loop.js — Custom event loop implementation
//
// Demonstrates the browser/Node event loop model:
// 1. Execute current synchronous code
// 2. Process ALL microtasks (promises, queueMicrotask)
// 3. Process ONE macrotask (setTimeout, setInterval, I/O)
// 4. Repeat
//
// This is an educational implementation — it simulates the loop, not replaces it.

export class EventLoop {
  constructor() {
    this.microtaskQueue = [];
    this.macrotaskQueue = [];
    this.timers = [];       // { callback, triggerAt, interval, id }
    this.currentTime = 0;
    this.nextTimerId = 1;
    this.running = false;
    this.log = [];          // Execution trace for testing
  }

  // Schedule a microtask (like Promise.then or queueMicrotask)
  queueMicrotask(callback) {
    this.microtaskQueue.push(callback);
  }

  // Schedule a macrotask (like setTimeout)
  setTimeout(callback, delay = 0) {
    const id = this.nextTimerId++;
    this.timers.push({
      id,
      callback,
      triggerAt: this.currentTime + delay,
      interval: null,
    });
    this.timers.sort((a, b) => a.triggerAt - b.triggerAt);
    return id;
  }

  // Schedule a repeating macrotask (like setInterval)
  setInterval(callback, interval) {
    const id = this.nextTimerId++;
    this.timers.push({
      id,
      callback,
      triggerAt: this.currentTime + interval,
      interval,
    });
    this.timers.sort((a, b) => a.triggerAt - b.triggerAt);
    return id;
  }

  // Cancel a timer
  clearTimeout(id) {
    this.timers = this.timers.filter(t => t.id !== id);
  }

  clearInterval(id) {
    this.clearTimeout(id);
  }

  // Enqueue a macrotask directly
  enqueueTask(callback) {
    this.macrotaskQueue.push(callback);
  }

  // Process all pending microtasks
  _drainMicrotasks() {
    while (this.microtaskQueue.length > 0) {
      const task = this.microtaskQueue.shift();
      task();
    }
  }

  // Process one macrotask
  _processOneMacrotask() {
    if (this.macrotaskQueue.length > 0) {
      const task = this.macrotaskQueue.shift();
      task();
      return true;
    }
    return false;
  }

  // Check timers and move expired to macrotask queue
  _checkTimers() {
    while (this.timers.length > 0 && this.timers[0].triggerAt <= this.currentTime) {
      const timer = this.timers.shift();
      this.macrotaskQueue.push(timer.callback);
      if (timer.interval !== null) {
        // Reschedule interval
        this.timers.push({
          ...timer,
          triggerAt: this.currentTime + timer.interval,
        });
        this.timers.sort((a, b) => a.triggerAt - b.triggerAt);
      }
    }
  }

  // Run one iteration of the event loop
  tick(advanceTime = 0) {
    this.currentTime += advanceTime;
    this._checkTimers();

    // Process one macrotask
    this._processOneMacrotask();

    // Drain all microtasks
    this._drainMicrotasks();
  }

  // Run until all tasks are complete (or maxTicks reached)
  run({ maxTicks = 1000, autoAdvanceTime = true } = {}) {
    this.running = true;
    let ticks = 0;

    while (this.running && ticks < maxTicks) {
      // Check if there's anything to do
      if (this.microtaskQueue.length === 0 && this.macrotaskQueue.length === 0) {
        if (this.timers.length === 0) break; // Nothing left

        if (autoAdvanceTime) {
          // Jump to next timer
          this.currentTime = this.timers[0].triggerAt;
          this._checkTimers();
        } else {
          break; // Can't advance time
        }
      }

      this.tick();
      ticks++;
    }

    this.running = false;
    return ticks;
  }

  // Create a promise-like API that works with this event loop
  promise(executor) {
    return new LoopPromise(this, executor);
  }
}

/**
 * LoopPromise — Promise that schedules on our event loop instead of the real one.
 */
class LoopPromise {
  constructor(loop, executor) {
    this.loop = loop;
    this._state = 'pending';
    this._value = undefined;
    this._handlers = [];

    const resolve = value => {
      if (this._state !== 'pending') return;
      this._state = 'fulfilled';
      this._value = value;
      this._schedule();
    };

    const reject = reason => {
      if (this._state !== 'pending') return;
      this._state = 'rejected';
      this._value = reason;
      this._schedule();
    };

    try { executor(resolve, reject); } catch (e) { reject(e); }
  }

  then(onFulfilled, onRejected) {
    return new LoopPromise(this.loop, (resolve, reject) => {
      this._handlers.push({ onFulfilled, onRejected, resolve, reject });
      if (this._state !== 'pending') this._schedule();
    });
  }

  catch(onRejected) { return this.then(null, onRejected); }

  _schedule() {
    for (const h of this._handlers) {
      this.loop.queueMicrotask(() => {
        const handler = this._state === 'fulfilled' ? h.onFulfilled : h.onRejected;
        try {
          if (typeof handler === 'function') {
            h.resolve(handler(this._value));
          } else if (this._state === 'fulfilled') {
            h.resolve(this._value);
          } else {
            h.reject(this._value);
          }
        } catch (e) {
          h.reject(e);
        }
      });
    }
    this._handlers = [];
  }
}

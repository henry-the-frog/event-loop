import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventLoop } from '../src/index.js';

describe('Microtasks', () => {
  it('should execute microtask', () => {
    const loop = new EventLoop();
    let ran = false;
    loop.queueMicrotask(() => { ran = true; });
    loop.tick();
    assert.equal(ran, true);
  });

  it('should drain all microtasks before next macrotask', () => {
    const loop = new EventLoop();
    const order = [];
    loop.enqueueTask(() => order.push('macro1'));
    loop.enqueueTask(() => order.push('macro2'));
    loop.queueMicrotask(() => order.push('micro1'));
    loop.queueMicrotask(() => order.push('micro2'));

    loop.tick(); // Process one macro + all micros
    // Macrotask executes first, then microtasks
    assert.equal(order[0], 'macro1');
    assert.equal(order[1], 'micro1');
    assert.equal(order[2], 'micro2');
  });

  it('should handle microtasks spawning microtasks', () => {
    const loop = new EventLoop();
    const order = [];
    loop.queueMicrotask(() => {
      order.push('micro1');
      loop.queueMicrotask(() => order.push('micro1.1'));
      loop.queueMicrotask(() => order.push('micro1.2'));
    });
    loop.tick();
    assert.deepEqual(order, ['micro1', 'micro1.1', 'micro1.2']);
  });
});

describe('Macrotasks', () => {
  it('should execute macrotask', () => {
    const loop = new EventLoop();
    let ran = false;
    loop.enqueueTask(() => { ran = true; });
    loop.tick();
    assert.equal(ran, true);
  });

  it('should execute one macrotask per tick', () => {
    const loop = new EventLoop();
    let count = 0;
    loop.enqueueTask(() => count++);
    loop.enqueueTask(() => count++);
    loop.tick();
    assert.equal(count, 1); // Only one
    loop.tick();
    assert.equal(count, 2);
  });
});

describe('Timers', () => {
  it('should execute setTimeout', () => {
    const loop = new EventLoop();
    let ran = false;
    loop.setTimeout(() => { ran = true; }, 100);
    loop.run();
    assert.equal(ran, true);
    assert.equal(loop.currentTime, 100);
  });

  it('should execute timers in order', () => {
    const loop = new EventLoop();
    const order = [];
    loop.setTimeout(() => order.push('a'), 300);
    loop.setTimeout(() => order.push('b'), 100);
    loop.setTimeout(() => order.push('c'), 200);
    loop.run();
    assert.deepEqual(order, ['b', 'c', 'a']);
  });

  it('should execute setInterval repeatedly', () => {
    const loop = new EventLoop();
    let count = 0;
    const id = loop.setInterval(() => {
      count++;
      if (count >= 3) loop.clearInterval(id);
    }, 50);
    loop.run();
    assert.equal(count, 3);
  });

  it('should cancel timer', () => {
    const loop = new EventLoop();
    let ran = false;
    const id = loop.setTimeout(() => { ran = true; }, 100);
    loop.clearTimeout(id);
    loop.run();
    assert.equal(ran, false);
  });

  it('should handle setTimeout(0)', () => {
    const loop = new EventLoop();
    const order = [];
    loop.queueMicrotask(() => order.push('micro'));
    loop.setTimeout(() => order.push('timeout'), 0);
    loop.tick(); // Timers checked first, then macro, then micro
    // setTimeout(0) becomes a macrotask immediately, micro runs after
    assert.ok(order.includes('micro'));
    assert.ok(order.includes('timeout'));
  });
});

describe('Event Loop Order', () => {
  it('should follow: sync → microtask → macrotask → timer', () => {
    const loop = new EventLoop();
    const order = [];

    // Schedule everything
    loop.setTimeout(() => order.push('timer'), 0);
    loop.enqueueTask(() => order.push('macro'));
    loop.queueMicrotask(() => order.push('micro'));

    loop.run();
    // Macro first (one per tick), then microtasks, then timer (next tick)
    assert.equal(order[0], 'macro');
    assert.equal(order[1], 'micro');
    assert.equal(order[2], 'timer');
  });
});

describe('LoopPromise', () => {
  it('should resolve', () => {
    const loop = new EventLoop();
    let result;
    const p = loop.promise((resolve) => resolve(42));
    p.then(v => { result = v; });
    loop.run();
    assert.equal(result, 42);
  });

  it('should chain', () => {
    const loop = new EventLoop();
    let result;
    loop.promise(resolve => resolve(1))
      .then(v => v + 1)
      .then(v => v * 2)
      .then(v => { result = v; });
    loop.run();
    assert.equal(result, 4);
  });

  it('should catch errors', () => {
    const loop = new EventLoop();
    let caught;
    loop.promise((_, reject) => reject('fail'))
      .catch(e => { caught = e; });
    loop.run();
    assert.equal(caught, 'fail');
  });
});

describe('Run stats', () => {
  it('should return tick count', () => {
    const loop = new EventLoop();
    loop.setTimeout(() => {}, 100);
    loop.setTimeout(() => {}, 200);
    const ticks = loop.run();
    assert.ok(ticks >= 2);
  });

  it('should stop at maxTicks', () => {
    const loop = new EventLoop();
    loop.setInterval(() => {}, 10); // Never stops
    const ticks = loop.run({ maxTicks: 50 });
    assert.equal(ticks, 50);
  });
});

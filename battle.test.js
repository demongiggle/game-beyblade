const assert = require('node:assert/strict');
const test = require('node:test');
const core = require('./sim-core.js');

function top(x, vx = 0, id = 'nova') {
    const b = new core.SimBey(x, 350, id);
    b.launch(100, 0);
    b.vx = vx;
    return b;
}

test('Both edges feed one complete accelerating lap, then a fast dive through center', () => {
    for (const sign of [-1,1]) {
        const b = top(450 + sign * 286, sign * 10);
        b.update(1);
        const entry = b.orbit.entry;
        const speed = b.orbit.speed;
        let frames = 0;
        while (b.orbit && frames++ < 120) b.update(1);
        assert.ok(frames > 65 && frames < 120);
        assert.ok(Math.abs(b.x - 450 - core.trackRadius * Math.cos(entry)) < 0.01);
        assert.ok(b.dive > 0 && Math.abs(b.vx) > speed);
        for (let i=0; i<10; i++) b.update(1);
        assert.ok(Math.abs(b.x-450) < 5);
        assert.ok(b.active && !b.out);
    }
});

test('A boosted strike deals 1.85 times normal damage at equal impact speed', () => {
    function hit(dive) {
        core.setRng(() => 0.5);
        const a = top(380, 13), b = top(450);
        a.dive = dive;
        assert.ok(core.collide(a,b));
        return b.maxSpin - b.spin;
    }
    assert.ok(Math.abs(hit(5)/hit(0) - 1.85) < 1e-8);
});

test('Impact-driven exit scores two, spin-out one, simultaneous stop zero', () => {
    const a = top(650, 22), b = top(720);
    assert.ok(core.collide(a,b));
    for (let i=0; i<8 && b.active; i++) b.update(1);
    assert.ok(b.out && b.spin > 0);
    assert.deepEqual(core.result(a,b), {winner:1,points:2});
    const c = top(300);
    c.spin = 0.001;
    c.update(1);
    assert.deepEqual(core.result(c,a), {winner:2,points:1});
    assert.deepEqual(core.result(c,b), {winner:0,points:0});
});

test('All 15 abilities deal triple the last release damage and respect cooldown', () => {
    core.BEYBLADE_ORDER.forEach((id,i) => {
        const a = top(350, 5, id), b = top(430);
        b.spin = b.maxSpin = 2000;
        assert.ok(core.castAbility(a,b));
        const extra = {moon:5,comet:5,flare:12}[id] || 0;
        assert.equal(2000 - b.spin, 9*(12+3*i+extra));
        assert.equal(a.cooldown,480-10*i);
        assert.equal(core.castAbility(a,b),false);
    });
});

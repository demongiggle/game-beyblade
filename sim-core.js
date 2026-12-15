// ==================== 戰鬥陀螺：模擬核心（sim-core.js） ====================
// 零 DOM / 零 canvas，可同時被瀏覽器（balance.html）與 Node（balance.js）引用。
// 瀏覽器：window.SimCore；Node：module.exports。

(function (root) {
    'use strict';

    const ARENA_W = 900;
    const ARENA_H = 700;

    // ---------------- 陀螺數值（與 game.js BEYBLADE_TYPES 一致） ----------------
    const catalog = [
        ['nova','星環','#19e5cc',6], ['ember','赤焰','#ff6738',5],
        ['tide','潮汐','#36bfff',7], ['bolt','雷光','#e5fc42',4],
        ['jade','碧峰','#53ee84',8], ['moon','月影','#b08aff',5],
        ['sun','旭日','#ffa425',9], ['frost','霜刃','#acfaff',6],
        ['comet','彗星','#ff69be',7], ['storm','風暴','#657aff',8],
        ['flare','熾陽','#ff364a',6], ['aurora','極光','#2effae',9],
        ['eclipse','日蝕','#bb52ff',7], ['cosmos','銀河','#d0dcff',10],
        ['crown','星界王者','#ffcf36',8]
    ];
    const abilities = [
        '星波', '焰爆', '回潮', '雷震', '翠光', '月蝕', '日耀', '冰封',
        '彗星雨', '風暴眼', '爆炎', '極光幕', '暗日', '銀河震盪', '王者領域'
    ];

    const POWER = 9;
    const effects = {
        nova: ['近身震暈', (b, t, d) => { if (d < 110) t.wobble = Math.max(t.wobble, 8 * POWER); }],
        ember: ['灼燒兩秒', (b, t) => { t.burn = 120; }],
        tide: ['回復旋轉值', b => { b.spin += 9 * POWER; }],
        bolt: ['電擊干擾操控', (b, t) => { t.wobble = Math.max(t.wobble, 42 * POWER); }],
        jade: ['解除灼燒與混亂', b => { b.burn = b.wobble = b.slow = 0; b.spin += 5 * POWER; }],
        moon: ['吸取旋轉值', (b, t) => { t.spin -= 5 * POWER; b.spin += 5 * POWER; }],
        sun: ['加速追擊', (b, t, d) => { b.vx += (t.x - b.x) * 7 * POWER / (d || 1); b.vy += (t.y - b.y) * 7 * POWER / (d || 1); }],
        frost: ['冰凍減速', (b, t) => { t.slow = 90 * POWER; }],
        comet: ['高速追加傷害', b => {}, b => Math.min(10, Math.hypot(b.vx, b.vy))],
        storm: ['扭轉對手方向', (b, t) => { [t.vx, t.vy] = [-t.vy, t.vx]; }],
        flare: ['近身爆擊', b => {}, (b, t, d) => d < 140 ? 12 : 0],
        aurora: ['持續回復三秒', b => { b.regen = 180; }],
        eclipse: ['延長對手冷卻', (b, t) => { t.cooldown = (t.cooldown || 0) + 90 * POWER; }],
        cosmos: ['牽引並減速', (b, t) => { t.vx = (b.x - t.x) * 0.05 * POWER; t.vy = (b.y - t.y) * 0.05 * POWER; t.slow = 45 * POWER; }],
        crown: ['回血並使對手急停混亂', (b, t) => { b.spin += 20 * POWER; t.vx = t.vy = 0; t.wobble = Math.max(t.wobble, 60 * POWER); }]
    };

    function tickAbility(b, dt) {
        b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
        b.pulse = Math.max(0, (b.pulse || 0) - dt);
        if (b.regen > 0) b.spin = Math.min(b.maxSpin, b.spin + Math.min(dt, b.regen) * POWER / 10);
        if (b.burn > 0) b.spin -= Math.min(dt, b.burn) * POWER / 20;
        if (b.slow > 0) {
            const drag = Math.pow(0.9, Math.min(dt, b.slow));
            b.vx *= drag;
            b.vy *= drag;
        }
        for (const key of ['regen', 'burn', 'slow']) if (b[key] > 0) b[key] -= dt;
    }

    function castAbility(a, b, both = false) {
        if (!a.active || !b.active || a.spin <= 0 || b.spin <= 0) return false;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const casts = (both ? [[a, b], [b, a]] : [[a, b]])
            .filter(([user]) => !(user.cooldown > 0) && distance <= user.stats.ability.range);
        // 先判定雙方資格，再結算效果，避免先手擊破取消另一方出招。
        for (const [user, target] of casts) {
            const skill = user.stats.ability;
            user.cooldown = skill.cooldown;
            user.pulse = 48;
            user.fxAngle = Math.atan2(target.y - user.y, target.x - user.x);
            const bonus = effects[user.typeId][2];
            const damage = skill.damage + (bonus ? POWER * bonus(user, target, distance) : 0);
            target.spin -= damage;
            if (typeof user.dealt === 'number') user.dealt += damage;
        }
        for (const [user, target] of casts) effects[user.typeId][1](user, target, distance);
        if (casts.length) for (const top of [a, b]) {
            top.spin = Math.max(0, Math.min(top.maxSpin, top.spin));
            if (top.spin === 0) top.active = false;
        }
        return casts.length > 0;
    }

    const BEYBLADE_ORDER = catalog.map(row => row[0]);
    const BEYBLADE_TYPES = {};
    catalog.forEach(([id, name, color, blades], i) => {
        BEYBLADE_TYPES[id] = {
            ability: {
                name: abilities[i], damage: (12 + i * 3) * POWER, range: 180 + i * 12,
                cooldown: 480 - i * 10, description: effects[id][0]
            },
            id, name, color, blades, glowColor: color, radius: 36,
            launchSpeedMult: 1.18 + i * 0.01, spinMaxMult: 4.2 + i * 0.09,
            spinDecayMult: 0.76 - i * 0.01, friction: 0.986,
            accel: 0.65 + i * 0.01, maxSpeed: 9.6 + i * 0.16,
            attackMult: 1.5 + i * 0.04, defenseMult: 0.75 - i * 0.015,
            knockbackResist: 0.25 + i * 0.015, wobbleResist: 0.5 + i * 0.015,
            wobbleAccMult: 0.7 + i * 0.015, wallDamage: 1.6 - i * 0.04
        };
    });

    // ---------------- 可播種 RNG ----------------
    function mulberry32(seed) {
        let a = (seed >>> 0) || 1;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // 模擬內全域隨機函式（每場開打前用播種函式重置，保證可重現）
    let R = Math.random;
    function setRng(fn) { R = fn; }

    const trackRadius = 287;
    const bowlHeight = r => 17 * (r / 320) ** 2 + 54 * (r / 320) ** 6;
    const boosted = b => !!b.orbit || b.dive > 0;
    const locked = b => boosted(b) || b.knock > 0;

    function moveInBowl(b, dt) {
        let x = b.x - 450, y = b.y - 350;
        let r = Math.hypot(x, y) || 0.001;
        if (b.orbit) {
            const o = b.orbit;
            o.speed = Math.min(27, o.speed + 0.38 * dt);
            const step = Math.min(o.speed * dt / trackRadius, 2 * Math.PI - o.travel);
            o.travel += step;
            const angle = o.entry + o.dir * o.travel;
            const nx = Math.cos(angle), ny = Math.sin(angle);
            b.x = 450 + trackRadius * nx;
            b.y = 350 + trackRadius * ny;
            b.vx = -ny * o.dir * o.speed;
            b.vy = nx * o.dir * o.speed;
            if (o.travel >= 2 * Math.PI - 1e-8) {
                b.orbit = null;
                b.dive = 13;
                b.vx = -nx * 29;
                b.vy = -ny * 29;
            }
            return;
        }
        if (b.dive > 0) {
            b.dive -= dt;
            if (b.dive <= 0) { b.vx *= 0.32; b.vy *= 0.32; }
        } else if (b.knock > 0) {
            b.knock -= dt;
        } else {
            // 沿碗面斜率回落，盤外緣由導軌接手。
            const slope = (bowlHeight(r+1) - bowlHeight(r-1)) / 2;
            b.vx -= slope * x / r * dt * 0.48;
            b.vy -= slope * y / r * dt * 0.48;
            const drag = b.stats.friction ** dt;
            b.vx *= drag;
            b.vy *= drag;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        x = b.x - 450; y = b.y - 350;
        r = Math.hypot(x, y);
        if (r < trackRadius) return;
        if (b.knock > 0 && x*b.vx + y*b.vy > 0) {
            if (r >= 333) { b.out = true; b.active = false; }
            return;
        }
        b.orbit = {
            entry: Math.atan2(y, x), travel: 0,
            dir: x*b.vy - y*b.vx < 0 ? -1 : 1,
            speed: Math.max(16, Math.min(24, Math.hypot(b.vx,b.vy) + 5))
        };
        b.x = 450 + trackRadius*x/r;
        b.y = 350 + trackRadius*y/r;
    }

    function result(a,b) {
        if (a.active && b.active) return null;
        if (!a.active && !b.active) return { winner: 0, points: 0 };
        return { winner: a.active ? 1 : 2, points: (a.out || b.out) ? 2 : 1 };
    }

    // ---------------- 模擬用陀螺 ----------------
    class SimBey {
        constructor(x, y, typeId) {
            const t = BEYBLADE_TYPES[typeId] || BEYBLADE_TYPES.nova;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
            this.typeId = t.id;
            this.stats = t;
            this.radius = t.radius;
            this.spin = 100; this.maxSpin = 100;
            this.launched = false; this.active = true;
            this.collisionCooldown = 0;
            this.wobble = 0;
            this.dealt = 0; // 累計造成的旋轉傷害
        }
        launch(power, angle) {
            const p = Math.max(0, Math.min(100, power));
            const speed = (3 + p * 0.12) * this.stats.launchSpeedMult;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
            this.maxSpin = (55 + p * 0.45) * this.stats.spinMaxMult;
            this.spin = this.maxSpin;
            this.launched = true;
            this.active = true;
        }
        update(dt, opp) {
            tickAbility(this, dt);
            if (!this.active) return;
            moveInBowl(this, dt);
            const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            if (this.launched) {
                this.spin -= 0.04 * dt * (1 + speed * 0.05) * this.stats.spinDecayMult;
            }
            if (this.collisionCooldown > 0) this.collisionCooldown -= dt;
            if (this.wobble > 0 && !locked(this)) {
                this.wobble -= dt;
                this.vx += (R() - 0.5) * 0.3 * dt;
                this.vy += (R() - 0.5) * 0.3 * dt;
            }
            if (this.spin <= 0) {
                this.spin = 0;
                this.active = false;
            }
        }
    }

    function applyControl(b, up, down, left, right, dt, accel) {
        let acc = accel;
        if (b.wobble > 0) {
            acc *= b.stats.wobbleAccMult;
            b.vx += (R() - 0.5) * 0.6 * dt;
            b.vy += (R() - 0.5) * 0.6 * dt;
        }
        if (up) b.vy -= acc * dt;
        if (down) b.vy += acc * dt;
        if (left) b.vx -= acc * dt;
        if (right) b.vx += acc * dt;
    }

    function limitSpeed(b) {
        const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        const max = b.stats.maxSpeed;
        if (s > max) {
            b.vx = (b.vx / s) * max;
            b.vy = (b.vy / s) * max;
        }
    }

    // 與 game.js checkCollision 同源（含隨機彈性、偏轉、攻防乘區）
    function collide(b1, b2) {
        if (!b1.active || !b2.active) return false;
        if (!b1.launched || !b2.launched) return false;
        if (b1.collisionCooldown > 0 || b2.collisionCooldown > 0) return false;
        const dx = b2.x - b1.x, dy = b2.y - b1.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const minD = b1.radius + b2.radius;
        if (distance >= minD || distance === 0) return false;
        const nx = dx / distance, ny = dy / distance;
        const overlap = minD - distance;
        b1.x -= nx * overlap * 0.5; b1.y -= ny * overlap * 0.5;
        b2.x += nx * overlap * 0.5; b2.y += ny * overlap * 0.5;
        const dvx = b1.vx - b2.vx, dvy = b1.vy - b2.vy;
        const dvn = dvx * nx + dvy * ny;
        if (dvn <= 0) return false;
        const s1 = Math.sqrt(b1.vx * b1.vx + b1.vy * b1.vy);
        const s2 = Math.sqrt(b2.vx * b2.vx + b2.vy * b2.vy);
        const speedDiff = s1 - s2 + (Number(boosted(b1)) - Number(boosted(b2))) * 12;
        const attacker = Math.abs(speedDiff) < 1.5 ? null : (speedDiff > 0 ? b1 : b2);
        const defender = attacker === b1 ? b2 : (attacker === b2 ? b1 : null);
        const impact = Math.abs(dvn);
        const restitution = 0.7 + R() * 0.35;
        const impulse = dvn * restitution;
        b1.vx -= impulse * nx; b1.vy -= impulse * ny;
        b2.vx += impulse * nx; b2.vy += impulse * ny;
        if (defender) {
            const advantage = Math.min(2.0, 1 + Math.abs(speedDiff) * 0.12);
            const dirSign = defender === b2 ? 1 : -1;
            const knockMult = (1 - defender.stats.knockbackResist) * attacker.stats.attackMult;
            const extraPush = impact * 0.1375 * advantage * knockMult * (0.8 + R() * 0.5);
            defender.vx += nx * extraPush * dirSign;
            defender.vy += ny * extraPush * dirSign;
            attacker.vx -= nx * impact * 0.12 * dirSign;
            attacker.vy -= ny * impact * 0.12 * dirSign;
        }
        const jitterAngle = (R() - 0.5) * 0.5;
        const cosJ = Math.cos(jitterAngle), sinJ = Math.sin(jitterAngle);
        [b1, b2].forEach(function (b) {
            const vx = b.vx, vy = b.vy;
            b.vx = vx * cosJ - vy * sinJ;
            b.vy = vx * sinJ + vy * cosJ;
            const kick = 0.85 + R() * 0.4;
            b.vx *= kick; b.vy *= kick;
        });
        const randSpin = 0.8 + R() * 0.6;
        if (defender) {
            const dmg = (boosted(attacker) ? 1.85 : 1) * impact * (0.6 + R() * 0.3) * randSpin * attacker.stats.attackMult * defender.stats.defenseMult;
            const launch = impact * (boosted(attacker) ? 1.65 : 1) * (1 - defender.stats.knockbackResist);
            if (launch > 10) {
                const sign = defender === b2 ? 1 : -1;
                const speed = Math.min(34, 10 + launch * 0.65);
                defender.vx = nx * sign * speed;
                defender.vy = ny * sign * speed;
                defender.knock = Math.min(18, 4 + launch * 0.45);
            }
            defender.spin -= dmg;
            attacker.dealt += dmg;
        attacker.spin -= impact * (0.22 + R() * 0.15) * randSpin * attacker.stats.defenseMult;
        defender.wobble = (35 + impact * 5 + R() * 20) * (1 - defender.stats.wobbleResist);
        attacker.wobble = Math.max(attacker.wobble, 8 * (1 - attacker.stats.wobbleResist * 0.5));
        } else {
            const spinLoss = impact * 0.5 * randSpin * (boosted(b1) && boosted(b2) ? 1.85 : 1);
            { const dd = spinLoss * b2.stats.attackMult * b1.stats.defenseMult; b1.spin -= dd; b2.dealt += dd; }
            { const dd = spinLoss * b1.stats.attackMult * b2.stats.defenseMult; b2.spin -= dd; b1.dealt += dd; }
            b1.wobble = Math.max(b1.wobble, (12 + R() * 10) * (1 - b1.stats.wobbleResist));
            b2.wobble = Math.max(b2.wobble, (12 + R() * 10) * (1 - b2.stats.wobbleResist));
        }
        for (const top of [b1,b2]) {
            top.orbit = null;
            top.dive = 0;
        }
        b1.collisionCooldown = 8 + R() * 6;
        b2.collisionCooldown = 8 + R() * 6;
        if (b1.spin < 0) b1.spin = 0;
        if (b2.spin < 0) b2.spin = 0;
        if (b1.spin <= 0) b1.active = false;
        if (b2.spin <= 0) b2.active = false;
        return true;
    }

    // ---------------- Headless Bot（沿用 game.js 五種走位的簡化版） ----------------
    class SimBot {
        constructor(bey, target) {
            this.b = bey; this.t = target;
            this.strategy = 'rush';
            this.strategyTimer = 240 + R() * 240;
            this.orbitDir = R() < 0.5 ? -1 : 1;
            this.jitterX = 0; this.jitterY = 0; this.jitterTimer = 0;
            this.decisionTimer = 0;
            this.held = { up: false, down: false, left: false, right: false };
            this.pick(true);
        }
        pick(initial) {
            const pool = ['rush', 'intercept', 'ambush', 'flank', 'harass'];
            let next = this.strategy;
            if (pool.length > 1) {
                let guard = 0;
                do { next = pool[Math.floor(R() * pool.length)]; guard++; } while (!initial && next === this.strategy && guard < 10);
            } else next = pool[0];
            this.strategy = next;
            this.strategyTimer = 240 + R() * 240;
            this.orbitDir = R() < 0.5 ? -1 : 1;
        }
        desired() {
            const b = this.b, t = this.t;
            const dx = t.x - b.x, dy = t.y - b.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const nx = dx / dist, ny = dy / dist;
            let dxn = nx, dyn = ny;
            if (this.strategy === 'rush') {
                const px = t.x + t.vx * 12 - b.x, py = t.y + t.vy * 12 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                dxn = px / d; dyn = py / d;
            } else if (this.strategy === 'intercept') {
                const closing = dist / (b.stats.maxSpeed || 8);
                const px = t.x + t.vx * closing * 0.7 - b.x, py = t.y + t.vy * closing * 0.7 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                dxn = px / d; dyn = py / d;
            } else if (this.strategy === 'flank') {
                if (dist < 150) { dxn = nx; dyn = ny; }
                else {
                    const ang = Math.atan2(dy, dx);
                    const fa = ang + (Math.PI / 2) * this.orbitDir;
                    const ox = t.x + Math.cos(fa) * 170 - b.x, oy = t.y + Math.sin(fa) * 170 - b.y;
                    const od = Math.sqrt(ox * ox + oy * oy) || 1;
                    dxn = ox / od; dyn = oy / od;
                }
            } else if (this.strategy === 'ambush') {
                if (dist < 320) { dxn = nx; dyn = ny; }
                else {
                    const cx = ARENA_W / 2 - b.x, cy = ARENA_H / 2 - b.y;
                    const cd = Math.sqrt(cx * cx + cy * cy) || 1;
                    if (cd < 60) { dxn = -ny * this.orbitDir; dyn = nx * this.orbitDir; }
                    else { dxn = cx / cd; dyn = cy / cd; }
                }
            } else {
                if (dist > 300) { dxn = nx; dyn = ny; }
                else if (dist < 190) {
                    dxn = -nx * 0.5 + (-ny) * this.orbitDir * 0.7;
                    dyn = -ny * 0.5 + (nx) * this.orbitDir * 0.7;
                    const d = Math.sqrt(dxn * dxn + dyn * dyn) || 1;
                    dxn /= d; dyn /= d;
                } else {
                    dxn = (-ny) * this.orbitDir * 0.85 + nx * 0.35;
                    dyn = (nx) * this.orbitDir * 0.85 + ny * 0.35;
                    const d = Math.sqrt(dxn * dxn + dyn * dyn) || 1;
                    dxn /= d; dyn /= d;
                }
            }
            const margin = 90;
            let rx = 0, ry = 0;
            if (b.x < margin) rx += (margin - b.x) / margin;
            if (b.x > ARENA_W - margin) rx -= (b.x - (ARENA_W - margin)) / margin;
            if (b.y < margin) ry += (margin - b.y) / margin;
            if (b.y > ARENA_H - margin) ry -= (b.y - (ARENA_H - margin)) / margin;
            dxn += rx * 0.9 + this.jitterX * 0.25;
            dyn += ry * 0.9 + this.jitterY * 0.25;
            const d = Math.sqrt(dxn * dxn + dyn * dyn) || 1;
            return { x: dxn / d, y: dyn / d };
        }
        update(dt) {
            const b = this.b, t = this.t;
            if (!b.active || !b.launched || !t.active || locked(b)) return;
            this.strategyTimer -= dt;
            if (this.strategyTimer <= 0) this.pick(false);
            this.jitterTimer -= dt;
            if (this.jitterTimer <= 0) {
                this.jitterX = (R() - 0.5) * 2;
                this.jitterY = (R() - 0.5) * 2;
                this.jitterTimer = 20 + R() * 30;
            }
            this.decisionTimer -= dt;
            if (this.decisionTimer <= 0) {
                const dir = this.desired();
                const dead = 0.3;
                this.held = {
                    up: dir.y < -dead, down: dir.y > dead,
                    left: dir.x < -dead, right: dir.x > dead
                };
                this.decisionTimer = 4 + R() * 4;
            }
            const k = this.held;
            applyControl(b, k.up, k.down, k.left, k.right, dt, b.stats.accel);
            limitSpeed(b);
        }
    }


    // ---------------- 單場對戰 ----------------
    function runBattle(typeA, typeB, opts) {
        opts = opts || {};
        const seed = (opts.seed === undefined) ? 1 : opts.seed;
        const launchPower = (opts.launchPower === undefined) ? 85 : opts.launchPower;
        const maxFrames = opts.maxFrames || 3600;
        setRng(mulberry32(seed));
        const a = new SimBey(240, ARENA_H / 2, typeA);
        const b = new SimBey(ARENA_W - 240, ARENA_H / 2, typeB);
        a.launch(launchPower, 0);
        b.launch(launchPower, Math.PI);
        const botA = new SimBot(a, b);
        const botB = new SimBot(b, a);
        let frames = 0;
        const dt = 1;
        for (frames = 0; frames < maxFrames; frames++) {
            castAbility(a, b, true);
            botA.update(dt);
            botB.update(dt);
            a.update(dt, b);
            b.update(dt, a);
            collide(a, b);
            const aDead = !a.active;
            const bDead = !b.active;
            if (aDead || bDead) break;
        }
        let winner; // 1 = A, 2 = B, 0 = 平手
        const aDead = !a.active;
        const bDead = !b.active;
        if (aDead && bDead) {
            winner = a.spin > b.spin ? 1 : (b.spin > a.spin ? 2 : 0);
        } else if (aDead) winner = 2;
        else if (bDead) winner = 1;
        else {
            // 超時：剩餘轉速比例高者勝
            const fa = a.maxSpin ? a.spin / a.maxSpin : 0;
            const fb = b.maxSpin ? b.spin / b.maxSpin : 0;
            winner = Math.abs(fa - fb) < 1e-9 ? 0 : (fa > fb ? 1 : 2);
        }
        return {
            winner: winner, frames: frames,
            damageA: a.dealt, damageB: b.dealt,
            spinA: a.spin, spinB: b.spin
        };
    }

    // ---------------- 多場矩陣 ----------------
    function runMatrix(opts) {
        opts = opts || {};
        const games = opts.games || 100;
        const baseSeed = (opts.seed === undefined) ? 42 : opts.seed;
        const pairs = [];
        BEYBLADE_ORDER.forEach(function (ta) {
            BEYBLADE_ORDER.forEach(function (tb) {
                const st = {
                    a: ta, b: tb, games: games,
                    winsA: 0, winsB: 0, draws: 0,
                    frames: 0, damageA: 0, damageB: 0,
                };
                for (let g = 0; g < games; g++) {
                    const r = runBattle(ta, tb, {
                        seed: baseSeed + g * 7919 + ta.length * 131 + tb.length * 17,
                        launchPower: opts.launchPower,
                        maxFrames: opts.maxFrames
                    });
                    if (r.winner === 1) st.winsA++;
                    else if (r.winner === 2) st.winsB++;
                    else st.draws++;
                    st.frames += r.frames;
                    st.damageA += r.damageA; st.damageB += r.damageB;
                }
                pairs.push(st);
            });
        });
        return buildReport(pairs);
    }

    function pct(n, d) { return d ? (n / d * 100) : 0; }

    function buildReport(pairs) {
        const totals = {};
        BEYBLADE_ORDER.forEach(function (t) {
            totals[t] = { games: 0, wins: 0, damageDealt: 0, frames: 0 };
        });
        pairs.forEach(function (p) {
            const ta = totals[p.a], tb = totals[p.b];
            ta.games += p.games; tb.games += p.games;
            ta.wins += p.winsA; tb.wins += p.winsB;
            ta.damageDealt += p.damageA; tb.damageDealt += p.damageB;
            ta.frames += p.frames; tb.frames += p.frames;
        });
        const summary = BEYBLADE_ORDER.map(function (t) {
            const s = totals[t];
            return {
                bey: t, name: BEYBLADE_TYPES[t].name,
                games: s.games, wins: s.wins,
                winRate: pct(s.wins, s.games),
                avgDamage: s.games ? s.damageDealt / s.games : 0,
                avgFrames: s.games ? s.frames / s.games : 0,
            };
        });
        const warnings = [];
        summary.forEach(function (s) {
            if (s.winRate >= 60) warnings.push({ level: 'OP', bey: s.bey, winRate: s.winRate, msg: `${s.name} 總勝率 ${s.winRate.toFixed(1)}%：過強` });
            else if (s.winRate >= 55) warnings.push({ level: 'WARN', bey: s.bey, winRate: s.winRate, msg: `${s.name} 總勝率 ${s.winRate.toFixed(1)}%：偏強，注意` });
            else if (s.winRate <= 40) warnings.push({ level: 'WEAK', bey: s.bey, winRate: s.winRate, msg: `${s.name} 總勝率 ${s.winRate.toFixed(1)}%：偏弱` });
        });
        // 鏡像內戰校準：偏離 50% 太多代表雜訊或系統性偏差
        pairs.forEach(function (p) {
            if (p.a === p.b) {
                const r = pct(p.winsA, p.games);
                if (Math.abs(r - 50) > 10) {
                    warnings.push({ level: 'NOISE', bey: p.a, winRate: r, msg: `${BEYBLADE_TYPES[p.a].name} 內戰 ${r.toFixed(1)}%：偏離 50% 過多，建議加大場次` });
                }
            }
        });
        const suggestions = suggestBalance(summary);
        return { pairs: pairs, summary: summary, warnings: warnings, suggestions: suggestions };
    }

    // 依 (winRate - 50%) 等比提出具體改值（只建議、不寫檔）
    function suggestBalance(summary) {
        const out = [];
        summary.forEach(function (s) {
            const excess = s.winRate - 50;
            if (Math.abs(excess) < 5) return; // 50±5 視為平衡，不建議
            const dir = excess > 0 ? -1 : 1; // 過強→削弱，過弱→加強
            const mag = Math.min(3, Math.max(1, Math.round(Math.abs(excess) / 5))); // 1–3 檔
            const fmt = (v) => (v >= 0 ? '+' : '') + v.toFixed(2);
            const atkDelta = fmt(dir * 0.05 * mag);
            const decayDelta = fmt(dir * -0.08 * mag);
            const changes = [
                `attackMult ${atkDelta}（調傷害）`,
                `spinDecayMult ${decayDelta}（耗損${dir > 0 ? '變慢' : '變快'}）`
            ];
            out.push({
                bey: s.bey, name: s.name, winRate: s.winRate,
                action: excess > 0 ? 'nerf' : 'buff',
                changes: changes,
                note: '套用後請重跑同種子對照，確認勝率回落至 45–55% 且內戰維持 50% 附近'
            });
        });
        return out;
    }

    const api = {
        castAbility, tickAbility, collide, bowlHeight, boosted, locked, result, trackRadius,
        ARENA_W: ARENA_W, ARENA_H: ARENA_H,
        BEYBLADE_TYPES: BEYBLADE_TYPES, BEYBLADE_ORDER: BEYBLADE_ORDER,
        mulberry32: mulberry32, setRng: setRng,
        SimBey: SimBey, SimBot: SimBot,
        runBattle: runBattle, runMatrix: runMatrix,
        buildReport: buildReport, suggestBalance: suggestBalance
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.SimCore = api;
    }
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this));

// ==================== 戰鬥陀螺：模擬核心（sim-core.js） ====================
// 零 DOM / 零 canvas，可同時被瀏覽器（balance.html）與 Node（balance.js）引用。
// 物理與技能公式與 game.js 同源；改數值時請兩邊同步（同步點：BEYBLADE_TYPES / SKILL_DEFS / 傷害公式）。
// 瀏覽器：window.SimCore；Node：module.exports。

(function (root) {
    'use strict';

    const ARENA_W = 900;
    const ARENA_H = 700;

    // ---------------- 陀螺數值（與 game.js BEYBLADE_TYPES 一致） ----------------
    const BEYBLADE_TYPES = {
        attack: {
            id: 'attack', name: '烈焰攻擊型', radius: 32,
            launchSpeedMult: 1.15, spinMaxMult: 3.45, spinDecayMult: 1.35,
            friction: 0.982, accel: 0.62, maxSpeed: 9.2,
            attackMult: 1.40, defenseMult: 1.10,
            knockbackResist: 0.0, wobbleResist: 0.0, wobbleAccMult: 0.25,
            wallDamage: 3.0,
            skills: ['charge', 'frenzy', 'legion']
        },
        defense: {
            id: 'defense', name: '磐石防禦型', radius: 39,
            launchSpeedMult: 0.9, spinMaxMult: 13.2, spinDecayMult: 0.9,
            friction: 0.986, accel: 0.42, maxSpeed: 7.0,
            attackMult: 2.4, defenseMult: 0.65,
            knockbackResist: 0.45, wobbleResist: 0.55, wobbleAccMult: 0.45,
            wallDamage: 1.2,
            skills: ['charge', 'core', 'titan']
        },
        stamina: {
            id: 'stamina', name: '旋風持久型', radius: 35,
            launchSpeedMult: 1.0, spinMaxMult: 11.7, spinDecayMult: 0.55,
            friction: 0.988, accel: 0.5, maxSpeed: 8.0,
            attackMult: 3.0, defenseMult: 0.8,
            knockbackResist: 0.15, wobbleResist: 0.25, wobbleAccMult: 0.5,
            wallDamage: 2.0,
            skills: ['charge', 'poison', 'mirror']
        }
    };
    const BEYBLADE_ORDER = ['attack', 'defense', 'stamina'];

    // ---------------- 技能定義（與 game.js SKILL_DEFS 一致） ----------------
    const SKILL_DEFS = {
        charge: { id: 'charge', bey: 'common', slot: 0, kind: 'small', icon: '💥', name: '衝撞', cooldown: 4, duration: 0, desc: '共通技：朝對手方向全力衝撞', dashPower: 5.5 },
        frenzy: { id: 'frenzy', bey: 'attack', slot: 1, kind: 'ult', icon: '🌪️', name: '狂暴亂衝', cooldown: 10, duration: 5, desc: '開招鎖定敵人方向直線衝刺，途中不轉彎，只在撞牆/撞敵時依物理反射，期間不受傷害', speed: 52.5 },
        legion: { id: 'legion', bey: 'attack', slot: 2, kind: 'ult', icon: '🔥', name: '烈焰群衝', cooldown: 10, duration: 6, desc: '分身成三個一齊橫衝直撞 6 秒，途中不轉彎，只靠撞牆/撞敵反射，期間不受傷害', clones: 2, cloneSpin: 35 },
        core: { id: 'core', bey: 'defense', slot: 1, kind: 'ult', icon: '🧲', name: '磐石核心', cooldown: 8, duration: 5, desc: '瞬移回畫面中心錨定並吸附對手，5 秒無敵', radius: 750, pull: 0.85 },
        poison: { id: 'poison', bey: 'stamina', slot: 1, kind: 'ult', icon: '☠️', name: '毒霧瀰漫', cooldown: 8, duration: 5, desc: '5 秒毒霧擴及全場，命中傷害並中毒 4 秒', radius: 1200, hitDamage: 7, poisonDuration: 4, dps: 2.8 },
        titan: { id: 'titan', bey: 'defense', slot: 2, kind: 'ult', icon: '⛰️', name: '磐石巨像', cooldown: 8, duration: 6, desc: '體型變大三倍、無敵並吸引敵人 6 秒，結束後維持三倍體型 3 秒（不再無敵、不再吸引）', scale: 3, radius: 750, pull: 0.85, linger: 3 },
        mirror: { id: 'mirror', bey: 'stamina', slot: 2, kind: 'ult', icon: '👥', name: '旋風分身', cooldown: 8, duration: 6, desc: '分身成三個，每個分身都會放毒 6 秒；分身可被擊破、自身無敵 6 秒，分身在大招結束後再維持 3 秒', clones: 2, cloneSpin: 35, poisonRadius: 220, hitDamage: 7, poisonDuration: 4, dps: 2.8, linger: 3 }
    };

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

    // ---------------- 模擬用陀螺 ----------------
    class SimBey {
        constructor(x, y, typeId) {
            const t = BEYBLADE_TYPES[typeId] || BEYBLADE_TYPES.attack;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
            this.typeId = t.id;
            this.stats = t;
            this.radius = t.radius;
            this.spin = 100; this.maxSpin = 100;
            this.launched = false; this.active = true;
            this.collisionCooldown = 0;
            this.wobble = 0;
            this.skillIds = (t.skills || []).slice(0, 3);
            this.cooldowns = this.skillIds.map(function () { return 0; });
            this.buffs = { frenzy: 0, core: 0, aura: 0, poison: 0, poisonHitCd: 0, titan: 0, titanSize: 0, mirror: 0 };
            this.baseRadius = t.radius;
            this.clones = []; // 旋風分身陣列
            this.frenzyTarget = null;
            this.frenzyRetarget = 0;
            this.poisonSrc = null;
            this.skillCasts = this.skillIds.map(function () { return 0; });
            this.dealt = 0; // 累計造成的旋轉傷害（含技能與反射）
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
        skillDef(slot) { return SKILL_DEFS[this.skillIds[slot]]; }
        skillReady(slot) {
            return this.launched && this.active && this.spin > 0 && this.cooldowns[slot] <= 0;
        }
        isInvulnerable() { return (this.buffs.frenzy > 0) || (this.buffs.core > 0) || (this.buffs.titan > 0) || (this.buffs.mirror > 0); }
        getEffectiveMaxSpeed() {
            if (this.buffs.frenzy > 0) return SKILL_DEFS.frenzy.speed;
            return this.stats.maxSpeed;
        }
        pickFrenzyTarget() {
            const m = 80;
            this.frenzyTarget = {
                x: m + R() * (ARENA_W - m * 2),
                y: m + R() * (ARENA_H - m * 2)
            };
        }
        tryCastSkill(slot, opp) {
            if (slot < 0 || slot >= this.skillIds.length) return false;
            if (!this.launched || !this.active || this.spin <= 0) return false;
            if (this.cooldowns[slot] > 0) return false;
            const def = this.skillDef(slot);
            if (!def) return false;
            switch (def.id) {
                case 'charge': {
                    let dx = this.vx, dy = this.vy;
                    if (opp) { dx = opp.x - this.x; dy = opp.y - this.y; }
                    if (Math.sqrt(dx * dx + dy * dy) < 0.5) { dx = 1; dy = 0; }
                    const d = Math.sqrt(dx * dx + dy * dy) || 1;
                    this.vx += (dx / d) * def.dashPower;
                    this.vy += (dy / d) * def.dashPower;
                    break;
                }
                case 'frenzy': {
                    // 開招鎖定敵人方向直線衝刺（與 game.js 同源）：途中不轉彎，只靠碰撞改變方向
                    this.buffs.frenzy = def.duration * 60;
                    this.frenzyTarget = null;
                    this.frenzyRetarget = 0;
                    const sp0 = def.speed || 10.5;
                    let dx0 = 1, dy0 = 0;
                    if (opp) { dx0 = opp.x - this.x; dy0 = opp.y - this.y; }
                    else { dx0 = this.vx; dy0 = this.vy; }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) { dx0 = this.vx; dy0 = this.vy; }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) { dx0 = 1; dy0 = 0; }
                    const d0 = Math.sqrt(dx0 * dx0 + dy0 * dy0) || 1;
                    this.vx = (dx0 / d0) * sp0;
                    this.vy = (dy0 / d0) * sp0;
                    break;
                }
                case 'legion': {
                    // 烈焰大招二（與 game.js 同源）：分身成三個一齊橫衝直撞 6 秒（沿用狂暴亂衝機制）
                    const rushDur = (def.duration || 6) * 60;
                    const rsp = SKILL_DEFS.frenzy.speed;
                    this.buffs.frenzy = rushDur;
                    let ldx = 1, ldy = 0;
                    if (opp) { ldx = opp.x - this.x; ldy = opp.y - this.y; }
                    else { ldx = this.vx; ldy = this.vy; }
                    if (Math.sqrt(ldx * ldx + ldy * ldy) < 0.5) { ldx = this.vx; ldy = this.vy; }
                    if (Math.sqrt(ldx * ldx + ldy * ldy) < 0.5) { ldx = 1; ldy = 0; }
                    const ld = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
                    this.vx = (ldx / ld) * rsp;
                    this.vy = (ldy / ld) * rsp;
                    this.clones = [];
                    const n = def.clones || 2;
                    for (let k = 0; k < n; k++) {
                        const ang = (k / n) * Math.PI * 2 + R() * 0.5;
                        const sx = Math.max(this.baseRadius, Math.min(ARENA_W - this.baseRadius, this.x + Math.cos(ang) * 80));
                        const sy = Math.max(this.baseRadius, Math.min(ARENA_H - this.baseRadius, this.y + Math.sin(ang) * 80));
                        const c = new SimBey(sx, sy, 'attack');
                        c.skillIds = []; c.cooldowns = []; c.skillCasts = [];
                        c.isClone = true;
                        c.spin = c.maxSpin = (def.cloneSpin || 35);
                        c.cloneLife = rushDur;
                        c.clonePoisonTime = 0;
                        c.launched = true; c.active = true;
                        let cdx = 1, cdy = 0;
                        if (opp) { cdx = opp.x - sx; cdy = opp.y - sy; }
                        if (Math.sqrt(cdx * cdx + cdy * cdy) < 0.5) { cdx = Math.cos(ang); cdy = Math.sin(ang); }
                        const cd = Math.sqrt(cdx * cdx + cdy * cdy) || 1;
                        c.vx = (cdx / cd) * rsp;
                        c.vy = (cdy / cd) * rsp;
                        c.buffs.frenzy = rushDur;
                        this.clones.push(c);
                    }
                    break;
                }
                case 'core':
                    this.x = ARENA_W / 2; this.y = ARENA_H / 2;
                    this.vx = 0; this.vy = 0;
                    this.buffs.core = def.duration * 60;
                    break;
                case 'poison':
                    this.buffs.aura = def.duration * 60;
                    break;
                case 'titan': {
                    // 磐石大招二（與 game.js 同源）：三倍體型、無敵＋吸引 6 秒，之後維持體型 3 秒
                    this.buffs.titan = (def.duration || 6) * 60;
                    this.buffs.titanSize = ((def.duration || 6) + (def.linger || 3)) * 60;
                    this.radius = this.baseRadius * (def.scale || 3);
                    break;
                }
                case 'mirror': {
                    // 旋風大招二（與 game.js 同源）：分身成三個，分身放毒 6 秒；分身可破、本體無敵 6 秒；分身再留 3 秒
                    this.buffs.mirror = (def.duration || 6) * 60;
                    this.clones = [];
                    const n = def.clones || 2;
                    for (let k = 0; k < n; k++) {
                        const ang = (k / n) * Math.PI * 2 + R() * 0.5;
                        const sx = Math.max(this.baseRadius, Math.min(ARENA_W - this.baseRadius, this.x + Math.cos(ang) * 80));
                        const sy = Math.max(this.baseRadius, Math.min(ARENA_H - this.baseRadius, this.y + Math.sin(ang) * 80));
                        const c = new SimBey(sx, sy, 'stamina');
                        c.skillIds = []; c.cooldowns = []; c.skillCasts = [];
                        c.isClone = true;
                        c.spin = c.maxSpin = (def.cloneSpin || 35);
                        c.cloneLife = ((def.duration || 6) + (def.linger || 3)) * 60;
                        c.clonePoisonTime = (def.duration || 6) * 60;
                        c.launched = true; c.active = true;
                        c.vx = this.vx * 0.5 + Math.cos(ang) * 3;
                        c.vy = this.vy * 0.5 + Math.sin(ang) * 3;
                        this.clones.push(c);
                    }
                    break;
                }
                default: return false;
            }
            this.cooldowns[slot] = def.cooldown * 60;
            this.skillCasts[slot]++;
            return true;
        }
        updateSkills(dt, opp) {
            for (let i = 0; i < this.cooldowns.length; i++) if (this.cooldowns[i] > 0) this.cooldowns[i] -= dt;
            const b = this.buffs;
            for (const k of ['frenzy', 'core', 'aura', 'poison', 'titan', 'titanSize', 'mirror']) if (b[k] > 0) b[k] -= dt;
            if (b.poisonHitCd > 0) b.poisonHitCd -= dt;
            // 狂暴亂衝（與 game.js 同源）：直線衝刺，途中不轉彎；方向只由撞牆/撞敵改變
            if (b.frenzy > 0 && this.active) {
                const sp = SKILL_DEFS.frenzy.speed;
                const cur = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                if (cur > 0.01) {
                    this.vx = (this.vx / cur) * sp;
                    this.vy = (this.vy / cur) * sp;
                }
            }
            // 磐石巨像（與 game.js 同源）：前 6 秒無敵＋吸附；體型維持 titanSize 全程，後 3 秒只剩體型
            if (b.titan > 0 && this.active) {
                if (opp && opp.active && opp.spin > 0) {
                    const tdef = SKILL_DEFS.titan;
                    const tdx = opp.x - this.x, tdy = opp.y - this.y;
                    const tdist = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
                    if (tdist <= tdef.radius) {
                        opp.vx -= (tdx / tdist) * tdef.pull * dt;
                        opp.vy -= (tdy / tdist) * tdef.pull * dt;
                    }
                }
            }
            if (b.titanSize > 0) {
                this.radius = this.baseRadius * (SKILL_DEFS.titan.scale || 3);
            } else if (this.radius !== this.baseRadius) {
                this.radius = this.baseRadius;
            }
            if (b.core > 0 && this.active) {
                const cx = ARENA_W / 2, cy = ARENA_H / 2;
                // 自身強力錨定在中心（與 game.js 同源），期間無敵
                this.vx *= (1 - 0.15 * dt);
                this.vy *= (1 - 0.15 * dt);
                this.vx += (cx - this.x) * 0.08 * dt;
                this.vy += (cy - this.y) * 0.08 * dt;
                this.x += (cx - this.x) * Math.min(1, 0.25 * dt);
                this.y += (cy - this.y) * Math.min(1, 0.25 * dt);
                if (opp && opp.active && opp.spin > 0) {
                    const def = SKILL_DEFS.core;
                    const dx = opp.x - this.x, dy = opp.y - this.y;
                    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                    if (dist <= def.radius) {
                        opp.vx -= (dx / dist) * def.pull * dt;
                        opp.vy -= (dy / dist) * def.pull * dt;
                    }
                }
            }
            if (b.aura > 0 && this.active && opp && opp.buffs && opp.active && opp.spin > 0) {
                const def = SKILL_DEFS.poison;
                const dx = opp.x - this.x, dy = opp.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                if (dist <= def.radius + opp.radius && !opp.isInvulnerable() && opp.buffs.poisonHitCd <= 0) {
                    opp.spin -= def.hitDamage;
                    opp.buffs.poison = def.poisonDuration * 60;
                    opp.buffs.poisonHitCd = 60;
                    opp.poisonSrc = this;
                    this.dealt += def.hitDamage;
                }
            }
            if (b.poison > 0 && this.active && this.spin > 0 && !this.isInvulnerable()) {
                const dot = (SKILL_DEFS.poison.dps / 60) * dt;
                this.spin -= dot;
                if (this.poisonSrc) this.poisonSrc.dealt += dot;
            }
            if (this.spin < 0) this.spin = 0;
        }
        update(dt, opp) {
            if (!this.active) return;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            const f = this.stats.friction;
            this.vx *= f; this.vy *= f;
            const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            // 分身不自然耗損（靠存在時間消失）；無敵者也不耗損
            if (this.launched && !this.isInvulnerable() && !this.isClone) {
                this.spin -= 0.04 * dt * (1 + speed * 0.05) * this.stats.spinDecayMult;
            }
            if (this.collisionCooldown > 0) this.collisionCooldown -= dt;
            if (this.wobble > 0) {
                this.wobble -= dt;
                // 狂暴亂衝期間不加隨機漂移（與 game.js 同源），保持直線
                if (!(this.buffs && this.buffs.frenzy > 0)) {
                    this.vx += (R() - 0.5) * 0.3 * dt;
                    this.vy += (R() - 0.5) * 0.3 * dt;
                }
            }
            this.updateSkills(dt, opp);
            if (this.spin <= 0) {
                this.spin = 0;
                this.active = false;
            }
            this.handleWall();
        }
        handleWall() {
            const isFrenzy = !!(this.buffs && this.buffs.frenzy > 0);
            // 狂暴亂衝期間完全彈性反射（與 game.js 同源），入射角＝反射角
            const damping = isFrenzy ? 1.0 : 0.7;
            const mult = this.isInvulnerable() ? 0 : 1;
            const dmg = this.stats.wallDamage * mult;
            if (this.x - this.radius < 0) { this.x = this.radius; this.vx = -this.vx * damping; this.spin -= dmg; }
            if (this.x + this.radius > ARENA_W) { this.x = ARENA_W - this.radius; this.vx = -this.vx * damping; this.spin -= dmg; }
            if (this.y - this.radius < 0) { this.y = this.radius; this.vy = -this.vy * damping; this.spin -= dmg; }
            if (this.y + this.radius > ARENA_H) { this.y = ARENA_H - this.radius; this.vy = -this.vy * damping; this.spin -= dmg; }
            if (this.spin < 0) this.spin = 0;
            if (this.spin <= 0) this.active = false;
        }
    }

    function applyControl(b, up, down, left, right, dt, accel) {
        // 狂暴亂衝／磐石核心期間不受操控
        if (b.buffs && (b.buffs.frenzy > 0 || b.buffs.core > 0)) return;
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
        const max = (typeof b.getEffectiveMaxSpeed === 'function') ? b.getEffectiveMaxSpeed() : b.stats.maxSpeed;
        if (s > max) {
            b.vx = (b.vx / s) * max;
            b.vy = (b.vy / s) * max;
        }
    }

    // 與 game.js checkCollision 同源（含隨機彈性、偏轉、攻防乘區＋技能修正）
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
        const speedDiff = s1 - s2;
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
            const extraPush = impact * 0.55 * advantage * knockMult * (0.8 + R() * 0.5);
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
            const defInv = defender.isInvulnerable();
            const atkInv = attacker.isInvulnerable();
            if (!defInv) {
                const dmg = impact * (0.6 + R() * 0.3) * randSpin * attacker.stats.attackMult * defender.stats.defenseMult;
                defender.spin -= dmg;
                attacker.dealt += dmg;
            }
            if (!atkInv) attacker.spin -= impact * (0.22 + R() * 0.15) * randSpin * attacker.stats.defenseMult;
            if (!defInv) defender.wobble = (35 + impact * 5 + R() * 20) * (1 - defender.stats.wobbleResist);
            if (!atkInv) attacker.wobble = Math.max(attacker.wobble, 8 * (1 - attacker.stats.wobbleResist * 0.5));
        } else {
            const spinLoss = impact * 0.5 * randSpin;
            const d1 = b1.isInvulnerable(), d2 = b2.isInvulnerable();
            if (!d1) { const dd = spinLoss * b2.stats.attackMult * b1.stats.defenseMult; b1.spin -= dd; b2.dealt += dd; }
            if (!d2) { const dd = spinLoss * b1.stats.attackMult * b2.stats.defenseMult; b2.spin -= dd; b1.dealt += dd; }
            if (!d1) b1.wobble = Math.max(b1.wobble, (12 + R() * 10) * (1 - b1.stats.wobbleResist));
            if (!d2) b2.wobble = Math.max(b2.wobble, (12 + R() * 10) * (1 - b2.stats.wobbleResist));
        }
        b1.collisionCooldown = 8 + R() * 6;
        b2.collisionCooldown = 8 + R() * 6;
        if (b1.spin < 0) b1.spin = 0;
        if (b2.spin < 0) b2.spin = 0;
        if (b1.spin <= 0) b1.active = false;
        if (b2.spin <= 0) b2.active = false;
        return true;
    }

    // ---------------- Headless Bot（沿用 game.js 五種走位＋技能策略的簡化版） ----------------
    class SimBot {
        constructor(bey, target) {
            this.b = bey; this.t = target;
            this.strategy = 'rush';
            this.strategyTimer = 240 + R() * 240;
            this.orbitDir = R() < 0.5 ? -1 : 1;
            this.jitterX = 0; this.jitterY = 0; this.jitterTimer = 0;
            this.decisionTimer = 0;
            this.held = { up: false, down: false, left: false, right: false };
            this.skillTimer = 120 + R() * 120;
            this.pick(true);
        }
        pick(initial) {
            const id = this.b.typeId;
            let pool;
            if (id === 'attack') pool = ['rush', 'rush', 'intercept', 'flank', 'harass'];
            else if (id === 'defense') pool = ['ambush', 'intercept', 'rush', 'flank', 'harass'];
            else pool = ['harass', 'flank', 'intercept', 'rush', 'ambush'];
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
        useSkills() {
            const b = this.b, t = this.t;
            if (!b.active || !b.launched || b.spin <= 0 || !t.active) return;
            const dx = t.x - b.x, dy = t.y - b.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const frac = b.maxSpin ? b.spin / b.maxSpin : 1;
            const id = b.typeId;
            // 各自大招優先（磐石/旋風有兩招大招：slot 1＋slot 2）
            if (id === 'attack') {
                if (dist < 380 && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
                if (dist < 450 && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
            } else if (id === 'defense') {
                if ((dist < 550 || frac < 0.6) && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
                if ((dist > 150 || frac < 0.7) && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
            } else {
                if ((frac < 0.9 || dist < 650) && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
                if (dist < 800 && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
            }
            if (dist > 120 && dist < 450 && b.skillReady(0)) { b.tryCastSkill(0, t); return; }
        }
        update(dt) {
            const b = this.b, t = this.t;
            if (!b.active || !b.launched || !t.active) return;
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
            this.skillTimer -= dt;
            if (this.skillTimer <= 0) {
                this.skillTimer = 30 + R() * 30;
                this.useSkills();
            }
        }
    }

    // ---------------- 分身更新（與 game.js updateClones 同源的確定性版本） ----------------
    // 分身追擊敵方主陀螺；毒發作期間對敵方主體與敵方分身放毒，傷害記在主人帳上
    function clonePoisonOne(c, owner, victim) {
        if (!c || !c.active || c.spin <= 0) return;
        if (!victim || !victim.active || victim.spin <= 0 || !victim.buffs) return;
        if (victim.isInvulnerable()) return;
        const def = SKILL_DEFS.mirror;
        const dx = victim.x - c.x, dy = victim.y - c.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dist <= (def.poisonRadius || 220) + victim.radius && victim.buffs.poisonHitCd <= 0) {
            victim.spin -= (def.hitDamage || 7);
            victim.buffs.poison = (def.poisonDuration || 4) * 60;
            victim.buffs.poisonHitCd = 60;
            victim.poisonSrc = owner;
            owner.dealt += (def.hitDamage || 7);
        }
    }
    function updateSimClones(owner, foe, dt) {
        if (!owner || !owner.clones || !foe) return;
        for (const c of owner.clones) {
            if (!c.active || c.spin <= 0) continue;
            // 橫衝直撞的分身不轉彎（與 game.js 同源）
            const isRushing = !!(c.buffs && c.buffs.frenzy > 0);
            if (foe.active && !isRushing) {
                const dx = foe.x - c.x, dy = foe.y - c.y;
                const d = Math.sqrt(dx * dx + dy * dy) || 1;
                if (d > 1) {
                    c.vx += (dx / d) * c.stats.accel * dt;
                    c.vy += (dy / d) * c.stats.accel * dt;
                }
                limitSpeed(c);
            }
            c.update(dt, foe);
            if (c.clonePoisonTime > 0) c.clonePoisonTime -= dt;
            if (c.cloneLife > 0) c.cloneLife -= dt;
            if (c.cloneLife <= 0) { c.active = false; continue; }
            if (c.clonePoisonTime > 0) {
                clonePoisonOne(c, owner, foe);
                if (foe.clones) {
                    for (const fc of foe.clones) {
                        if (fc !== c) clonePoisonOne(c, owner, fc);
                    }
                }
            }
        }
        owner.clones = owner.clones.filter(function (c) { return c.active && c.spin > 0 && c.cloneLife > 0; });
    }

    // ---------------- 單場對戰 ----------------
    function runBattle(typeA, typeB, opts) {
        opts = opts || {};
        const seed = (opts.seed === undefined) ? 1 : opts.seed;
        const launchPower = (opts.launchPower === undefined) ? 85 : opts.launchPower;
        const maxFrames = opts.maxFrames || 3600;
        setRng(mulberry32(seed));
        const a = new SimBey(150, ARENA_H / 2, typeA);
        const b = new SimBey(ARENA_W - 150, ARENA_H / 2, typeB);
        a.launch(launchPower, 0);
        b.launch(launchPower, Math.PI);
        const botA = new SimBot(a, b);
        const botB = new SimBot(b, a);
        let frames = 0;
        const dt = 1;
        for (frames = 0; frames < maxFrames; frames++) {
            botA.update(dt);
            botB.update(dt);
            updateSimClones(a, b, dt);
            updateSimClones(b, a, dt);
            a.update(dt, b);
            b.update(dt, a);
            collide(a, b);
            for (const c of a.clones) {
                if (!c.active) continue;
                collide(c, b);
                for (const c2 of b.clones) { if (c2.active) collide(c, c2); }
            }
            for (const c of b.clones) {
                if (!c.active) continue;
                collide(c, a);
            }
            const aDead = !a.active && a.spin <= 0;
            const bDead = !b.active && b.spin <= 0;
            if (aDead || bDead) break;
        }
        let winner; // 1 = A, 2 = B, 0 = 平手
        const aDead = !a.active && a.spin <= 0;
        const bDead = !b.active && b.spin <= 0;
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
            castsA: a.skillCasts.slice(), castsB: b.skillCasts.slice(),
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
                    castsA: [0, 0, 0], castsB: [0, 0, 0]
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
                    for (let i = 0; i < 3; i++) { st.castsA[i] += (r.castsA[i] || 0); st.castsB[i] += (r.castsB[i] || 0); }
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
            totals[t] = { games: 0, wins: 0, damageDealt: 0, frames: 0, casts: [0, 0, 0] };
        });
        pairs.forEach(function (p) {
            const ta = totals[p.a], tb = totals[p.b];
            ta.games += p.games; tb.games += p.games;
            ta.wins += p.winsA; tb.wins += p.winsB;
            ta.damageDealt += p.damageA; tb.damageDealt += p.damageB;
            ta.frames += p.frames; tb.frames += p.frames;
            for (let i = 0; i < 3; i++) { ta.casts[i] += (p.castsA[i] || 0); tb.casts[i] += (p.castsB[i] || 0); }
        });
        const summary = BEYBLADE_ORDER.map(function (t) {
            const s = totals[t];
            return {
                bey: t, name: BEYBLADE_TYPES[t].name,
                games: s.games, wins: s.wins,
                winRate: pct(s.wins, s.games),
                avgDamage: s.games ? s.damageDealt / s.games : 0,
                avgFrames: s.games ? s.frames / s.games : 0,
                avgCasts: s.casts.map(function (c) { return s.games ? c / s.games : 0; })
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
            if (s.bey === 'attack') {
                changes.push(excess > 0 ? '狂暴亂衝：duration -1s 或 cooldown +2s（二選一）；烈焰群衝：cloneSpin -5（二選一）' : '狂暴亂衝：duration +1s 或 cooldown -1s（二選一）');
            } else if (s.bey === 'defense') {
                changes.push(excess > 0 ? '磐石核心：pull -0.1 或 radius -80（二選一）；磐石巨像：duration -1s（二選一）' : '磐石核心：pull +0.1 或 cooldown -1s（二選一）');
            } else {
                changes.push(excess > 0 ? '毒霧瀰漫：dps -0.5 或 hitDamage -1（二選一）；旋風分身：cloneSpin -5（二選一）' : '毒霧瀰漫：dps +0.5 或 cooldown -1s（二選一）');
            }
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
        ARENA_W: ARENA_W, ARENA_H: ARENA_H,
        BEYBLADE_TYPES: BEYBLADE_TYPES, BEYBLADE_ORDER: BEYBLADE_ORDER,
        SKILL_DEFS: SKILL_DEFS,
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

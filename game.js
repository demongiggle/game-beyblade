// ==================== 戰鬥陀螺大對戰 ====================
// 核心遊戲引擎

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// 設定畫布大小
canvas.width = 900;
canvas.height = 700;

// ==================== 陀螺貼圖預載（assets 去背 PNG，失敗自動 fallback 程序繪製） ====================
const BEY_TEXTURE_FILES = {
    attack: 'assets/bey-attack.png',
    defense: 'assets/bey-defense.png',
    stamina: 'assets/bey-stamina.png'
};
const BEY_TEXTURES = {
    attack: { img: null, ok: false },
    defense: { img: null, ok: false },
    stamina: { img: null, ok: false }
};
function loadBeyTextures() {
    try {
        Object.keys(BEY_TEXTURE_FILES).forEach(id => {
            const im = new Image();
            im.onload = () => { BEY_TEXTURES[id].ok = true; };
            im.onerror = () => { BEY_TEXTURES[id].ok = false; };
            im.src = BEY_TEXTURE_FILES[id];
            BEY_TEXTURES[id].img = im;
        });
    } catch (e) { /* 無圖環境直接 fallback */ }
}
function beyTextureReady(typeId) {
    const t = BEY_TEXTURES[typeId];
    return !!(t && t.ok && t.img && t.img.complete && t.img.naturalWidth > 0);
}
loadBeyTextures();

// ==================== 遊戲狀態 ====================
const GameState = {
    MENU: 'menu',
    HELP: 'help',
    SELECT: 'select',
    LAUNCH: 'launch',
    PLAYING: 'playing',
    ROUND_END: 'round_end',
    GAME_END: 'game_end'
};

let currentState = GameState.MENU;
let gameMode = 'pvp'; // 'pvp' 或 'pve'
let roundNumber = 1;
let scores = { p1: 0, p2: 0 };
const WINS_NEEDED = 2; // 三戰兩勝

// ==================== 陀螺圖鑑 ====================
// 五維顯示值 1-5 僅供選單呈現；下方係數為實戰用
const BEYBLADE_TYPES = {
    attack: {
        id: 'attack',
        name: '烈焰攻擊型',
        desc: '撞擊之王：速度快、打人痛、血量已加強，但掉轉速快',
        color: '#ff4530',
        glowColor: '#ff8844',
        radius: 32,
        bladeCount: 4,
        shape: 'spike',
        display: { speed: 5, stamina: 2, attack: 5, defense: 2, control: 3 },
        launchSpeedMult: 1.15,
        spinMaxMult: 3.45,
        spinDecayMult: 1.35,
        friction: 0.982,
        accel: 0.62,
        maxSpeed: 9.2,
        attackMult: 1.40,
        defenseMult: 1.10,
        knockbackResist: 0.0,
        wobbleResist: 0.0,
        wobbleAccMult: 0.25,
        wallDamage: 3.0,
        skills: ['charge', 'frenzy', 'legion']
    },
    defense: {
        id: 'defense',
        name: '磐石防禦型',
        desc: '不動如山：體積大、被撞不痛不易亂，但跑得慢',
        color: '#22bb66',
        glowColor: '#66ffaa',
        radius: 39,
        bladeCount: 6,
        shape: 'shield',
        display: { speed: 2, stamina: 4, attack: 2, defense: 5, control: 4 },
        launchSpeedMult: 0.9,
        spinMaxMult: 13.2,
        spinDecayMult: 0.9,
        friction: 0.986,
        accel: 0.42,
        maxSpeed: 7.0,
        attackMult: 2.4,
        defenseMult: 0.65,
        knockbackResist: 0.45,
        wobbleResist: 0.55,
        wobbleAccMult: 0.45,
        wallDamage: 1.2,
        skills: ['charge', 'core', 'titan']
    },
    stamina: {
        id: 'stamina',
        name: '旋風持久型',
        desc: '越拖越強：轉速最持久、操控最靈活，攻擊較弱',
        color: '#a866ff',
        glowColor: '#cc99ff',
        radius: 35,
        bladeCount: 3,
        shape: 'dual',
        display: { speed: 3, stamina: 5, attack: 2, defense: 3, control: 5 },
        launchSpeedMult: 1.0,
        spinMaxMult: 11.7,
        spinDecayMult: 0.55,
        friction: 0.988,
        accel: 0.5,
        maxSpeed: 8.0,
        attackMult: 3.0,
        defenseMult: 0.8,
        knockbackResist: 0.15,
        wobbleResist: 0.25,
        wobbleAccMult: 0.5,
        wallDamage: 2.0,
        skills: ['charge', 'poison', 'mirror']
    }
};
const BEYBLADE_ORDER = ['attack', 'defense', 'stamina'];

// ==================== 特殊技能圖鑑 ====================
// 每種陀螺 3 招：slot 0 是共通技「衝撞」，slot 1＋slot 2 是各自大招，機制全部不同
// 1P 按 F（衝撞）/ G（大招一）/ H（大招二），2P 按 ，/ ．/ ／
// 數值請與 sim-core.js 的 SKILL_DEFS 保持一致（同步點）。
const SKILL_DEFS = {
    charge: {
        id: 'charge', bey: 'common', slot: 0, kind: 'small', icon: '💥',
        name: '衝撞', cooldown: 4, duration: 0,
        desc: '共通技：朝對手方向全力衝撞',
        dashPower: 5.5
    },
    frenzy: {
        id: 'frenzy', bey: 'attack', slot: 1, kind: 'ult', icon: '🌪️',
        name: '狂暴亂衝', cooldown: 10, duration: 5,
        desc: '烈焰大招一：開招鎖定敵人方向直線衝刺，途中不轉彎，只在撞牆/撞敵時依物理反射，期間自己不受傷害',
        speed: 52.5
    },
    legion: {
        id: 'legion', bey: 'attack', slot: 2, kind: 'ult', icon: '🔥',
        name: '烈焰群衝', cooldown: 10, duration: 6,
        desc: '烈焰大招二：分身成三個一齊橫衝直撞 6 秒，途中不轉彎，只靠撞牆/撞敵反射，期間不受傷害',
        clones: 2, cloneSpin: 35
    },
    core: {
        id: 'core', bey: 'defense', slot: 1, kind: 'ult', icon: '🧲',
        name: '磐石核心', cooldown: 8, duration: 5,
        desc: '磐石特殊技：瞬移回畫面中心錨定並吸附對手，5 秒無敵',
        radius: 750, pull: 0.85
    },
    poison: {
        id: 'poison', bey: 'stamina', slot: 1, kind: 'ult', icon: '☠️',
        name: '毒霧瀰漫', cooldown: 8, duration: 5,
        desc: '旋風大招一：5 秒毒霧擴及全場，命中傷害並中毒 4 秒',
        radius: 1200, hitDamage: 7, poisonDuration: 4, dps: 2.8
    },
    titan: {
        id: 'titan', bey: 'defense', slot: 2, kind: 'ult', icon: '⛰️',
        name: '磐石巨像', cooldown: 8, duration: 6,
        desc: '磐石大招二：體型變大三倍、無敵並吸引敵人 6 秒，結束後維持三倍體型 3 秒（不再無敵、不再吸引）',
        scale: 3, radius: 750, pull: 0.85, linger: 3
    },
    mirror: {
        id: 'mirror', bey: 'stamina', slot: 2, kind: 'ult', icon: '👥',
        name: '旋風分身', cooldown: 8, duration: 6,
        desc: '旋風大招二：分身成三個，每個分身都會放毒 6 秒；分身可被擊破、自身無敵 6 秒，分身在大招結束後再維持 3 秒',
        clones: 2, cloneSpin: 35, poisonRadius: 220, hitDamage: 7, poisonDuration: 4, dps: 2.8, linger: 3
    }
};

// 選擇狀態（整場沿用，下一回合不重選）
let selectedP1 = null;
let selectedP2 = null;
let currentPicker = 1;
let pendingSelection = null;

// ==================== 陀螺類別 ====================
class Beyblade {
    constructor(x, y, typeId, playerId) {
        const t = BEYBLADE_TYPES[typeId] || BEYBLADE_TYPES.attack;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.typeId = t.id;
        this.typeName = t.name;
        this.stats = t;
        this.radius = t.radius;
        this.color = t.color;
        this.glowColor = t.glowColor;
        this.bladeCount = t.bladeCount;
        this.shape = t.shape;
        this.playerId = playerId;
        this.playerColor = playerId === 1 ? '#0088ff' : '#ff4444';
        
        // 旋轉系統
        this.spin = 100; // 旋轉值（生命值）
        this.maxSpin = 100;
        this.rotation = 0; // 視覺旋轉角度
        this.rotationSpeed = 0.3;
        
        // 發射狀態
        this.launched = false;
        this.active = true;
        
        // 發射位置
        this.launchX = x;
        this.launchY = y;
        
        // 特效
        this.trail = [];
        this.collisionCooldown = 0;
        // 被撞後的操控混亂計時（越大越難操控）
        this.wobble = 0;

        // 特殊技能狀態（烈焰 2 招、磐石/旋風 3 招：共通衝撞＋各自大招；cooldown 單位：幀，60 幀 = 1 秒）
        const skillIds = (t.skills && t.skills.length >= 2) ? t.skills.slice(0, 3) : ['charge', 'frenzy'];
        this.skillIds = skillIds;
        this.cooldowns = skillIds.map(() => 0);
        this.buffs = { frenzy: 0, core: 0, aura: 0, poison: 0, poisonHitCd: 0, titan: 0, titanSize: 0, mirror: 0 };
        this.baseRadius = t.radius;
        this.clones = []; // 旋風分身：分身陀螺陣列（只有施放分身後才有）
        this.frenzyTarget = null;
        this.frenzyRetarget = 0;
        this.shockwaves = []; // 視覺衝擊波：{ r, maxR, life }
        this.skillCasts = skillIds.map(() => 0);
    }

    // ---------- 特殊技能狀態機（共通衝撞＋各自特殊技） ----------
    skillDef(slot) {
        return SKILL_DEFS[this.skillIds[slot]];
    }

    skillReady(slot) {
        return this.launched && this.active && this.spin > 0 && this.cooldowns[slot] <= 0;
    }

    // 是否無敵（亂衝、核心、巨像、鏡像本體期間：不受任何傷害，轉速也不自然耗損）
    isInvulnerable() {
        return (this.buffs.frenzy > 0) || (this.buffs.core > 0) || (this.buffs.titan > 0) || (this.buffs.mirror > 0);
    }

    getEffectiveMaxSpeed() {
        if (this.buffs.frenzy > 0) return SKILL_DEFS.frenzy.speed;
        return this.stats.maxSpeed;
    }

    arenaSize() {
        if (typeof canvas !== 'undefined' && canvas && canvas.width) {
            return { w: canvas.width, h: canvas.height };
        }
        return { w: 900, h: 700 };
    }

    pickFrenzyTarget() {
        const a = this.arenaSize();
        const m = 80;
        this.frenzyTarget = {
            x: m + Math.random() * (a.w - m * 2),
            y: m + Math.random() * (a.h - m * 2)
        };
    }

    // 施放技能（opponent 可省略；回傳是否成功）
    tryCastSkill(slot, opponent) {
        if (slot < 0 || slot >= this.skillIds.length) return false;
        if (!this.launched || !this.active || this.spin <= 0) return false;
        if (typeof currentState !== 'undefined' && typeof GameState !== 'undefined') {
            if (currentState !== GameState.PLAYING) return false;
        }
        if (this.cooldowns[slot] > 0) return false;
        const def = this.skillDef(slot);
        if (!def) return false;
        const opp = opponent || null;

        switch (def.id) {
            case 'charge': {
                // 共通技：朝對手全力衝撞（靠速度自然打出攻擊方優勢）
                let dx = this.vx, dy = this.vy;
                if (opp) { dx = opp.x - this.x; dy = opp.y - this.y; }
                if (Math.sqrt(dx * dx + dy * dy) < 0.5) { dx = 1; dy = 0; }
                const d = Math.sqrt(dx * dx + dy * dy) || 1;
                this.vx += (dx / d) * def.dashPower;
                this.vy += (dy / d) * def.dashPower;
                break;
            }
            case 'frenzy': {
                // 烈焰特殊技：開招瞬間鎖定敵人方向直線衝刺，途中不轉彎；
                // 之後只靠撞牆/撞敵改變方向（物理反射），期間不受傷害（操控暫時交給技能）
                this.buffs.frenzy = def.duration * 60;
                this.frenzyTarget = null;
                this.frenzyRetarget = 0;
                {
                    const sp0 = def.speed || 10.5;
                    let dx0 = 1, dy0 = 0;
                    if (opp) { dx0 = opp.x - this.x; dy0 = opp.y - this.y; }
                    else { dx0 = this.vx; dy0 = this.vy; }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) {
                        dx0 = this.vx; dy0 = this.vy;
                    }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) { dx0 = 1; dy0 = 0; }
                    const d0 = Math.sqrt(dx0 * dx0 + dy0 * dy0) || 1;
                    this.vx = (dx0 / d0) * sp0;
                    this.vy = (dy0 / d0) * sp0;
                }
                break;
            }
            case 'legion': {
                // 烈焰大招二：分身成三個（本體＋2 分身）一齊橫衝直撞 6 秒；
                // 本體與分身都鎖定方向直線衝刺（沿用狂暴亂衝機制：不轉彎、物理反射、無敵）
                const rushDur = (def.duration || 6) * 60;
                const sp = SKILL_DEFS.frenzy.speed;
                this.buffs.frenzy = rushDur;
                {
                    let dx0 = 1, dy0 = 0;
                    if (opp) { dx0 = opp.x - this.x; dy0 = opp.y - this.y; }
                    else { dx0 = this.vx; dy0 = this.vy; }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) {
                        dx0 = this.vx; dy0 = this.vy;
                    }
                    if (Math.sqrt(dx0 * dx0 + dy0 * dy0) < 0.5) { dx0 = 1; dy0 = 0; }
                    const d0 = Math.sqrt(dx0 * dx0 + dy0 * dy0) || 1;
                    this.vx = (dx0 / d0) * sp;
                    this.vy = (dy0 / d0) * sp;
                }
                this.clones = [];
                {
                    const a = this.arenaSize();
                    const n = def.clones || 2;
                    for (let k = 0; k < n; k++) {
                        const ang = (k / n) * Math.PI * 2 + Math.random() * 0.5;
                        const sx = Math.max(this.baseRadius, Math.min(a.w - this.baseRadius, this.x + Math.cos(ang) * 80));
                        const sy = Math.max(this.baseRadius, Math.min(a.h - this.baseRadius, this.y + Math.sin(ang) * 80));
                        const c = new Beyblade(sx, sy, 'attack', this.playerId);
                        c.skillIds = []; c.cooldowns = []; c.skillCasts = [];
                        c.isClone = true;
                        c.typeName = '烈焰分身';
                        c.spin = c.maxSpin = (def.cloneSpin || 35);
                        c.cloneLife = rushDur;
                        c.clonePoisonTime = 0;
                        c.launched = true; c.active = true;
                        // 分身鎖定敵人方向直線衝刺（與狂暴亂衝同速）
                        let cdx = 1, cdy = 0;
                        if (opp) { cdx = opp.x - sx; cdy = opp.y - sy; }
                        if (Math.sqrt(cdx * cdx + cdy * cdy) < 0.5) { cdx = Math.cos(ang); cdy = Math.sin(ang); }
                        const cd = Math.sqrt(cdx * cdx + cdy * cdy) || 1;
                        c.vx = (cdx / cd) * sp;
                        c.vy = (cdy / cd) * sp;
                        c.buffs.frenzy = rushDur;
                        this.clones.push(c);
                    }
                }
                if (typeof addFloatText === 'function') {
                    try { addFloatText(this.x, this.y - this.radius - 24, '🔥 群衝！', '#ff8844'); } catch (e) {}
                }
                break;
            }
            case 'core': {
                // 磐石特殊技：回到畫面中心並錨定，5 秒吸附對手＋無敵
                const a = this.arenaSize();
                this.x = a.w / 2;
                this.y = a.h / 2;
                this.vx = 0;
                this.vy = 0;
                this.buffs.core = def.duration * 60;
                this.shockwaves.push({ r: 10, maxR: def.radius, life: 40 });
                break;
            }
            case 'poison': {
                // 旋風特殊技：5 秒向四周散發毒氣
                this.buffs.aura = def.duration * 60;
                break;
            }
            case 'titan': {
                // 磐石大招二：體型變大三倍、無敵並吸引敵人 6 秒；
                // 結束後維持三倍體型 3 秒（不再無敵、不再吸引）
                this.buffs.titan = (def.duration || 6) * 60;
                this.buffs.titanSize = ((def.duration || 6) + (def.linger || 3)) * 60;
                this.radius = this.baseRadius * (def.scale || 3);
                this.shockwaves.push({ r: 10, maxR: def.radius || 750, life: 40 });
                break;
            }
            case 'mirror': {
                // 旋風大招二：分身成三個（本體＋2 分身），分身放毒 6 秒；
                // 分身可被擊破、本體無敵 6 秒；大招結束後分身再維持 3 秒
                this.buffs.mirror = (def.duration || 6) * 60;
                this.clones = [];
                {
                    const a = this.arenaSize();
                    const n = def.clones || 2;
                    for (let k = 0; k < n; k++) {
                        const ang = (k / n) * Math.PI * 2 + Math.random() * 0.5;
                        const sx = Math.max(this.baseRadius, Math.min(a.w - this.baseRadius, this.x + Math.cos(ang) * 80));
                        const sy = Math.max(this.baseRadius, Math.min(a.h - this.baseRadius, this.y + Math.sin(ang) * 80));
                        const c = new Beyblade(sx, sy, 'stamina', this.playerId);
                        c.skillIds = []; c.cooldowns = []; c.skillCasts = [];
                        c.isClone = true;
                        c.typeName = '旋風分身';
                        c.spin = c.maxSpin = (def.cloneSpin || 35);
                        c.cloneLife = ((def.duration || 6) + (def.linger || 3)) * 60;
                        c.clonePoisonTime = (def.duration || 6) * 60;
                        c.launched = true; c.active = true;
                        c.vx = this.vx * 0.5 + Math.cos(ang) * 3;
                        c.vy = this.vy * 0.5 + Math.sin(ang) * 3;
                        this.clones.push(c);
                    }
                }
                if (typeof addFloatText === 'function') {
                    try { addFloatText(this.x, this.y - this.radius - 24, '👥 分身！', '#66ddff'); } catch (e) {}
                }
                break;
            }
            default:
                return false;
        }

        this.cooldowns[slot] = def.cooldown * 60;
        this.skillCasts[slot]++;
        if (typeof createParticles === 'function') {
            try { createParticles(this.x, this.y, this.glowColor || '#ffffff', 14); } catch (e) {}
        }
        if (typeof addFloatText === 'function') {
            try { addFloatText(this.x, this.y - this.radius - 24, `${def.icon} ${def.name}！`, '#ffcc00'); } catch (e) {}
        }
        return true;
    }

    // 每幀更新技能 CD、buff、毒氣與中毒（需傳入對手才能結算吸附／毒氣）
    updateSkills(dt, opponent) {
        for (let i = 0; i < this.cooldowns.length; i++) {
            if (this.cooldowns[i] > 0) this.cooldowns[i] -= dt;
        }
        const b = this.buffs;
        for (const k of ['frenzy', 'core', 'aura', 'poison', 'titan', 'titanSize', 'mirror']) {
            if (b[k] > 0) b[k] -= dt;
        }
        if (b.poisonHitCd > 0) b.poisonHitCd -= dt;

        // 狂暴亂衝：直線衝刺，途中不轉彎不追蹤；方向只由撞牆/撞敵改變，摩擦掉速每幀補回大招速度
        if (b.frenzy > 0 && this.active) {
            const sp = SKILL_DEFS.frenzy.speed;
            const cur = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            if (cur > 0.01) {
                this.vx = (this.vx / cur) * sp;
                this.vy = (this.vy / cur) * sp;
            }
            if (typeof createParticles === 'function' && Math.random() < 0.5) {
                try { createParticles(this.x, this.y, '#ff8830', 1); } catch (e) {}
            }
        }

        // 磐石巨像：前 6 秒無敵＋吸附對手；體型維持 titanSize 全程（9 秒），後 3 秒只剩體型
        if (b.titan > 0 && this.active) {
            if (opponent && opponent.active && opponent.spin > 0) {
                const def = SKILL_DEFS.titan;
                const dx = opponent.x - this.x, dy = opponent.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                if (dist <= def.radius) {
                    opponent.vx -= (dx / dist) * def.pull * dt;
                    opponent.vy -= (dy / dist) * def.pull * dt;
                }
            }
        }
        if (b.titanSize > 0) {
            this.radius = this.baseRadius * (SKILL_DEFS.titan.scale || 3);
        } else if (this.radius !== this.baseRadius) {
            this.radius = this.baseRadius;
        }
        // 磐石核心：錨定畫面中心（無敵）並吸附對手
        if (b.core > 0 && this.active) {
            const a = this.arenaSize();
            const cx = a.w / 2, cy = a.h / 2;
            // 自身強力錨定在中心：被撞開也能每幀拉回，期間無敵（isInvulnerable 涵蓋 core）
            this.vx *= (1 - 0.15 * dt);
            this.vy *= (1 - 0.15 * dt);
            this.vx += (cx - this.x) * 0.08 * dt;
            this.vy += (cy - this.y) * 0.08 * dt;
            this.x += (cx - this.x) * Math.min(1, 0.25 * dt);
            this.y += (cy - this.y) * Math.min(1, 0.25 * dt);
            if (opponent && opponent.active && opponent.spin > 0) {
                const def = SKILL_DEFS.core;
                const dx = opponent.x - this.x, dy = opponent.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                if (dist <= def.radius) {
                    opponent.vx -= (dx / dist) * def.pull * dt;
                    opponent.vy -= (dy / dist) * def.pull * dt;
                }
            }
        }

        // 毒氣：範圍內命中造成傷害並上毒（4 秒）；無敵者不受影響
        if (b.aura > 0 && this.active && opponent && opponent.buffs && opponent.active && opponent.spin > 0) {
            const def = SKILL_DEFS.poison;
            const dx = opponent.x - this.x, dy = opponent.y - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const oppInv = (typeof opponent.isInvulnerable === 'function') && opponent.isInvulnerable();
            if (dist <= def.radius + opponent.radius && !oppInv && opponent.buffs.poisonHitCd <= 0) {
                opponent.spin -= def.hitDamage;
                opponent.buffs.poison = def.poisonDuration * 60;
                opponent.buffs.poisonHitCd = 60;
                if (typeof addFloatText === 'function') {
                    try { addFloatText(opponent.x, opponent.y - opponent.radius - 16, '☠️ 中毒！', '#88ff88'); } catch (e) {}
                }
            }
            if (typeof createParticles === 'function' && Math.random() < 0.6) {
                try {
                    const ang = Math.random() * Math.PI * 2;
                    const rr = Math.random() * def.radius;
                    createParticles(this.x + Math.cos(ang) * rr, this.y + Math.sin(ang) * rr, '#66dd66', 1);
                } catch (e) {}
            }
        }

        // 中毒：每秒扣血（無敵可免）
        if (b.poison > 0 && this.active && this.spin > 0 && !this.isInvulnerable()) {
            this.spin -= (SKILL_DEFS.poison.dps / 60) * dt;
        }

        // 衝擊波動畫
        for (const s of this.shockwaves) {
            s.r += (s.maxR - s.r) * 0.12 * dt;
            s.life -= dt;
        }
        this.shockwaves = this.shockwaves.filter(s => s.life > 0);
        if (this.spin < 0) this.spin = 0;
    }

    // 發射陀螺（力道同時決定初速與旋轉值，才有實質意義；再乘上陀螺特性）
    launch(power, angle) {
        const p = Math.max(0, Math.min(100, power));
        const speed = (3 + p * 0.12) * this.stats.launchSpeedMult;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        // 弱發射轉不久、強發射轉得久；持久型上限更高、攻擊型上限更低
        this.maxSpin = (55 + p * 0.45) * this.stats.spinMaxMult;
        this.spin = this.maxSpin;
        this.launched = true;
        this.active = true;
    }
    
    // 更新陀螺狀態（opponent 可選：有傳才結算力場影響對手）
    update(dt, opponent) {
        if (!this.active) return;
        
        // 更新位置
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        
        // 摩擦力減速（各陀螺不同）
        const friction = this.stats.friction;
        this.vx *= friction;
        this.vy *= friction;
        
        // 根據速度調整旋轉
        const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        this.rotation += this.rotationSpeed * (1 + speed * 0.1) * dt;
        
        // 旋轉值隨時間減少（持久型掉最慢、攻擊型掉最快；無敵狀態不耗損）
        if (this.launched && !(typeof this.isInvulnerable === 'function' && this.isInvulnerable())) {
            this.spin -= 0.04 * dt * (1 + speed * 0.05) * this.stats.spinDecayMult;
        }
        
        // 碰撞冷卻
        if (this.collisionCooldown > 0) {
            this.collisionCooldown -= dt;
        }
        // 被撞混亂衰減（狂暴亂衝期間不加隨機漂移，保持直線；只由碰撞改變方向）
        if (this.wobble > 0) {
            this.wobble -= dt;
            const isFrenzy = !!(this.buffs && this.buffs.frenzy > 0);
            if (!isFrenzy) {
                // 混亂中陀螺會亂晃：加一點隨機漂移
                this.vx += (Math.random() - 0.5) * 0.3 * dt;
                this.vy += (Math.random() - 0.5) * 0.3 * dt;
            }
        }
        
        // 記錄軌跡
        if (speed > 2) {
            this.trail.push({ x: this.x, y: this.y, alpha: 1 });
            if (this.trail.length > 20) {
                this.trail.shift();
            }
        }
        
        // 更新軌跡透明度
        this.trail.forEach(t => t.alpha -= 0.05 * dt);
        this.trail = this.trail.filter(t => t.alpha > 0);
        
        // 技能 CD / buff / 力場結算
        if (typeof this.updateSkills === 'function') this.updateSkills(dt, opponent);

        // 檢查是否出局 (只有 spin 歸零才出局；速度歸零不停賽)
        if (this.spin <= 0) {
            this.spin = 0;
            this.active = false;
        }
        
        // 牆壁碰撞
        this.handleWallCollision();
    }
    
    // 牆壁碰撞處理（防禦型最硬、攻擊型最脆；狂暴亂衝期間完全彈性反射，入射角＝反射角）
    handleWallCollision() {
        const isFrenzy = !!(this.buffs && this.buffs.frenzy > 0);
        // 狂暴亂衝中：完全彈性（damping 1.0），方向只在這裡改變；平時 0.7 會吸能
        const damping = isFrenzy ? 1.0 : 0.7;
        const wallDmg = this.stats.wallDamage;
        // 無敵狀態撞牆也不扣血
        const wallMult = (typeof this.isInvulnerable === 'function' && this.isInvulnerable()) ? 0 : 1;

        if (this.x - this.radius < 0) {
            this.x = this.radius;
            this.vx = -this.vx * damping;
            this.spin -= wallDmg * wallMult;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.x + this.radius > canvas.width) {
            this.x = canvas.width - this.radius;
            this.vx = -this.vx * damping;
            this.spin -= wallDmg * wallMult;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y - this.radius < 0) {
            this.y = this.radius;
            this.vy = -this.vy * damping;
            this.spin -= wallDmg * wallMult;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y + this.radius > canvas.height) {
            this.y = canvas.height - this.radius;
            this.vy = -this.vy * damping;
            this.spin -= wallDmg * wallMult;
            createParticles(this.x, this.y, this.color, 5);
        }
    }
    
    // 繪製陀螺
    draw() {
        if (!this.active && this.spin <= 0) return;
        
        ctx.save();
        // 被撞混亂時抖動，提示操控不穩
        if (this.wobble > 0) {
            ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
        }
        
        // 繪製軌跡
        this.trail.forEach(t => {
            ctx.beginPath();
            ctx.arc(t.x, t.y, this.radius * 0.6, 0, Math.PI * 2);
            ctx.fillStyle = this.color + Math.floor(t.alpha * 120).toString(16).padStart(2, '0');
            ctx.fill();
        });
        
        // 發光效果
        ctx.shadowColor = this.glowColor;
        ctx.shadowBlur = 20;

        // ===== 精緻陀螺本體：金屬外環（固定）＋貼圖/刻紋核心（旋轉）＋高光軸心 =====
        this.drawBeyRim();
        this.drawBeyCore();
        this.drawBeyGloss();

        ctx.restore();

        // 毒氣範圍（散發中）
        if (this.buffs && this.buffs.aura > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(this.x, this.y, SKILL_DEFS.poison.radius, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(80, 200, 80, 0.10)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(120, 255, 120, 0.55)';
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 8]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
        }

        // 衝擊波（核心傳送）
        if (this.shockwaves && this.shockwaves.length) {
            ctx.save();
            this.shockwaves.forEach(s => {
                ctx.beginPath();
                ctx.arc(this.x, this.y, s.r, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 220, 120, 0.8)';
                ctx.lineWidth = 4;
                ctx.stroke();
            });
            ctx.restore();
        }

        // Buff 狀態環
        if (this.active && this.buffs) {
            ctx.save();
            if (this.buffs.frenzy > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 8, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 110, 40, 0.95)';
                ctx.lineWidth = 4;
                ctx.stroke();
            }
            if (this.buffs.core > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 10, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 210, 90, 0.95)';
                ctx.lineWidth = 5;
                ctx.stroke();
            }
            if (this.buffs.titan > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 12, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 140, 40, 0.95)';
                ctx.lineWidth = 6;
                ctx.stroke();
            } else if (this.buffs.titanSize > 0) {
                // 巨像結束後 3 秒：只剩體型，無敵已消失（虛線提示）
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 12, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 140, 40, 0.45)';
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 8]);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            if (this.buffs.mirror > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 9, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(100, 220, 255, 0.9)';
                ctx.lineWidth = 4;
                ctx.stroke();
            }
            if (this.buffs.aura > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 7, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(120, 255, 120, 0.85)';
                ctx.lineWidth = 3;
                ctx.setLineDash([5, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            if (this.buffs.poison > 0) {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius + 6, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(180, 80, 220, 0.9)';
                ctx.lineWidth = 3;
                ctx.stroke();
            }
            ctx.restore();
            // 中毒標記
            if (this.buffs.poison > 0) {
                ctx.save();
                ctx.font = '16px serif';
                ctx.textAlign = 'center';
                ctx.fillText('☠️', this.x, this.y - this.radius - 26);
                ctx.restore();
            }
        }

        // 玩家色外環（同種陀螺也能分辨 P1 / P2）
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = this.playerColor;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
        
        // 玩家標記 + 陀螺名
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px Microsoft JhengHei';
        ctx.textAlign = 'center';
        ctx.fillText(`P${this.playerId} ${this.typeName}`, this.x, this.y - this.radius - 12);
    }

    // ===== 金屬外環（不旋轉）：每種專屬外框＋金屬漸層＋高光弧 =====
    drawBeyRim() {
        const r = this.radius;
        ctx.save();
        // 底盤暗影
        ctx.beginPath();
        ctx.arc(this.x, this.y, r + 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();
        if (this.shape === 'spike') {
            // 烈焰：12 齒鋸齒外框
            const teeth = 12;
            ctx.beginPath();
            for (let i = 0; i <= teeth * 2; i++) {
                const a = (i / (teeth * 2)) * Math.PI * 2;
                const rr = (i % 2 === 0) ? r : r * 0.86;
                const px = this.x + Math.cos(a) * rr, py = this.y + Math.sin(a) * rr;
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            const g = ctx.createLinearGradient(this.x - r, this.y - r, this.x + r, this.y + r);
            g.addColorStop(0, '#ffe2b0');
            g.addColorStop(0.35, this.color);
            g.addColorStop(0.7, this.darkenColor(this.color, 70));
            g.addColorStop(1, '#5a1204');
            ctx.fillStyle = g;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = 'rgba(255,220,160,0.9)';
            ctx.stroke();
        } else if (this.shape === 'shield') {
            // 磐石：厚雙環＋鉚釘
            ctx.beginPath();
            ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
            const g = ctx.createLinearGradient(this.x - r, this.y - r, this.x + r, this.y + r);
            g.addColorStop(0, '#d8ffe4');
            g.addColorStop(0.3, this.color);
            g.addColorStop(0.75, this.darkenColor(this.color, 70));
            g.addColorStop(1, '#062e1a');
            ctx.fillStyle = g;
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(220,255,230,0.9)';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(this.x, this.y, r * 0.82, 0, Math.PI * 2);
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(0,0,0,0.4)';
            ctx.stroke();
            // 外環鉚釘（固定不轉，質感用）
            for (let k = 0; k < 8; k++) {
                const a = (k / 8) * Math.PI * 2 + 0.39;
                const px = this.x + Math.cos(a) * (r * 0.91), py = this.y + Math.sin(a) * (r * 0.91);
                ctx.beginPath();
                ctx.arc(px, py, Math.max(2.5, r * 0.07), 0, Math.PI * 2);
                ctx.fillStyle = '#e8edf2';
                ctx.fill();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = 'rgba(30,40,50,0.8)';
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(px - 1, py - 1.5, Math.max(1, r * 0.025), 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255,255,255,0.9)';
                ctx.fill();
            }
        } else {
            // 旋風：流線三葉外框＋刻度
            ctx.beginPath();
            ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
            const g = ctx.createLinearGradient(this.x - r, this.y - r, this.x + r, this.y + r);
            g.addColorStop(0, '#efe4ff');
            g.addColorStop(0.35, this.color);
            g.addColorStop(0.72, this.darkenColor(this.color, 70));
            g.addColorStop(1, '#1c0b45');
            ctx.fillStyle = g;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = 'rgba(240,220,255,0.9)';
            ctx.stroke();
            // 外圈刻度
            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,0.35)';
            ctx.lineWidth = 2;
            for (let k = 0; k < 24; k++) {
                const a = (k / 24) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(this.x + Math.cos(a) * r * 0.94, this.y + Math.sin(a) * r * 0.94);
                ctx.lineTo(this.x + Math.cos(a) * r * 0.99, this.y + Math.sin(a) * r * 0.99);
                ctx.stroke();
            }
            ctx.restore();
        }
        // 左上金屬高光弧（固定光源）
        ctx.beginPath();
        ctx.arc(this.x, this.y, r * 0.96, Math.PI * 1.05, Math.PI * 1.55);
        ctx.lineWidth = Math.max(2, r * 0.09);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
        // shadowBlur 只作用於本體，避免污染後續
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.restore();
    }

    // ===== 旋轉核心：PNG 貼圖優先，缺圖 fallback 程序刻紋（跟著 rotation 轉） =====
    drawBeyCore() {
        const r = this.radius;
        const inner = r * 0.84;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        if (typeof beyTextureReady === 'function' && beyTextureReady(this.typeId)) {
            const tex = BEY_TEXTURES[this.typeId].img;
            ctx.save();
            ctx.beginPath();
            ctx.arc(0, 0, inner, 0, Math.PI * 2);
            ctx.clip();
            try {
                ctx.drawImage(tex, -inner, -inner, inner * 2, inner * 2);
            } catch (e) { this.drawProceduralCore(inner); }
            // 旋轉動態高光掃（跟著轉才有速度感）
            const sweep = ctx.createLinearGradient(-inner, -inner, inner, inner);
            sweep.addColorStop(0, 'rgba(255,255,255,0.0)');
            sweep.addColorStop(0.5, 'rgba(255,255,255,0.22)');
            sweep.addColorStop(1, 'rgba(255,255,255,0.0)');
            ctx.fillStyle = sweep;
            ctx.fillRect(-inner, -inner, inner * 2, inner * 2);
            ctx.restore();
            // 貼圖壓邊：內圈描邊讓貼圖與金屬環接合
            ctx.beginPath();
            ctx.arc(0, 0, inner, 0, Math.PI * 2);
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.stroke();
        } else {
            this.drawProceduralCore(inner);
        }
        ctx.restore();
    }

    // fallback 程序刻紋（無圖時）：比舊版更細的三種紋路＋放射漸層
    drawProceduralCore(inner) {
        const r = this.radius;
        const g = ctx.createRadialGradient(-inner * 0.25, -inner * 0.25, 0, 0, 0, inner);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, this.color);
        g.addColorStop(1, this.darkenColor(this.color, 60));
        ctx.beginPath();
        ctx.arc(0, 0, inner, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        if (this.shape === 'spike') {
            for (let i = 0; i < 4; i++) {
                ctx.save();
                ctx.rotate((Math.PI * 2 / 4) * i);
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(inner * 0.92, -inner * 0.24);
                ctx.lineTo(inner * 0.92, inner * 0.24);
                ctx.closePath();
                ctx.fillStyle = this.darkenColor(this.color, 25);
                ctx.fill();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = 'rgba(255,240,210,0.8)';
                ctx.stroke();
                ctx.restore();
            }
            ctx.beginPath();
            ctx.arc(0, 0, inner * 0.55, 0, Math.PI * 2);
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(255,230,170,0.7)';
            ctx.stroke();
        } else if (this.shape === 'shield') {
            for (let i = 0; i < 6; i++) {
                ctx.save();
                ctx.rotate((Math.PI * 2 / 6) * i);
                ctx.beginPath();
                ctx.arc(inner * 0.48, 0, inner * 0.3, 0, Math.PI * 2);
                ctx.fillStyle = this.darkenColor(this.color, 20);
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = 'rgba(230,255,240,0.85)';
                ctx.stroke();
                ctx.restore();
            }
        } else {
            for (let i = 0; i < 3; i++) {
                ctx.save();
                ctx.rotate((Math.PI * 2 / 3) * i);
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, inner * 0.78, -0.32, 0.32);
                ctx.closePath();
                ctx.fillStyle = this.darkenColor(this.color, 22);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, inner * 0.5, -0.26, 0.26);
                ctx.closePath();
                ctx.fillStyle = 'rgba(255,255,255,0.5)';
                ctx.fill();
                ctx.restore();
            }
        }
    }

    // ===== 固定高光＋金屬軸心（不旋轉，最上層） =====
    drawBeyGloss() {
        const r = this.radius;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        // 斜向玻璃反光
        ctx.save();
        ctx.rotate(-0.5);
        const gloss = ctx.createLinearGradient(0, -r, 0, r * 0.2);
        gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
        gloss.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gloss;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.42, r * 0.62, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // 金屬軸心
        const hub = Math.max(9, r * 0.3);
        ctx.beginPath();
        ctx.arc(0, 0, hub, 0, Math.PI * 2);
        ctx.fillStyle = '#2b2f38';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.stroke();
        const hubIn = ctx.createRadialGradient(-2, -3, 1, 0, 0, hub * 0.8);
        hubIn.addColorStop(0, '#ffffff');
        hubIn.addColorStop(0.45, '#c9ced8');
        hubIn.addColorStop(1, '#6b7280');
        ctx.beginPath();
        ctx.arc(0, 0, hub * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = hubIn;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, hub * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.stroke();
        // 軸心高光點
        ctx.beginPath();
        ctx.arc(-hub * 0.18, -hub * 0.28, hub * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fill();
        ctx.restore();
    }
    
    // 顏色加深工具
    darkenColor(color, amount) {
        const hex = color.replace('#', '');
        const r = Math.max(0, parseInt(hex.substr(0, 2), 16) - amount);
        const g = Math.max(0, parseInt(hex.substr(2, 2), 16) - amount);
        const b = Math.max(0, parseInt(hex.substr(4, 2), 16) - amount);
        return `rgb(${r},${g},${b})`;
    }
}

// ==================== 粒子系統（火花＋火線＋閃光＋衝擊環） ====================
let particles = [];
let impactRings = []; // 撞擊衝擊環：{ x, y, r, maxR, life, maxLife, color }
let screenShake = { t: 0, mag: 0 };

function capParticles() {
    if (particles.length > 600) particles.splice(0, particles.length - 600);
    if (impactRings.length > 12) impactRings.splice(0, impactRings.length - 12);
}

function createParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;
        particles.push({
            kind: 'dot',
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: Math.random() * 4 + 2,
            color: color,
            life: 1,
            decay: Math.random() * 0.03 + 0.02
        });
    }
    capParticles();
}

// 高速火星：短命、高速、拖尾火線用
function createSparks(x, y, color, count, speedBase) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (speedBase || 8) + Math.random() * 7;
        particles.push({
            kind: 'spark',
            x: x + (Math.random() - 0.5) * 6,
            y: y + (Math.random() - 0.5) * 6,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: Math.random() * 2.2 + 1.4,
            streak: 2.6 + Math.random() * 2.2,
            color: color,
            life: 1,
            decay: Math.random() * 0.05 + 0.045
        });
    }
    capParticles();
}

// 命中閃光：一幀大半徑白閃，快速擴散消失
function createFlash(x, y, radius, color) {
    particles.push({
        kind: 'flash',
        x: x, y: y,
        vx: 0, vy: 0,
        radius: radius,
        grow: radius * 0.55,
        color: color || '#fff6d8',
        life: 1,
        decay: 0.16
    });
    capParticles();
}

function addScreenShake(impact) {
    const mag = Math.min(7, 2 + impact * 0.45);
    screenShake.mag = mag;
    screenShake.t = Math.min(8, 4 + Math.floor(impact * 0.3));
}

// 標準撞擊 burst：火星＋火線＋衝擊環＋命中閃光＋小震屏
function createCollisionBurst(midX, midY, impact, b1, b2) {
    const power = Math.max(1, Math.min(14, impact));
    const nBase = Math.floor(power * (0.7 + Math.random() * 0.8));
    createParticles(midX, midY, '#ffcc00', nBase);
    createParticles(midX, midY, b1.color, Math.floor(nBase / 2) + Math.floor(Math.random() * 4));
    createParticles(midX, midY, b2.color, Math.floor(nBase / 2) + Math.floor(Math.random() * 4));
    // 白黃高速火星＋雙方顏色火線
    createSparks(midX, midY, '#fff3c0', Math.floor(power * 0.9) + 3, 9);
    createSparks(midX, midY, '#ffdd55', Math.floor(power * 0.7) + 2, 7);
    createSparks(midX, midY, b1.color, 4, 6);
    createSparks(midX, midY, b2.color, 4, 6);
    // 衝擊環＋命中閃光
    impactRings.push({
        x: midX, y: midY, r: 6,
        maxR: 26 + power * 7,
        life: 1, decay: 0.08,
        color: '#ffd977'
    });
    createFlash(midX, midY, 10 + power * 2.2, 'rgba(255,246,216,0.95)');
    addScreenShake(power);
    capParticles();
}

function updateParticles(dt) {
    particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'flash') {
            p.radius += (p.grow || 8) * dt;
        } else {
            p.vx *= 0.95;
            p.vy *= 0.95;
        }
        p.life -= p.decay * dt;
    });
    particles = particles.filter(p => p.life > 0);
    impactRings.forEach(s => {
        const step = (s.maxR - s.r) * 0.22 + 2;
        s.r += step * dt;
        s.life -= s.decay * dt;
    });
    impactRings = impactRings.filter(s => s.life > 0 && s.r < s.maxR + 20);
    if (screenShake.t > 0) screenShake.t -= dt;
}

function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    particles.forEach(p => {
        const a = Math.max(0, Math.min(1, p.life));
        if (p.kind === 'spark') {
            // 火線：依速度拉長的亮線＋頭部亮點
            const tx = p.x - p.vx * (p.streak || 2.5) * 0.16;
            const ty = p.y - p.vy * (p.streak || 2.5) * 0.16;
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = a;
            ctx.lineWidth = Math.max(1, p.radius * 0.9 * a + 0.6);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.6, p.radius * a), 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
        } else if (p.kind === 'flash') {
            ctx.globalAlpha = a * 0.9;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * 0.55, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.fill();
        } else {
            ctx.globalAlpha = a;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.5, p.radius * p.life), 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
            // 亮心
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.4, p.radius * p.life * 0.45), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.fill();
        }
    });
    ctx.globalAlpha = 1;
    // 衝擊環：雙圈擴散
    impactRings.forEach(s => {
        const a = Math.max(0, Math.min(1, s.life));
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 4 * a + 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 0.65, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2 * a + 0.5;
        ctx.stroke();
    });
    ctx.restore();
    ctx.globalAlpha = 1;
}

// ==================== 飄字系統（技能施放提示） ====================
let floatTexts = [];

function addFloatText(x, y, text, color) {
    floatTexts.push({ x: x, y: y, text: text, color: color || '#ffcc00', life: 70 });
    if (floatTexts.length > 12) floatTexts.shift();
}

function updateFloatTexts(dt) {
    floatTexts.forEach(t => {
        t.y -= 0.5 * dt;
        t.life -= dt;
    });
    floatTexts = floatTexts.filter(t => t.life > 0);
}

function drawFloatTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px Microsoft JhengHei';
    floatTexts.forEach(t => {
        ctx.globalAlpha = Math.max(0, Math.min(1, t.life / 30));
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, t.y);
    });
    ctx.restore();
    ctx.globalAlpha = 1;
}

// ==================== 碰撞偵測 ====================
function checkCollision(b1, b2) {
    if (!b1.active || !b2.active) return false;
    if (!b1.launched || !b2.launched) return false;
    if (b1.collisionCooldown > 0 || b2.collisionCooldown > 0) return false;
    
    const dx = b2.x - b1.x;
    const dy = b2.y - b1.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const minDistance = b1.radius + b2.radius;
    
    if (distance < minDistance) {
        // 計算碰撞法線
        const nx = dx / distance;
        const ny = dy / distance;
        
        // 分離陀螺
        const overlap = minDistance - distance;
        b1.x -= nx * overlap * 0.5;
        b1.y -= ny * overlap * 0.5;
        b2.x += nx * overlap * 0.5;
        b2.y += ny * overlap * 0.5;
        
        // 計算相對速度
        const dvx = b1.vx - b2.vx;
        const dvy = b1.vy - b2.vy;
        const dvn = dvx * nx + dvy * ny;
        
        // 只有正在靠近時才處理碰撞
        if (dvn > 0) {
            // --- 判定攻擊方（速度快者為主動攻擊）---
            const s1 = Math.sqrt(b1.vx * b1.vx + b1.vy * b1.vy);
            const s2 = Math.sqrt(b2.vx * b2.vx + b2.vy * b2.vy);
            const speedDiff = s1 - s2;
            // 速度差越大，攻擊方優勢越大；差太小視為互撞
            const attacker = Math.abs(speedDiff) < 1.5 ? null : (speedDiff > 0 ? b1 : b2);
            const defender = attacker === b1 ? b2 : (attacker === b2 ? b1 : null);
            const impact = Math.abs(dvn);
            // --- 隨機彈性：每次碰撞彈性都不同 ---
            const restitution = 0.7 + Math.random() * 0.35;
            const impulse = dvn * restitution;
            
            b1.vx -= impulse * nx;
            b1.vy -= impulse * ny;
            b2.vx += impulse * nx;
            b2.vy += impulse * ny;

            // --- 主動攻擊加成：被攻擊方承受更強後推力（依陀螺特性修正）---
            if (defender) {
                const advantage = Math.min(2.0, 1 + Math.abs(speedDiff) * 0.12);
                const dirSign = defender === b2 ? 1 : -1;
                const knockMult = (1 - defender.stats.knockbackResist) * attacker.stats.attackMult;
                const extraPush = impact * 0.55 * advantage * knockMult * (0.8 + Math.random() * 0.5);
                defender.vx += nx * extraPush * dirSign;
                defender.vy += ny * extraPush * dirSign;
                // 攻擊方小幅後座，保持衝勢
                attacker.vx -= nx * impact * 0.12 * dirSign;
                attacker.vy -= ny * impact * 0.12 * dirSign;
            }
            
            // --- 碰撞後隨機偏轉：避免每次都走同路線 ---
            const jitterAngle = (Math.random() - 0.5) * 0.5;
            const cosJ = Math.cos(jitterAngle), sinJ = Math.sin(jitterAngle);
            [[b1], [b2]].forEach(([b]) => {
                const vx = b.vx, vy = b.vy;
                b.vx = vx * cosJ - vy * sinJ;
                b.vy = vx * sinJ + vy * cosJ;
                // 隨機小幅速度加減
                const randKick = 0.85 + Math.random() * 0.4;
                b.vx *= randKick;
                b.vy *= randKick;
            });

            // 根據碰撞強度損失旋轉值（攻擊方損耗小、被攻擊方損耗大 + 隨機浮動，再乘陀螺攻防）
            // 技能修正：攻擊方衝刺/點燃增傷、被攻擊方壁壘減傷、疾影免傷、反甲反射
            const randSpin = 0.8 + Math.random() * 0.6;
            if (defender) {
                const defInv = (typeof defender.isInvulnerable === 'function') && defender.isInvulnerable();
                const atkInv = (typeof attacker.isInvulnerable === 'function') && attacker.isInvulnerable();
                if (!defInv) {
                    defender.spin -= impact * (0.6 + Math.random() * 0.3) * randSpin * attacker.stats.attackMult * defender.stats.defenseMult;
                }
                if (!atkInv) {
                    attacker.spin -= impact * (0.22 + Math.random() * 0.15) * randSpin * attacker.stats.defenseMult;
                }
                // 無敵中不疊混亂
                if (!defInv) {
                    // 被攻擊方操控不穩定，混亂時間與衝擊成正比（防禦型減免）
                    defender.wobble = (35 + impact * 5 + Math.random() * 20) * (1 - defender.stats.wobbleResist);
                }
                if (!atkInv) {
                    attacker.wobble = Math.max(attacker.wobble, 8 * (1 - attacker.stats.wobbleResist * 0.5));
                }
            } else {
                const spinLoss = impact * 0.5 * randSpin;
                const b1Inv = (typeof b1.isInvulnerable === 'function') && b1.isInvulnerable();
                const b2Inv = (typeof b2.isInvulnerable === 'function') && b2.isInvulnerable();
                if (!b1Inv) b1.spin -= spinLoss * b2.stats.attackMult * b1.stats.defenseMult;
                if (!b2Inv) b2.spin -= spinLoss * b1.stats.attackMult * b2.stats.defenseMult;
                if (!b1Inv) b1.wobble = Math.max(b1.wobble, (12 + Math.random() * 10) * (1 - b1.stats.wobbleResist));
                if (!b2Inv) b2.wobble = Math.max(b2.wobble, (12 + Math.random() * 10) * (1 - b2.stats.wobbleResist));
            }
            
            // 設定碰撞冷卻（帶隨機，避免固定節奏連撞）
            b1.collisionCooldown = 8 + Math.random() * 6;
            b2.collisionCooldown = 8 + Math.random() * 6;
            
            // 撞擊火花 burst：火星＋火線＋衝擊環＋命中閃光＋小震屏
            const midX = (b1.x + b2.x) / 2;
            const midY = (b1.y + b2.y) / 2;
            if (typeof createCollisionBurst === 'function') {
                try { createCollisionBurst(midX, midY, impact, b1, b2); } catch (e) {
                    createParticles(midX, midY, '#ffcc00', 8);
                }
            } else {
                const sparkBase = Math.floor(impact * (0.7 + Math.random() * 0.8));
                createParticles(midX, midY, '#ffcc00', sparkBase);
                createParticles(midX, midY, b1.color, Math.floor(sparkBase / 2) + Math.floor(Math.random() * 4));
                createParticles(midX, midY, b2.color, Math.floor(sparkBase / 2) + Math.floor(Math.random() * 4));
            }
            
            return true;
        }
    }
    return false;
}

// ==================== AI 系統 ====================
// 公平版：AI 跟人類用同一套物理（applyControl + limitSpeed），只輸出虛擬按鍵
// 5 種隨機攻擊策略：rush / intercept / flank / ambush / harass，每 4-8 秒切換
// 無直接改速度、無衝刺瞬移、無 1.2 倍極速，強度只來自走位策略
class AIController {
    constructor(beyblade, target) {
        this.beyblade = beyblade;
        this.target = target;
        this.strategy = 'rush';
        this.strategyTimer = 0;
        this.orbitDir = Math.random() < 0.5 ? -1 : 1;
        this.jitterX = 0;
        this.jitterY = 0;
        this.jitterTimer = 0;
        // 模擬人類反應：方向決策每幾幀才更新一次，幀之間維持按鍵不變
        this.decisionTimer = 0;
        this.heldKeys = { up: false, down: false, left: false, right: false };
        this.skillTimer = 120; // 技能評估計時（避免開場秒放）
        this.autoSkill = true; // 人類託管時設為 false：只自動走位、不自動放招
        this.pickStrategy(true);
    }

    pickStrategy(initial = false) {
        const typeId = this.beyblade.typeId;
        let pool;
        if (typeId === 'attack') {
            pool = ['rush', 'rush', 'intercept', 'flank', 'harass'];
        } else if (typeId === 'defense') {
            pool = ['ambush', 'intercept', 'rush', 'flank', 'harass'];
        } else {
            // 持久型：靠走位磨血
            pool = ['harass', 'flank', 'intercept', 'rush', 'ambush'];
        }
        let next = this.strategy;
        if (pool.length > 1) {
            do {
                next = pool[Math.floor(Math.random() * pool.length)];
            } while (!initial && next === this.strategy);
        } else {
            next = pool[0];
        }
        this.strategy = next;
        this.strategyTimer = 240 + Math.random() * 240; // 4-8 秒切換
        this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    }

    // 依策略算出「想去的方向」（單位向量），不直接改速度
    desiredDirection() {
        const b = this.beyblade;
        const t = this.target;
        const dx = t.x - b.x;
        const dy = t.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;

        let dxn = nx, dyn = ny;

        switch (this.strategy) {
            case 'rush': {
                // 正面猛衝：預判一點點
                const px = t.x + t.vx * 12 - b.x;
                const py = t.y + t.vy * 12 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                dxn = px / d; dyn = py / d;
                break;
            }
            case 'intercept': {
                // 預判攔截：去相遇點等你
                const closing = dist / (b.stats.maxSpeed || 8);
                const px = t.x + t.vx * closing * 0.7 - b.x;
                const py = t.y + t.vy * closing * 0.7 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                dxn = px / d; dyn = py / d;
                break;
            }
            case 'flank': {
                // 繞側包抄：遠時繞側，近了才切入
                if (dist < 150) {
                    dxn = nx; dyn = ny;
                } else {
                    const ang = Math.atan2(dy, dx);
                    const flankAng = ang + (Math.PI / 2) * this.orbitDir;
                    const ox = t.x + Math.cos(flankAng) * 170 - b.x;
                    const oy = t.y + Math.sin(flankAng) * 170 - b.y;
                    const od = Math.sqrt(ox * ox + oy * oy) || 1;
                    dxn = ox / od; dyn = oy / od;
                }
                break;
            }
            case 'ambush': {
                // 中心埋伏：遠時回中心，近了才打
                if (dist < 320) {
                    dxn = nx; dyn = ny;
                } else {
                    const cx = canvas.width / 2 - b.x;
                    const cy = canvas.height / 2 - b.y;
                    const cd = Math.sqrt(cx * cx + cy * cy) || 1;
                    if (cd < 60) {
                        dxn = -ny * this.orbitDir;
                        dyn = nx * this.orbitDir;
                    } else {
                        dxn = cx / cd; dyn = cy / cd;
                    }
                }
                break;
            }
            case 'harass':
            default: {
                // 遊走突襲：遠追、近拉開、中距離繞圈
                if (dist > 300) {
                    dxn = nx; dyn = ny;
                } else if (dist < 190) {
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
                break;
            }
        }

        // 牆壁閃避：併入方向（人類也要手動閃，AI 只給提示級修正）
        const margin = 90;
        let rx = 0, ry = 0;
        if (b.x < margin) rx += (margin - b.x) / margin;
        if (b.x > canvas.width - margin) rx -= (b.x - (canvas.width - margin)) / margin;
        if (b.y < margin) ry += (margin - b.y) / margin;
        if (b.y > canvas.height - margin) ry -= (b.y - (canvas.height - margin)) / margin;
        dxn += rx * 0.9 + this.jitterX * 0.25;
        dyn += ry * 0.9 + this.jitterY * 0.25;

        const d = Math.sqrt(dxn * dxn + dyn * dyn) || 1;
        return { x: dxn / d, y: dyn / d };
    }

    update(dt) {
        const b = this.beyblade;
        const t = this.target;
        if (!b.active || !b.launched) return;
        if (!t.active) return;

        this.strategyTimer -= dt;
        if (this.strategyTimer <= 0) this.pickStrategy();

        // 小幅隨機抖動，避免走直線
        this.jitterTimer -= dt;
        if (this.jitterTimer <= 0) {
            this.jitterX = (Math.random() - 0.5) * 2;
            this.jitterY = (Math.random() - 0.5) * 2;
            this.jitterTimer = 20 + Math.random() * 30;
        }

        // 模擬人類反應速度：每 ~5-8 幀才重新決定一次按鍵
        this.decisionTimer -= dt;
        if (this.decisionTimer <= 0) {
            const dir = this.desiredDirection();
            // 死區：小幅偏差不換鍵，避免抖動（跟人類手指一樣）
            const dead = 0.3;
            this.heldKeys = {
                up: dir.y < -dead,
                down: dir.y > dead,
                left: dir.x < -dead,
                right: dir.x > dead
            };
            this.decisionTimer = 4 + Math.random() * 4;
        }

        // 跟人類完全一樣的加速 + 限速（公平關鍵：無直接改 vx/vy、無爆發、無超速）
        // 例外：烈焰衝刺是正式技能（有 CD 與增傷窗口），與作弊的瞬移不同
        const k = this.heldKeys;
        applyControl(b, k.up, k.down, k.left, k.right, dt, b.stats.accel);
        limitSpeed(b);
        if (this.autoSkill) this.useSkills(dt);
    }

    // 依情境施放特殊技能（只放 CD 就緒的招，並帶隨機評估間隔避免完美連放）
    useSkills(dt) {
        const b = this.beyblade;
        const t = this.target;
        if (!b.active || !b.launched || b.spin <= 0) return;
        if (!t.active) return;
        if (typeof b.skillReady !== 'function') return;
        this.skillTimer -= dt;
        if (this.skillTimer > 0) return;
        this.skillTimer = 30 + Math.random() * 30; // 每約 0.5–1 秒評估一次
        const dx = t.x - b.x, dy = t.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const spinFrac = b.maxSpin ? b.spin / b.maxSpin : 1;
        const id = b.typeId;
        // 各自大招優先（每種三招：slot 1＋slot 2）
        if (id === 'attack') {
            if (dist < 380 && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
            if (dist < 450 && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
        } else if (id === 'defense') {
            if ((dist < 550 || spinFrac < 0.6) && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
            if ((dist > 150 || spinFrac < 0.7) && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
        } else {
            if ((spinFrac < 0.9 || dist < 650) && b.skillIds.length > 2 && b.skillReady(2)) { b.tryCastSkill(2, t); return; }
            if (dist < 800 && b.skillReady(1)) { b.tryCastSkill(1, t); return; }
        }
        // 共通衝撞（slot 0，CD 短）：中距離就用
        if (dist > 120 && dist < 450 && b.skillReady(0)) { b.tryCastSkill(0, t); return; }
    }
}

// ==================== 遊戲物件 ====================
let player1 = null;
let player2 = null;
let aiController = null;
// 人類託管自動追擊：走位交給 AI，玩家只按技能鍵
let autoPilot1 = null;
let autoPilot2 = null;

// 發射系統（來回跑動的計量表：時機決定力道，力道決定初速+旋轉值）
let launchPower = 0;
let launchAngle = 0;
let isCharging = false;
let chargeDir = 1; // 1 往上、-1 往下，製造時機壓力
let currentLauncher = 1; // 1 或 2

// 按鍵狀態
const keys = {};

// ==================== DOM 元素 ====================
const menuScreen = document.getElementById('menu-screen');
const helpScreen = document.getElementById('help-screen');
const selectScreen = document.getElementById('select-screen');
const launchScreen = document.getElementById('launch-screen');
const roundEndScreen = document.getElementById('round-end-screen');
const gameEndScreen = document.getElementById('game-end-screen');
const hud = document.getElementById('hud');

const launchTitle = document.getElementById('launch-title');
const launchInstruction = document.getElementById('launch-instruction');
const powerBar = document.getElementById('power-bar');

const p1Spin = document.getElementById('p1-spin');
const p2Spin = document.getElementById('p2-spin');
const p1Score = document.getElementById('p1-score');
const p2Score = document.getElementById('p2-score');
const p2Name = document.getElementById('p2-name');
const p1Bey = document.getElementById('p1-bey');
const p2Bey = document.getElementById('p2-bey');
const roundNumberDisplay = document.getElementById('round-number');

const selectTitle = document.getElementById('select-title');
const selectHint = document.getElementById('select-hint');
const beyCards = document.getElementById('bey-cards');
const btnSelectConfirm = document.getElementById('btn-select-confirm');

// ==================== 遊戲流程控制 ====================
function showScreen(screen) {
    [menuScreen, helpScreen, selectScreen, launchScreen, roundEndScreen, gameEndScreen].forEach(s => {
        if (s) s.classList.add('hidden');
    });
    if (screen) screen.classList.remove('hidden');
}

function beyName(id) {
    return (BEYBLADE_TYPES[id] || BEYBLADE_TYPES.attack).name;
}

function updateBeyLabels() {
    if (p1Bey) p1Bey.textContent = selectedP1 ? `🌀 ${beyName(selectedP1)}` : '';
    if (p2Bey) p2Bey.textContent = selectedP2 ? `🌀 ${beyName(selectedP2)}` : '';
}

// ==================== 陀螺選擇 ====================
const STAT_LABELS = { speed: '速度', stamina: '持久', attack: '攻擊', defense: '防禦', control: '操控' };

function openSelect() {
    currentState = GameState.SELECT;
    selectedP1 = null;
    selectedP2 = null;
    currentPicker = 1;
    pendingSelection = null;
    renderSelectCards();
    updateSelectScreen();
    showScreen(selectScreen);
    hud.classList.add('hidden');
    updateBeyLabels();
}

function renderSelectCards() {
    if (!beyCards) return;
    beyCards.innerHTML = '';
    BEYBLADE_ORDER.forEach(id => {
        const t = BEYBLADE_TYPES[id];
        const card = document.createElement('div');
        card.className = 'bey-card';
        card.dataset.beyId = id;
        const texFile = (typeof BEY_TEXTURE_FILES !== 'undefined' && BEY_TEXTURE_FILES[id]) ? BEY_TEXTURE_FILES[id] : ('assets/bey-' + id + '.png');
        card.innerHTML = `
            <div class="bey-preview bey-preview-${id}" style="box-shadow:0 0 18px ${t.glowColor}, 0 0 34px ${t.glowColor}55"><img src="${texFile}" alt="${t.name}" draggable="false" onerror="this.style.display='none'"></div>
            <div class="bey-name">${t.name}</div>
            <div class="bey-desc">${t.desc}</div>
            <div class="bey-skills">
                ${(t.skills || []).map((sid, i) => {
                    const sd = SKILL_DEFS[sid];
                    if (!sd) return '';
                    const keyHint = ((typeof currentPicker !== 'undefined' && currentPicker === 2 && gameMode === 'pvp') ? ['，', '．', '／'] : ['F', 'G', 'H'])[i] || '';
                    return `<div class="bey-skill ${sd.kind === 'ult' ? 'ult' : ''}"><span>${sd.icon} ${sd.name}</span><span class="skill-key-hint">${keyHint}</span><span class="bey-skill-cd">CD${sd.cooldown}s</span><div class="bey-skill-desc">${sd.desc}</div></div>`;
                }).join('')}
            </div>
            <div class="bey-stats">
                ${Object.keys(STAT_LABELS).map(k => `
                    <div class="stat-row">
                        <span class="stat-label">${STAT_LABELS[k]}</span>
                        <div class="stat-track"><div class="stat-fill stat-${id}" style="width:${t.display[k] * 20}%"></div></div>
                    </div>`).join('')}
            </div>`;
        card.addEventListener('click', () => {
            pendingSelection = id;
            beyCards.querySelectorAll('.bey-card').forEach(c => {
                c.classList.toggle('selected', c.dataset.beyId === id);
            });
            updateSelectScreen();
        });
        beyCards.appendChild(card);
    });
}

function updateSelectScreen() {
    if (!selectTitle || !btnSelectConfirm) return;
    const who = currentPicker === 1 ? '🔵 玩家 1' : (gameMode === 'pve' ? '🔵 玩家' : '🔴 玩家 2');
    selectTitle.textContent = `${who} 選擇陀螺`;
    if (selectHint) {
        if (gameMode === 'pvp' && currentPicker === 2 && selectedP1) {
            selectHint.textContent = `玩家 1 已選：${beyName(selectedP1)}（可與對手相同）`;
        } else if (gameMode === 'pve') {
            selectHint.textContent = 'AI 將在你確認後隨機選擇';
        } else {
            selectHint.textContent = '兩人可選相同陀螺，下一回合沿用';
        }
    }
    btnSelectConfirm.disabled = !pendingSelection;
    btnSelectConfirm.textContent = (gameMode === 'pvp' && currentPicker === 1) ? '確認，換玩家 2 選' : '確認出戰！';
}

function confirmSelection() {
    if (!pendingSelection) return;
    if (currentPicker === 1) {
        selectedP1 = pendingSelection;
        pendingSelection = null;
        if (gameMode === 'pvp') {
            currentPicker = 2;
            renderSelectCards();
            updateSelectScreen();
            return;
        }
        // PVE：AI 隨機
        selectedP2 = BEYBLADE_ORDER[Math.floor(Math.random() * BEYBLADE_ORDER.length)];
        updateBeyLabels();
        if (selectTitle) selectTitle.textContent = `🤖 AI 選擇了：${beyName(selectedP2)}！`;
        if (selectHint) selectHint.textContent = '即將進入戰鬥…';
        btnSelectConfirm.disabled = true;
        setTimeout(startRound, 800);
    } else {
        selectedP2 = pendingSelection;
        pendingSelection = null;
        updateBeyLabels();
        startRound();
    }
}

function startGame(mode) {
    gameMode = mode;
    scores = { p1: 0, p2: 0 };
    roundNumber = 1;
    
    if (mode === 'pve') {
        p2Name.textContent = '🤖 AI';
    } else {
        p2Name.textContent = '🔴 玩家 2';
    }
    
    updateScoreDisplay();
    openSelect();
}

function startRound() {
    // 創建陀螺（使用選擇畫面的結果；沿用整場，不重選）
    const t1 = selectedP1 || 'attack';
    const t2 = selectedP2 || 'attack';
    player1 = new Beyblade(150, canvas.height / 2, t1, 1);
    player2 = new Beyblade(canvas.width - 150, canvas.height / 2, t2, 2);
    
    // 設定發射位置和角度
    player1.launchX = 150;
    player1.launchY = canvas.height / 2;
    player2.launchX = canvas.width - 150;
    player2.launchY = canvas.height / 2;
    
    // 創建 AI（人類陀螺自動追擊走位、只留技能給玩家；pvp 時清除舊 AI，避免 pve 切換後仍控制 p2）
    if (gameMode === 'pve') {
        // P1 是人類：走位託管、技能手動；P2 是 AI：走位+技能全自動
        autoPilot1 = new AIController(player1, player2);
        autoPilot1.autoSkill = false;
        autoPilot2 = null;
        aiController = new AIController(player2, player1);
    } else {
        // 雙人：雙方走位都託管，技能各自手動
        autoPilot1 = new AIController(player1, player2);
        autoPilot1.autoSkill = false;
        autoPilot2 = new AIController(player2, player1);
        autoPilot2.autoSkill = false;
        aiController = null;
    }
    
    // 重置粒子與飄字
    particles = [];
    impactRings = [];
    screenShake.t = 0; screenShake.mag = 0;
    floatTexts = [];
    
    // 開始發射階段
    currentState = GameState.LAUNCH;
    currentLauncher = 1;
    launchPower = 0;
    chargeDir = 1;
    isCharging = false;
    
    showScreen(launchScreen);
    hud.classList.remove('hidden');
    updateScoreDisplay();
    updateBeyLabels();
    updateSpinBars();
    updateSkillHUD();
    updateLaunchScreen();
}

function updateLaunchScreen() {
    if (currentLauncher === 1) {
        launchTitle.textContent = `🔵 玩家 1「${beyName(selectedP1)}」準備發射！`;
        launchInstruction.textContent = '按住 空白鍵 蓄力，在高能量區放開！能量越高越快越持久';
    } else {
        if (gameMode === 'pve') {
            launchTitle.textContent = `🤖 AI「${beyName(selectedP2)}」準備發射！`;
            launchInstruction.textContent = 'AI 即將發射...';
        } else {
            launchTitle.textContent = `🔴 玩家 2「${beyName(selectedP2)}」準備發射！`;
            launchInstruction.textContent = '按住 Enter 蓄力，在高能量區放開！能量越高越快越持久';
        }
    }
    powerBar.style.width = '0%';
}

function startPlaying() {
    currentState = GameState.PLAYING;
    showScreen(null);
}

function endRound(winner) {
    currentState = GameState.ROUND_END;
    
    if (winner === 1) {
        scores.p1++;
        document.getElementById('round-result').textContent = '🔵 玩家 1 獲勝！';
    } else if (winner === 2) {
        scores.p2++;
        const winnerName = gameMode === 'pve' ? 'AI' : '玩家 2';
        document.getElementById('round-result').textContent = `🔴 ${winnerName} 獲勝！`;
    } else {
        document.getElementById('round-result').textContent = '🤝 平手！';
    }
    
    document.getElementById('round-score').textContent = `比分：${scores.p1} - ${scores.p2}`;
    updateScoreDisplay();
    
    // 檢查遊戲是否結束
    if (scores.p1 >= WINS_NEEDED || scores.p2 >= WINS_NEEDED) {
        endGame();
    } else {
        showScreen(roundEndScreen);
    }
}

function endGame() {
    currentState = GameState.GAME_END;
    
    let winnerText;
    if (scores.p1 > scores.p2) {
        winnerText = '🏆 玩家 1 獲勝！🏆';
    } else {
        const winnerName = gameMode === 'pve' ? 'AI' : '玩家 2';
        winnerText = `🏆 ${winnerName} 獲勝！🏆`;
    }
    
    document.getElementById('game-result').textContent = winnerText;
    document.getElementById('final-score').textContent = `最終比分：${scores.p1} - ${scores.p2}`;
    showScreen(gameEndScreen);
}

function updateScoreDisplay() {
    p1Score.textContent = scores.p1;
    p2Score.textContent = scores.p2;
    roundNumberDisplay.textContent = `第 ${roundNumber} 回合`;
}

function updateSpinBars() {
    if (player1) {
        const pct = player1.maxSpin > 0 ? (player1.spin / player1.maxSpin * 100) : 0;
        p1Spin.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    }
    if (player2) {
        const pct = player2.maxSpin > 0 ? (player2.spin / player2.maxSpin * 100) : 0;
        p2Spin.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    }
}

// ==================== 特殊技能：施放入口＋HUD ====================
function castSkill(playerId, slot) {
    if (currentState !== GameState.PLAYING) return;
    if (playerId === 2 && gameMode !== 'pvp') return; // PVE 時 P2 由 AI 控制
    const me = playerId === 1 ? player1 : player2;
    const foe = playerId === 1 ? player2 : player1;
    if (!me || !foe) return;
    if (me.tryCastSkill(slot, foe)) updateSkillHUD();
}

function skillSlotHTML(bey, slot, keyLabel) {
    if (!bey || !bey.skillIds) return '';
    const def = SKILL_DEFS[bey.skillIds[slot]];
    if (!def) return '';
    const cd = Math.max(0, bey.cooldowns[slot] || 0);
    const ready = cd <= 0;
    const secs = (cd / 60).toFixed(cd > 0 && cd < 60 ? 1 : 0);
    return `<div class="skill-slot ${ready ? 'ready' : 'cooling'} ${def.kind === 'ult' ? 'ult' : ''}">` +
        `<span class="skill-icon">${def.icon}</span>` +
        `<span class="skill-key">${keyLabel}</span>` +
        (ready ? '' : `<span class="skill-cd">${secs}</span>`) +
        `<span class="skill-tip">${def.name}（CD ${def.cooldown}s）：${def.desc}</span>` +
        `</div>`;
}

function updateSkillHUD() {
    const p1Skills = document.getElementById('p1-skills');
    const p2Skills = document.getElementById('p2-skills');
    const p1Keys = ['F', 'G', 'H'];
    const p2Keys = ['，', '．', '／'];
    if (p1Skills && player1) {
        const h = player1.skillIds.map((_, i) => skillSlotHTML(player1, i, p1Keys[i] || '')).join('');
        if (h !== lastSkillHTML.p1) { p1Skills.innerHTML = h; lastSkillHTML.p1 = h; }
    }
    if (p2Skills && player2) {
        const h = player2.skillIds.map((_, i) => skillSlotHTML(player2, i, p2Keys[i] || '')).join('');
        if (h !== lastSkillHTML.p2) { p2Skills.innerHTML = h; lastSkillHTML.p2 = h; }
    }
}
let lastSkillHTML = { p1: '', p2: '' };

// ==================== 繪製競技場 ====================
function drawArena() {
    // 暗角＋同心紋：襯托陀螺主體
    ctx.save();
    const vg = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.35,
        canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.72
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    //  faint 同心圈
    ctx.strokeStyle = 'rgba(120,200,255,0.10)';
    ctx.lineWidth = 1.5;
    [140, 200, 260].forEach(rr => {
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, rr, 0, Math.PI * 2);
        ctx.stroke();
    });
    ctx.restore();
    // 競技場邊界（雙線＋外發光）
    ctx.save();
    ctx.shadowColor = 'rgba(0,170,255,0.8)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = 'rgba(0, 170, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    ctx.restore();
    ctx.strokeStyle = 'rgba(140,220,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);
    
    // 中心圓
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 80, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 204, 0, 0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // 中心點
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 204, 0, 0.5)';
    ctx.fill();
    
    // 發射區標示
    ctx.fillStyle = 'rgba(0, 136, 255, 0.1)';
    ctx.beginPath();
    ctx.arc(150, canvas.height / 2, 50, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.fillStyle = 'rgba(255, 68, 68, 0.1)';
    ctx.beginPath();
    ctx.arc(canvas.width - 150, canvas.height / 2, 50, 0, Math.PI * 2);
    ctx.fill();
}

// 發射箭頭：長度跟著蓄力即時變化，讓計量表有感
function drawLaunchArrow(x, y, angle, color, power, isActiveTurn) {
    const len = isActiveTurn ? (40 + power * 0.8) : 40;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(45, 0);
    ctx.lineTo(45 + len, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = isActiveTurn ? 5 : 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(45 + len, 0);
    ctx.lineTo(45 + len - 10, -8);
    ctx.lineTo(45 + len - 10, 8);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
}

// ==================== 繪製發射畫面 ====================
// 注意：競技場與粒子由 gameLoop 繪製，這裡只繪製陀螺與方向指示
function drawLaunchScreen() {
    // 繪製陀螺（已發射也要繪製，否則先發射的一方會隱形）
    if (player1) {
        player1.draw();
        if (!player1.launched) {
            const active = currentLauncher === 1;
            drawLaunchArrow(player1.x, player1.y, 0, '#00ccff', active && isCharging ? launchPower : 0, active);
        }
    }
    
    if (player2) {
        player2.draw();
        if (!player2.launched) {
            const active = currentLauncher === 2;
            drawLaunchArrow(player2.x, player2.y, Math.PI, '#ff8844', active && isCharging ? launchPower : 0, active);
        }
    }
}

// ==================== 雙人對戰控制 ====================
function applyControl(b, up, down, left, right, dt, acceleration) {
    // 狂暴亂衝／磐石核心期間不受操控（亂衝由技能自動轉向，核心錨定中心）
    if (b.buffs && (b.buffs.frenzy > 0 || b.buffs.core > 0)) return;
    // 被撞混亂時操控大幅下降 + 隨機打滑（各陀螺抗混亂不同：持久最穩、攻擊最飄）
    let acc = acceleration;
    if (b.wobble > 0) {
        acc *= b.stats.wobbleAccMult;
        b.vx += (Math.random() - 0.5) * 0.6 * dt;
        b.vy += (Math.random() - 0.5) * 0.6 * dt;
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

function handlePlayerInput(dt) {
    if (currentState !== GameState.PLAYING) return;

    // 人類陀螺自動追擊：走位由託管 AI 經同一套物理輸出，玩家只負責按技能鍵（F/G、，/．）
    if (autoPilot1 && player1 && player1.active && player1.launched) {
        autoPilot1.beyblade = player1;
        autoPilot1.target = player2;
        autoPilot1.update(dt);
    }

    if (autoPilot2 && player2 && player2.active && player2.launched) {
        autoPilot2.beyblade = player2;
        autoPilot2.target = player1;
        autoPilot2.update(dt);
    }
}

// ==================== 旋風分身：更新＋放毒 ====================
// 分身自動追擊敵方主陀螺（無技能）；毒發作期間對敵方主體與敵方分身放毒
function emitClonePoison(c, victim) {
    if (!c || !c.active || c.spin <= 0) return;
    if (!victim || !victim.active || victim.spin <= 0 || !victim.buffs) return;
    if ((typeof victim.isInvulnerable === 'function') && victim.isInvulnerable()) return;
    const def = SKILL_DEFS.mirror;
    const dx = victim.x - c.x, dy = victim.y - c.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    if (dist <= (def.poisonRadius || 220) + victim.radius && victim.buffs.poisonHitCd <= 0) {
        victim.spin -= (def.hitDamage || 7);
        victim.buffs.poison = (def.poisonDuration || 4) * 60;
        victim.buffs.poisonHitCd = 60;
        if (typeof addFloatText === 'function') {
            try { addFloatText(victim.x, victim.y - victim.radius - 16, '☠️ 中毒！', '#88ff88'); } catch (e) {}
        }
    }
}

function updateClones(owner, foe, dt) {
    if (!owner || !owner.clones || !foe) return;
    for (const c of owner.clones) {
        if (!c.active || c.spin <= 0) continue;
        // 橫衝直撞的分身（狂暴亂衝中）不轉彎：方向只由碰撞改變，這裡不做追擊轉向
        const isRushing = !!(c.buffs && c.buffs.frenzy > 0);
        // 簡單追擊敵方主陀螺（與操控同量級加速度＋同限速，公平；僅非橫衝分身）
        if (foe.active && !isRushing) {
            const dx = foe.x - c.x, dy = foe.y - c.y;
            const d = Math.sqrt(dx * dx + dy * dy) || 1;
            if (d > 1) {
                c.vx += (dx / d) * c.stats.accel * dt;
                c.vy += (dy / d) * c.stats.accel * dt;
            }
            limitSpeed(c);
        }
        if (typeof c.update === 'function') c.update(dt, foe);
        if (c.clonePoisonTime > 0) c.clonePoisonTime -= dt;
        if (c.cloneLife > 0) c.cloneLife -= dt;
        if (c.cloneLife <= 0) { c.active = false; continue; }
        if (c.clonePoisonTime > 0) {
            emitClonePoison(c, foe);
            if (foe.clones) {
                for (const fc of foe.clones) {
                    if (fc !== c) emitClonePoison(c, fc);
                }
            }
        }
    }
    owner.clones = owner.clones.filter(c => c.active && c.spin > 0 && c.cloneLife > 0);
}

// ==================== 主迴圈 ====================
let lastTime = 0;

function gameLoop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 16.67, 2); // 正規化到 60FPS
    lastTime = timestamp;
    
    // 清除畫布
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 撞擊小震屏（只在 PLAYING 有 shake 值）
    let shakeApplied = false;
    if (typeof screenShake !== 'undefined' && screenShake.t > 0 && currentState === GameState.PLAYING) {
        const m = Math.min(1, screenShake.t / 4) * (screenShake.mag || 0);
        const dx = (Math.random() - 0.5) * 2 * m;
        const dy = (Math.random() - 0.5) * 2 * m;
        ctx.save();
        ctx.translate(dx, dy);
        shakeApplied = true;
    }
    
    // 繪製競技場
    drawArena();
    
    if (currentState === GameState.SELECT) {
        // 選擇階段：只更新粒子，陀螺尚未創建
        updateParticles(dt);
        drawParticles();
    } else if (currentState === GameState.LAUNCH) {
        // 發射階段凍結陀螺：先發射的一方不再移動/耗損，等雙方都發射才一起開始，保證公平
        // 更新粒子
        updateParticles(dt);
        
        drawLaunchScreen();
        drawParticles();
        updateSpinBars();
    } else if (currentState === GameState.PLAYING) {
        // 處理玩家輸入
        handlePlayerInput(dt);
        if (aiController) {
            aiController.update(dt);
        }
        
        // 更新陀螺（人類與 AI 都是先加速度、再統一物理更新，完全公平）
        player1.update(dt, player2);
        player2.update(dt, player1);

        // 更新分身：追擊敵方主陀螺＋放毒
        updateClones(player1, player2, dt);
        updateClones(player2, player1, dt);

        // 碰撞偵測（含分身 vs 敵方主體、分身 vs 分身；不打自家本體）
        checkCollision(player1, player2);
        for (const c of player1.clones) {
            if (!c.active) continue;
            checkCollision(c, player2);
            for (const c2 of player2.clones) {
                if (c2.active) checkCollision(c, c2);
            }
        }
        for (const c of player2.clones) {
            if (!c.active) continue;
            checkCollision(c, player1);
        }
        
        // 更新粒子與飄字
        updateParticles(dt);
        updateFloatTexts(dt);
        
        // 繪製陀螺（含分身）
        player1.draw();
        player2.draw();
        for (const c of player1.clones) c.draw();
        for (const c of player2.clones) c.draw();
        drawParticles();
        drawFloatTexts();
        
        // 更新 HUD
        updateSpinBars();
        updateSkillHUD();
        
        // 檢查勝負（只看 spin 是否歸零；靜止不再判負）
        const p1Dead = !player1.active && player1.spin <= 0;
        const p2Dead = !player2.active && player2.spin <= 0;
        if (p1Dead && p2Dead) {
            // 同時出局：旋轉值高者勝，同值則平手
            if (player1.spin > player2.spin) endRound(1);
            else if (player2.spin > player1.spin) endRound(2);
            else endRound(0);
        } else if (p1Dead) {
            endRound(2);
        } else if (p2Dead) {
            endRound(1);
        }
    }

    if (shakeApplied) ctx.restore();
    
    requestAnimationFrame(gameLoop);
}

// ==================== 事件處理 ====================
const GAME_KEYS = ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyG', 'KeyH', 'Comma', 'Period', 'Slash'];
document.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    
    // 發射蓄力
    if (currentState === GameState.LAUNCH && !isCharging) {
        if (currentLauncher === 1 && e.code === 'Space') {
            launchPower = 0; chargeDir = 1; isCharging = true;
        } else if (currentLauncher === 2 && e.code === 'Enter' && gameMode === 'pvp') {
            launchPower = 0; chargeDir = 1; isCharging = true;
        }
    }

    // 特殊技能施放（P1：F/G/H；P2：，/．/／，僅雙人模式；烈焰沒有第 3 招，按了也不會觸發）
    if (currentState === GameState.PLAYING) {
        if (e.code === 'KeyF') castSkill(1, 0);
        else if (e.code === 'KeyG') castSkill(1, 1);
        else if (e.code === 'KeyH') castSkill(1, 2);
        else if (e.code === 'Comma') castSkill(2, 0);
        else if (e.code === 'Period') castSkill(2, 1);
        else if (e.code === 'Slash') castSkill(2, 2);
    }
});

document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    
    // 發射陀螺（力道 = 初速 + 旋轉值；85 以上為完美發射，給額外火花）
    if (currentState === GameState.LAUNCH && isCharging) {
        if (currentLauncher === 1 && e.code === 'Space') {
            const isPerfect = launchPower >= 85;
            player1.launch(launchPower, 0); // 向右發射
            if (isPerfect) {
                createParticles(player1.x, player1.y, '#ffcc00', 20);
                launchInstruction.textContent = '✨ 完美發射！';
            }
            isCharging = false;
            launchPower = 0;
            chargeDir = 1;
            
            // 輪到玩家 2
            currentLauncher = 2;
            updateLaunchScreen();
            
            // AI 模式：自動發射 AI
            if (gameMode === 'pve') {
                setTimeout(() => {
                    if (currentState === GameState.LAUNCH && currentLauncher === 2) {
                        const aiPower = 60 + Math.random() * 30;
                        player2.launch(aiPower, Math.PI); // 向左發射
                        setTimeout(startPlaying, 500);
                    }
                }, 1000);
            }
        } else if (currentLauncher === 2 && e.code === 'Enter' && gameMode === 'pvp') {
            const isPerfect = launchPower >= 85;
            player2.launch(launchPower, Math.PI); // 向左發射
            if (isPerfect) {
                createParticles(player2.x, player2.y, '#ffcc00', 20);
            }
            isCharging = false;
            launchPower = 0;
            chargeDir = 1;
            startPlaying();
        }
    }
});

// 蓄力更新（來回跑動，考驗放開時機；不再是按越久越強）
setInterval(() => {
    if (isCharging && currentState === GameState.LAUNCH) {
        launchPower += chargeDir * 3.5;
        if (launchPower >= 100) { launchPower = 100; chargeDir = -1; }
        if (launchPower <= 0) { launchPower = 0; chargeDir = 1; }
        powerBar.style.width = `${launchPower}%`;
    }
}, 16);

// 按鈕事件（點擊後 blur，避免 Space/Enter 重複觸發按鈕）
document.getElementById('btn-pvp').addEventListener('click', (e) => { e.currentTarget.blur(); startGame('pvp'); });
document.getElementById('btn-pve').addEventListener('click', (e) => { e.currentTarget.blur(); startGame('pve'); });
document.getElementById('btn-help').addEventListener('click', (e) => {
    e.currentTarget.blur();
    currentState = GameState.HELP;
    showScreen(helpScreen);
});
document.getElementById('btn-back').addEventListener('click', (e) => {
    e.currentTarget.blur();
    currentState = GameState.MENU;
    showScreen(menuScreen);
});
document.getElementById('btn-select-confirm').addEventListener('click', (e) => {
    e.currentTarget.blur();
    confirmSelection();
});
document.getElementById('btn-select-back').addEventListener('click', (e) => {
    e.currentTarget.blur();
    currentState = GameState.MENU;
    selectedP1 = null;
    selectedP2 = null;
    hud.classList.add('hidden');
    showScreen(menuScreen);
});
document.getElementById('btn-next-round').addEventListener('click', (e) => {
    e.currentTarget.blur();
    roundNumber++;
    startRound();
});
document.getElementById('btn-restart').addEventListener('click', (e) => {
    e.currentTarget.blur();
    startGame(gameMode);
});
document.getElementById('btn-menu').addEventListener('click', (e) => {
    e.currentTarget.blur();
    currentState = GameState.MENU;
    selectedP1 = null;
    selectedP2 = null;
    pendingSelection = null;
    hud.classList.add('hidden');
    updateBeyLabels();
    showScreen(menuScreen);
});

// ==================== 啟動遊戲 ====================
showScreen(menuScreen);
requestAnimationFrame(gameLoop);

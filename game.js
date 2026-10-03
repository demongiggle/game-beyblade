// ==================== 戰鬥陀螺大對戰 ====================
// 核心遊戲引擎

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// 設定畫布大小
canvas.width = 900;
canvas.height = 700;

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
        desc: '撞擊之王：速度快、打人痛，但自身也脆、掉轉速快',
        color: '#ff4530',
        glowColor: '#ff8844',
        radius: 32,
        bladeCount: 4,
        shape: 'spike',
        display: { speed: 5, stamina: 2, attack: 5, defense: 2, control: 3 },
        launchSpeedMult: 1.15,
        spinMaxMult: 0.85,
        spinDecayMult: 1.35,
        friction: 0.982,
        accel: 0.62,
        maxSpeed: 9.2,
        attackMult: 1.45,
        defenseMult: 1.25,
        knockbackResist: 0.0,
        wobbleResist: 0.0,
        wobbleAccMult: 0.25,
        wallDamage: 3.0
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
        spinMaxMult: 1.1,
        spinDecayMult: 0.9,
        friction: 0.986,
        accel: 0.42,
        maxSpeed: 7.0,
        attackMult: 0.8,
        defenseMult: 0.6,
        knockbackResist: 0.45,
        wobbleResist: 0.55,
        wobbleAccMult: 0.45,
        wallDamage: 1.2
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
        spinMaxMult: 1.3,
        spinDecayMult: 0.6,
        friction: 0.988,
        accel: 0.5,
        maxSpeed: 8.0,
        attackMult: 0.9,
        defenseMult: 0.9,
        knockbackResist: 0.15,
        wobbleResist: 0.25,
        wobbleAccMult: 0.5,
        wallDamage: 2.0
    }
};
const BEYBLADE_ORDER = ['attack', 'defense', 'stamina'];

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
    
    // 更新陀螺狀態
    update(dt) {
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
        
        // 旋轉值隨時間減少（持久型掉最慢、攻擊型掉最快）
        if (this.launched) {
            this.spin -= 0.04 * dt * (1 + speed * 0.05) * this.stats.spinDecayMult;
        }
        
        // 碰撞冷卻
        if (this.collisionCooldown > 0) {
            this.collisionCooldown -= dt;
        }
        // 被撞混亂衰減
        if (this.wobble > 0) {
            this.wobble -= dt;
            // 混亂中陀螺會亂晃：加一點隨機漂移
            this.vx += (Math.random() - 0.5) * 0.3 * dt;
            this.vy += (Math.random() - 0.5) * 0.3 * dt;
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
        
        // 檢查是否出局 (只有 spin 歸零才出局；速度歸零不停賽)
        if (this.spin <= 0) {
            this.spin = 0;
            this.active = false;
        }
        
        // 牆壁碰撞
        this.handleWallCollision();
    }
    
    // 牆壁碰撞處理（防禦型最硬、攻擊型最脆）
    handleWallCollision() {
        const damping = 0.7;
        const wallDmg = this.stats.wallDamage;
        
        if (this.x - this.radius < 0) {
            this.x = this.radius;
            this.vx = -this.vx * damping;
            this.spin -= wallDmg;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.x + this.radius > canvas.width) {
            this.x = canvas.width - this.radius;
            this.vx = -this.vx * damping;
            this.spin -= wallDmg;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y - this.radius < 0) {
            this.y = this.radius;
            this.vy = -this.vy * damping;
            this.spin -= wallDmg;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y + this.radius > canvas.height) {
            this.y = canvas.height - this.radius;
            this.vy = -this.vy * damping;
            this.spin -= wallDmg;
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
        
        // 陀螺外圈
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        const gradient = ctx.createRadialGradient(
            this.x - 10, this.y - 10, 0,
            this.x, this.y, this.radius
        );
        gradient.addColorStop(0, '#fff');
        gradient.addColorStop(0.3, this.color);
        gradient.addColorStop(1, this.darkenColor(this.color, 50));
        ctx.fillStyle = gradient;
        ctx.fill();
        
        // 陀螺內部旋轉葉片（依外形區分）
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        
        if (this.shape === 'spike') {
            // 攻擊型：4 尖刺
            for (let i = 0; i < this.bladeCount; i++) {
                ctx.rotate((Math.PI * 2) / this.bladeCount);
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(this.radius * 0.85, -this.radius * 0.22);
                ctx.lineTo(this.radius * 0.85, this.radius * 0.22);
                ctx.closePath();
                ctx.fillStyle = this.darkenColor(this.color, 30);
                ctx.fill();
            }
        } else if (this.shape === 'shield') {
            // 防禦型：6 圓盾
            for (let i = 0; i < this.bladeCount; i++) {
                ctx.rotate((Math.PI * 2) / this.bladeCount);
                ctx.beginPath();
                ctx.arc(this.radius * 0.42, 0, this.radius * 0.32, 0, Math.PI * 2);
                ctx.fillStyle = this.darkenColor(this.color, 30);
                ctx.fill();
            }
        } else {
            // 持久型：3 雙環刃
            for (let i = 0; i < this.bladeCount; i++) {
                ctx.rotate((Math.PI * 2) / this.bladeCount);
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, this.radius * 0.7, -0.3, 0.3);
                ctx.closePath();
                ctx.fillStyle = this.darkenColor(this.color, 30);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, this.radius * 0.45, -0.25, 0.25);
                ctx.closePath();
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.fill();
            }
        }
        
        // 中心軸
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        
        ctx.restore();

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
    
    // 顏色加深工具
    darkenColor(color, amount) {
        const hex = color.replace('#', '');
        const r = Math.max(0, parseInt(hex.substr(0, 2), 16) - amount);
        const g = Math.max(0, parseInt(hex.substr(2, 2), 16) - amount);
        const b = Math.max(0, parseInt(hex.substr(4, 2), 16) - amount);
        return `rgb(${r},${g},${b})`;
    }
}

// ==================== 粒子系統 ====================
let particles = [];

function createParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;
        particles.push({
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
}

function updateParticles(dt) {
    particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.95;
        p.vy *= 0.95;
        p.life -= p.decay * dt;
    });
    particles = particles.filter(p => p.life > 0);
}

function drawParticles() {
    particles.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.color + Math.floor(p.life * 255).toString(16).padStart(2, '0');
        ctx.fill();
    });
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
            const randSpin = 0.8 + Math.random() * 0.6;
            if (defender) {
                defender.spin -= impact * (0.6 + Math.random() * 0.3) * randSpin * attacker.stats.attackMult * defender.stats.defenseMult;
                attacker.spin -= impact * (0.22 + Math.random() * 0.15) * randSpin * attacker.stats.defenseMult;
                // 被攻擊方操控不穩定，混亂時間與衝擊成正比（防禦型減免）
                defender.wobble = (35 + impact * 5 + Math.random() * 20) * (1 - defender.stats.wobbleResist);
                attacker.wobble = Math.max(attacker.wobble, 8 * (1 - attacker.stats.wobbleResist * 0.5));
            } else {
                const spinLoss = impact * 0.5 * randSpin;
                b1.spin -= spinLoss * b2.stats.attackMult * b1.stats.defenseMult;
                b2.spin -= spinLoss * b1.stats.attackMult * b2.stats.defenseMult;
                b1.wobble = Math.max(b1.wobble, (12 + Math.random() * 10) * (1 - b1.stats.wobbleResist));
                b2.wobble = Math.max(b2.wobble, (12 + Math.random() * 10) * (1 - b2.stats.wobbleResist));
            }
            
            // 設定碰撞冷卻（帶隨機，避免固定節奏連撞）
            b1.collisionCooldown = 8 + Math.random() * 6;
            b2.collisionCooldown = 8 + Math.random() * 6;
            
            // 產生粒子效果（數量也帶隨機）
            const midX = (b1.x + b2.x) / 2;
            const midY = (b1.y + b2.y) / 2;
            const sparkBase = Math.floor(impact * (0.7 + Math.random() * 0.8));
            createParticles(midX, midY, '#ffcc00', sparkBase);
            createParticles(midX, midY, b1.color, Math.floor(sparkBase / 2) + Math.floor(Math.random() * 4));
            createParticles(midX, midY, b2.color, Math.floor(sparkBase / 2) + Math.floor(Math.random() * 4));
            
            return true;
        }
    }
    return false;
}

// ==================== AI 系統 ====================
// 5 種隨機攻擊策略：rush 猛衝 / intercept 攔截 / flank 繞側 / ambush 埋伏 / harass 遊走
// 每 4-8 秒隨機切換（依陀螺類型加權），近距離一律進攻不再亂走，另有衝刺爆發
class AIController {
    constructor(beyblade, target) {
        this.beyblade = beyblade;
        this.target = target;
        this.strategy = 'rush';
        this.strategyTimer = 0;
        this.orbitDir = Math.random() < 0.5 ? -1 : 1;
        this.dashCooldown = 90 + Math.random() * 90;
        this.jitterX = 0;
        this.jitterY = 0;
        this.jitterTimer = 0;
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

    update(dt) {
        const b = this.beyblade;
        const t = this.target;
        if (!b.active || !b.launched) return;
        if (!t.active) return;

        this.strategyTimer -= dt;
        if (this.strategyTimer <= 0) this.pickStrategy();
        this.dashCooldown -= dt;

        // 小幅隨機抖動，避免走直線太好預判
        this.jitterTimer -= dt;
        if (this.jitterTimer <= 0) {
            this.jitterX = (Math.random() - 0.5) * 2;
            this.jitterY = (Math.random() - 0.5) * 2;
            this.jitterTimer = 20 + Math.random() * 30;
        }

        const dx = t.x - b.x;
        const dy = t.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;
        const maxS = b.stats.maxSpeed;

        let tx = 0, ty = 0;
        let steer = 0.28 * dt;
        let wantDash = false;
        let dashPower = 4.5;

        switch (this.strategy) {
            case 'rush': {
                // 正面猛衝：預判一點點，直接撞上去
                const px = t.x + t.vx * 12 - b.x;
                const py = t.y + t.vy * 12 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                tx = (px / d) * maxS * 1.05 + this.jitterX;
                ty = (py / d) * maxS * 1.05 + this.jitterY;
                steer = 0.30 * dt;
                wantDash = dist > 150;
                dashPower = 5;
                break;
            }
            case 'intercept': {
                // 預判攔截：算出相遇點去截擊，對付移動中的對手
                const closing = dist / maxS;
                const px = t.x + t.vx * closing * 0.7 - b.x;
                const py = t.y + t.vy * closing * 0.7 - b.y;
                const d = Math.sqrt(px * px + py * py) || 1;
                tx = (px / d) * maxS * 1.0 + this.jitterX;
                ty = (py / d) * maxS * 1.0 + this.jitterY;
                steer = 0.28 * dt;
                wantDash = dist > 150 && dist < 400;
                dashPower = 4.5;
                break;
            }
            case 'flank': {
                // 繞側包抄：先繞到側面，近了才切入
                if (dist < 150) {
                    tx = nx * maxS * 1.1;
                    ty = ny * maxS * 1.1;
                    steer = 0.30 * dt;
                    wantDash = true;
                    dashPower = 5;
                } else {
                    const ang = Math.atan2(dy, dx);
                    const flankAng = ang + (Math.PI / 2) * this.orbitDir;
                    const ox = t.x + Math.cos(flankAng) * 170 - b.x;
                    const oy = t.y + Math.sin(flankAng) * 170 - b.y;
                    const od = Math.sqrt(ox * ox + oy * oy) || 1;
                    tx = (ox / od) * maxS * 0.95 + this.jitterX;
                    ty = (oy / od) * maxS * 0.95 + this.jitterY;
                    steer = 0.24 * dt;
                    wantDash = false;
                }
                break;
            }
            case 'ambush': {
                // 中心埋伏：遠時回中心待命，近了全力爆發反打
                if (dist < 320) {
                    tx = nx * maxS * 1.15;
                    ty = ny * maxS * 1.15;
                    steer = 0.30 * dt;
                    wantDash = dist > 120;
                    dashPower = 5.5;
                } else {
                    const cx = canvas.width / 2 - b.x;
                    const cy = canvas.height / 2 - b.y;
                    const cd = Math.sqrt(cx * cx + cy * cy) || 1;
                    if (cd < 60) {
                        // 中心小幅遊走，不站著等
                        tx = -ny * this.orbitDir * maxS * 0.5;
                        ty = nx * this.orbitDir * maxS * 0.5;
                    } else {
                        tx = (cx / cd) * maxS * 0.8;
                        ty = (cy / cd) * maxS * 0.8;
                    }
                    steer = 0.20 * dt;
                    wantDash = false;
                }
                break;
            }
            case 'harass':
            default: {
                // 遊走突襲：保持中距離繞圈，抓空檔突刺
                if (dist > 300) {
                    tx = nx * maxS * 1.0;
                    ty = ny * maxS * 1.0;
                    steer = 0.28 * dt;
                    wantDash = dist > 200;
                    dashPower = 4.5;
                } else if (dist < 190) {
                    // 太近先拉開 + 側移，保持壓迫感
                    tx = -nx * maxS * 0.5 + (-ny) * this.orbitDir * maxS * 0.7;
                    ty = -ny * maxS * 0.5 + (nx) * this.orbitDir * maxS * 0.7;
                    steer = 0.24 * dt;
                    wantDash = false;
                } else {
                    // 中距離側繞找角度
                    tx = (-ny) * this.orbitDir * maxS * 0.85 + nx * maxS * 0.35;
                    ty = (nx) * this.orbitDir * maxS * 0.85 + ny * maxS * 0.35;
                    steer = 0.26 * dt;
                    wantDash = true;
                    dashPower = 5;
                }
                break;
            }
        }

        // 閃避牆壁（越靠近牆推力越強）
        const margin = 90;
        if (b.x < margin) tx += (margin - b.x) * 0.08 * maxS;
        if (b.x > canvas.width - margin) tx -= (b.x - (canvas.width - margin)) * 0.08 * maxS;
        if (b.y < margin) ty += (margin - b.y) * 0.08 * maxS;
        if (b.y > canvas.height - margin) ty -= (b.y - (canvas.height - margin)) * 0.08 * maxS;

        // 被撞混亂時 AI 也會失控亂飄
        if (b.wobble > 0) {
            tx += (Math.random() - 0.5) * 6;
            ty += (Math.random() - 0.5) * 6;
            steer *= 0.4;
        }

        // 平滑轉向（每幀都追，比舊版 3 幀一次積極得多）
        const k = Math.min(1, steer);
        b.vx += (tx - b.vx) * k;
        b.vy += (ty - b.vy) * k;

        // 衝刺爆發：主動突刺，不是等對手來
        if (wantDash && this.dashCooldown <= 0 && dist < 450 && dist > 90) {
            b.vx += nx * dashPower;
            b.vy += ny * dashPower;
            createParticles(b.x, b.y, '#ffffff', 6);
            this.dashCooldown = 110 + Math.random() * 130; // 約 2-4 秒一次
        }

        // 限速（允許小幅超過極速，保留衝刺感）
        const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        const cap = maxS * 1.2;
        if (s > cap) {
            b.vx = (b.vx / s) * cap;
            b.vy = (b.vy / s) * cap;
        }
    }
}

// ==================== 遊戲物件 ====================
let player1 = null;
let player2 = null;
let aiController = null;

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
        card.innerHTML = `
            <div class="bey-preview" style="background:${t.color};box-shadow:0 0 18px ${t.glowColor}"></div>
            <div class="bey-name">${t.name}</div>
            <div class="bey-desc">${t.desc}</div>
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
    
    // 創建 AI（pvp 時清除舊 AI，避免 pve 切換後仍控制 p2）
    if (gameMode === 'pve') {
        aiController = new AIController(player2, player1);
    } else {
        aiController = null;
    }
    
    // 重置粒子
    particles = [];
    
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

// ==================== 繪製競技場 ====================
function drawArena() {
    // 競技場邊界
    ctx.strokeStyle = 'rgba(0, 170, 255, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    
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
    const max = b.stats.maxSpeed;
    if (s > max) {
        b.vx = (b.vx / s) * max;
        b.vy = (b.vy / s) * max;
    }
}

function handlePlayerInput(dt) {
    if (currentState !== GameState.PLAYING) return;
    
    // 玩家 1 控制 (WASD)，加速度與極速依所選陀螺而定
    if (player1 && player1.active && player1.launched) {
        applyControl(player1, keys['KeyW'], keys['KeyS'], keys['KeyA'], keys['KeyD'], dt, player1.stats.accel);
        limitSpeed(player1);
    }
    
    // 玩家 2 控制 (方向鍵) - 只在雙人模式
    if (gameMode === 'pvp' && player2 && player2.active && player2.launched) {
        applyControl(player2, keys['ArrowUp'], keys['ArrowDown'], keys['ArrowLeft'], keys['ArrowRight'], dt, player2.stats.accel);
        limitSpeed(player2);
    }
}

// ==================== 主迴圈 ====================
let lastTime = 0;

function gameLoop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 16.67, 2); // 正規化到 60FPS
    lastTime = timestamp;
    
    // 清除畫布
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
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
        
        // 更新陀螺
        player1.update(dt);
        player2.update(dt);
        
        // 更新 AI
        if (aiController) {
            aiController.update(dt);
        }
        
        // 碰撞偵測
        checkCollision(player1, player2);
        
        // 更新粒子
        updateParticles(dt);
        
        // 繪製陀螺
        player1.draw();
        player2.draw();
        drawParticles();
        
        // 更新 HUD
        updateSpinBars();
        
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
    
    requestAnimationFrame(gameLoop);
}

// ==================== 事件處理 ====================
const GAME_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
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

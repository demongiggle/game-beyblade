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
const { BEYBLADE_TYPES, BEYBLADE_ORDER, castAbility, tickAbility } = window.SimCore;
const progressKey = 'beyblade.matches.v1';
const pickers = ['top1', 'top2'].map(id => document.getElementById(id));
let matches = 0;
let canSave = true;
try {
    const saved = Number(localStorage.getItem(progressKey));
    if (Number.isSafeInteger(saved) && saved > 0) matches = saved;
} catch { canSave = false; }

function refreshCollection(equipNew = true) {
    const level = Math.min(Math.floor(matches / 2), BEYBLADE_ORDER.length - 1);
    for (const picker of pickers) {
        const previous = picker.value;
        picker.replaceChildren();
        BEYBLADE_ORDER.forEach((id, index) => {
            const option = document.createElement('option');
            option.value = id;
            option.disabled = index > level;
            option.textContent = (index + 1) + ' · ' + BEYBLADE_TYPES[id].name + ' · ' + BEYBLADE_TYPES[id].ability.name + ' ' + BEYBLADE_TYPES[id].ability.description +
                (option.disabled ? ' 🔒 ' + index * 2 + ' 場' : '');
            picker.appendChild(option);
        });
        picker.value = equipNew ? BEYBLADE_ORDER[level] : previous;
    }
    const next = BEYBLADE_ORDER[level + 1];
    const status = next ? '再打 ' + (2 - matches % 2) + ' 場解鎖「' + BEYBLADE_TYPES[next].name + '」' : '全部陀螺已解鎖！';
    document.getElementById('progress').textContent = '收藏 ' + (level + 1) + '/15 · ' + status + (canSave ? '' : '（僅限本次遊戲）');
    return status;
}

function recordMatch() {
    matches++;
    try { localStorage.setItem(progressKey, String(matches)); } catch { canSave = false; }
    const unlocked = matches % 2 === 0 && BEYBLADE_ORDER[matches / 2];
    const status = refreshCollection(Boolean(unlocked));
    document.getElementById('reward').textContent = unlocked
        ? '✨ 解鎖「' + BEYBLADE_TYPES[unlocked].name + '」！下一場自動裝備'
        : status;
}
refreshCollection();
// ==================== 陀螺類別 ====================
class Beyblade {
    constructor(x, y, typeId, playerId) {
        const t = BEYBLADE_TYPES[typeId] || BEYBLADE_TYPES.nova;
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
        // 弱發射轉不久、強發射轉得久
        this.maxSpin = (55 + p * 0.45) * this.stats.spinMaxMult;
        this.spin = this.maxSpin;
        this.launched = true;
        this.active = true;
    }
    
    // 更新陀螺狀態
    update(dt, opponent) {
        tickAbility(this, dt);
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
        
        // 旋轉值隨時間減少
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
    
    // 牆壁碰撞處理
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

        this.drawNova();
        this.drawBeyGloss();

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

    drawNova() {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        ctx.scale(this.radius / 36, this.radius / 36);
        const disc = (radius, color) => {
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        };
        disc(35, '#142440');
        ctx.shadowBlur = 0;
        disc(32, '#ffcf58');
        disc(29, '#073755');
        const metal = ctx.createLinearGradient(0, -35, 0, -9);
        metal.addColorStop(0, '#ecfffd');
        metal.addColorStop(0.32, this.color);
        metal.addColorStop(1, '#03648d');
        for (let i = 0; i < this.stats.blades; i++) {
            ctx.rotate(2 * Math.PI / this.stats.blades);
            ctx.beginPath();
            ctx.moveTo(-10, -10);
            ctx.quadraticCurveTo(-20, -22, -6, -35);
            ctx.lineTo(12, -33);
            ctx.lineTo(3, -26);
            ctx.lineTo(8, -13);
            ctx.closePath();
            ctx.fillStyle = metal;
            ctx.fill();
            ctx.strokeStyle = '#04203a';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = '#ffdf74';
            ctx.fillRect(-7, -29, 4, 10);
        }
        disc(16, '#0a1a38');
        disc(14, '#ffcf58');
        disc(11, '#008c99');
        ctx.restore();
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
                const extraPush = impact * 0.1375 * advantage * knockMult * (0.8 + Math.random() * 0.5);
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
                // 被攻擊方操控不穩定，混亂時間與衝擊成正比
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
        this.pickStrategy(true);
    }

    pickStrategy(initial = false) {
        const pool = ['rush', 'intercept', 'ambush', 'flank', 'harass'];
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


        const k = this.heldKeys;
        applyControl(b, k.up, k.down, k.left, k.right, dt, b.stats.accel);
        limitSpeed(b);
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


// ==================== 遊戲流程控制 ====================
function showScreen(screen) {
    [menuScreen, helpScreen, launchScreen, roundEndScreen, gameEndScreen].forEach(s => {
        if (s) s.classList.add('hidden');
    });
    if (screen) screen.classList.remove('hidden');
}

function updateBeyLabels() {
    const distance = Math.hypot(player1.x - player2.x, player1.y - player2.y);
    function label(b, key, el) {
        const skill = b.stats.ability;
        const ready = distance <= skill.range;
        const state = b.pulse > 0 ? '發動！' : b.cooldown > 0 ? Math.ceil(b.cooldown / 60) + '秒' : ready ? '就緒' : '靠近';
        const text = b.typeName + ' [' + key + '] ' + skill.name + ' · ' + state;
        if (el.textContent !== text) el.textContent = text;
        el.style.color = ready && !b.cooldown ? '#60ffbc' : '#ffdc74';
    }
    label(player1, 'F', p1Bey);
    label(player2, gameMode === 'pve' ? 'AI' : 'G', p2Bey);
}

function startGame(mode) {
    gameMode = mode;
    scores = { p1: 0, p2: 0 };
    roundNumber = 1;
    
    if (mode === 'pve') {
        p2Name.textContent = '🤖 AI';
    } else {
        p2Name.textContent = '🔴 玩家 2 · G 發動能力';
    }
    
    updateScoreDisplay();
    startRound();
}

function startRound() {
    player1 = new Beyblade(150, canvas.height / 2, pickers[0].value, 1);
    player2 = new Beyblade(canvas.width - 150, canvas.height / 2, pickers[gameMode === 'pve' ? 0 : 1].value, 2);
    
    // 設定發射位置和角度
    player1.launchX = 150;
    player1.launchY = canvas.height / 2;
    player2.launchX = canvas.width - 150;
    player2.launchY = canvas.height / 2;
    
    if (gameMode === 'pve') {
        aiController = new AIController(player2, player1);
    } else {
        aiController = null;
    }
    
    // 重置粒子
    particles = [];
    impactRings = [];
    screenShake.t = 0; screenShake.mag = 0;
    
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
        launchTitle.textContent = `🔵 玩家 1「${player1.typeName}」準備發射！`;
        launchInstruction.textContent = '按住 空白鍵 蓄力，在高能量區放開！能量越高越快越持久';
    } else {
        if (gameMode === 'pve') {
            launchTitle.textContent = `🤖 AI「${player2.typeName}」準備發射！`;
            launchInstruction.textContent = 'AI 即將發射...';
        } else {
            launchTitle.textContent = `🔴 玩家 2「${player2.typeName}」準備發射！`;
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
    if (currentState === GameState.GAME_END) return;
    recordMatch();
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
    updateBeyLabels();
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

const PLAYER_SPEED_FACTOR = 1.15;

function limitSpeed(b, factor = 1) {
    const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const max = b.stats.maxSpeed * factor;
    if (s > max) {
        b.vx = (b.vx / s) * max;
        b.vy = (b.vy / s) * max;
    }
}

function handlePlayerInput(dt) {
    if (currentState !== GameState.PLAYING) return;

    if (player1.active && player1.launched) {
        applyControl(player1, keys.KeyW, keys.KeyS, keys.KeyA, keys.KeyD, dt, player1.stats.accel * PLAYER_SPEED_FACTOR);
        limitSpeed(player1, PLAYER_SPEED_FACTOR);
    }
    if (gameMode === 'pvp' && player2.active && player2.launched) {
        applyControl(player2, keys.ArrowUp, keys.ArrowDown, keys.ArrowLeft, keys.ArrowRight, dt, player2.stats.accel * PLAYER_SPEED_FACTOR);
        limitSpeed(player2, PLAYER_SPEED_FACTOR);
    }
}

// ==================== 主迴圈 ====================
let lastTime = 0;

// 每種能力在發動後的 48 幀內繪製專屬特效。
function drawAbility(b, target) {
    if (!(b.pulse > 0)) return;
    const t = 1 - b.pulse / 48;
    const tau = Math.PI * 2;
    const r = 40 + 105 * (1 - (1 - t) ** 3);
    const color = b.color;
    const line = (points, width = 3, ink = color) => {
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const p of points.slice(1)) ctx.lineTo(...p);
        ctx.lineWidth = width;
        ctx.strokeStyle = ink;
        ctx.stroke();
    };
    const arc = (x, y, radius, start = 0, length = tau, width = 3) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, start, start + length);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
    };
    const radial = (count, draw, offset = 0) => {
        for (let i = 0; i < count; i++) {
            ctx.save();
            ctx.rotate(offset + i * tau / count);
            draw(i);
            ctx.restore();
        }
    };
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.translate(b.x, b.y);
    const dx = target.x - b.x, dy = target.y - b.y;
    switch (b.typeId) {
        case 'nova':
            arc(0, 0, r);
            arc(0, 0, r * 0.8);
            radial(6, () => line([[r-12,-7],[r+10,0],[r-12,7]], 3, 'white'), t);
            break;
        case 'ember':
            ctx.translate(dx, dy);
            for (let i = -5; i <= 5; i++) {
                const x = i * 11, h = 60 + 30 * Math.sin(i * 4 + t * 14);
                line([[x,28],[x-8,-h/3],[x+6,-h-30*t]], 7);
                line([[x,24],[x-6,-h/2]], 3, '#ffc32f');
            }
            break;
        case 'tide':
            radial(4, () => arc(33, 0, 100-64*t, 0, 2.5, 6), -t*4);
            break;
        case 'bolt': {
            ctx.rotate(Math.atan2(dy, dx));
            const length = Math.hypot(dx, dy);
            const path = Array.from({length: 13}, (_, i) =>
                [length*i/12, i === 0 || i === 12 ? 0 : 24*Math.sin(i*9+Math.floor(t*14))]);
            line(path, 8);
            line(path, 2, 'white');
            break;
        }
        case 'jade':
            radial(8, () => line([[40,0],[66,-16],[r,0],[66,16],[40,0]], 4), t*0.7);
            break;
        case 'moon':
            for (let i = 0; i < 5; i++) {
                const f = (t*1.5+i/5)%1;
                arc(dx*(1-f), dy*(1-f)-50*Math.sin(f*Math.PI), 13, f*tau, 4, 5);
            }
            break;
        case 'sun':
            ctx.rotate(b.fxAngle);
            for (let i = -3; i <= 3; i++) line([[-r*1.3,i*17],[-20,i*8],[55,i*4]], 5);
            arc(0,0,54, -1.6, 3.2, 7);
            break;
        case 'frost':
            ctx.translate(dx,dy);
            radial(6, () => {
                line([[25,0],[r*0.8,0]]);
                line([[r*0.7,-16],[r*0.55,0],[r*0.7,16]]);
            }, t*0.35);
            break;
        case 'comet':
            ctx.translate(dx,dy);
            for (let i = -2; i <= 2; i++) {
                const y = 260*t-145-15*Math.abs(i), x = i*34-y*0.5;
                line([[x+44,y-88],[x,y]], 6);
                arc(x,y,6,0,tau,6);
            }
            break;
        case 'storm':
            ctx.translate(dx,dy);
            for (let i = 0; i < 7; i++) {
                ctx.save();
                ctx.translate(12*Math.sin(i+t*8),40-i*18);
                ctx.scale(1,0.32);
                arc(0,0,34+10*i,t*12+i,5,5);
                ctx.restore();
            }
            break;
        case 'flare':
            ctx.translate(dx,dy);
            radial(16, i => line([[32,-6],[r*(i%2 ? 0.7 : 1.2),0],[32,6]],4), t*0.5);
            break;
        case 'aurora':
            for (let i = 0; i < 3; i++) {
                line(Array.from({length: 41}, (_, j) =>
                    [j*6-120,30*Math.sin(j/6+i+t*6)+i*20-90*t]), 5, [color,'#57acff','#ae77ff'][i]);
            }
            break;
        case 'eclipse':
            ctx.translate(dx,dy);
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#18042e';
            ctx.beginPath();
            ctx.arc(0,0,68,0,tau);
            ctx.fill();
            arc(0,0,69,0,tau,6);
            arc(0,0,78,t*tau,2,4);
            break;
        case 'cosmos':
            radial(3, () => {
                ctx.scale(1,0.38);
                arc(0,0,110,0,tau,2);
                arc(110*Math.cos(t*9),110*Math.sin(t*9),8,0,tau,6);
            },t*2);
            break;
        case 'crown':
            ctx.translate(0,-48-24*t);
            line([[-48,0],[-60,-42],[-23,-22],[0,-62],[23,-22],[60,-42],[48,0],[-48,0]],6);
            line([[-44,10],[44,10]],4,'white');
            radial(9, () => line([[76,0],[r,0]],3),t);
            break;
    }
    ctx.restore();
}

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
    
    if (currentState === GameState.LAUNCH) {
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
            castAbility(player2, player1);
        }
        
        // 更新陀螺（人類與 AI 都是先加速度、再統一物理更新，完全公平）
        player1.update(dt, player2);
        player2.update(dt, player1);

        checkCollision(player1, player2);
        
        // 更新粒子
        updateParticles(dt);
        
        // 繪製陀螺
        drawAbility(player1, player2);
        drawAbility(player2, player1);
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

    if (shakeApplied) ctx.restore();
    
    requestAnimationFrame(gameLoop);
}

// ==================== 事件處理 ====================
const GAME_KEYS = ['KeyF', 'KeyG', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
window.addEventListener('blur', () => {
    for (const code of GAME_KEYS) keys[code] = false;
    isCharging = false;
});
document.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    if (currentState === GameState.PLAYING) {
        if (e.code === 'KeyF') castAbility(player1, player2);
        if (gameMode === 'pvp' && e.code === 'KeyG') castAbility(player2, player1);
    }
    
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
    hud.classList.add('hidden');
    updateBeyLabels();
    showScreen(menuScreen);
});

// ==================== 啟動遊戲 ====================
showScreen(menuScreen);
requestAnimationFrame(gameLoop);

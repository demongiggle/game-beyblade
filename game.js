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

// ==================== 陀螺類別 ====================
class Beyblade {
    constructor(x, y, color, glowColor, playerId) {
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.radius = 35;
        this.color = color;
        this.glowColor = glowColor;
        this.playerId = playerId;
        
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
    
    // 發射陀螺（力道同時決定初速與旋轉值，才有實質意義）
    launch(power, angle) {
        const p = Math.max(0, Math.min(100, power));
        const speed = 3 + p * 0.12;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        // 弱發射轉不久、強發射轉得久
        this.maxSpin = 55 + p * 0.45;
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
        
        // 摩擦力減速
        const friction = 0.985;
        this.vx *= friction;
        this.vy *= friction;
        
        // 根據速度調整旋轉
        const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        this.rotation += this.rotationSpeed * (1 + speed * 0.1) * dt;
        
        // 旋轉值隨時間減少（模擬摩擦損耗）
        if (this.launched) {
            this.spin -= 0.04 * dt * (1 + speed * 0.05);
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
        
        // 檢查是否停止 (spin 歸零才出局；停滯由主迴圈判定，避免卡死)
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
        
        if (this.x - this.radius < 0) {
            this.x = this.radius;
            this.vx = -this.vx * damping;
            this.spin -= 2;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.x + this.radius > canvas.width) {
            this.x = canvas.width - this.radius;
            this.vx = -this.vx * damping;
            this.spin -= 2;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y - this.radius < 0) {
            this.y = this.radius;
            this.vy = -this.vy * damping;
            this.spin -= 2;
            createParticles(this.x, this.y, this.color, 5);
        }
        if (this.y + this.radius > canvas.height) {
            this.y = canvas.height - this.radius;
            this.vy = -this.vy * damping;
            this.spin -= 2;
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
        
        // 陀螺內部旋轉葉片
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        
        for (let i = 0; i < 3; i++) {
            ctx.rotate((Math.PI * 2) / 3);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, this.radius * 0.7, -0.3, 0.3);
            ctx.closePath();
            ctx.fillStyle = this.darkenColor(this.color, 30);
            ctx.fill();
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
        
        // 玩家標記
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px Microsoft JhengHei';
        ctx.textAlign = 'center';
        ctx.fillText(`P${this.playerId}`, this.x, this.y - this.radius - 10);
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

            // --- 主動攻擊加成：被攻擊方承受更強後推力 ---
            if (defender) {
                const advantage = Math.min(2.0, 1 + Math.abs(speedDiff) * 0.12);
                const dirSign = defender === b2 ? 1 : -1;
                const extraPush = impact * 0.55 * advantage * (0.8 + Math.random() * 0.5);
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

            // 根據碰撞強度損失旋轉值（攻擊方損耗小、被攻擊方損耗大 + 隨機浮動）
            const randSpin = 0.8 + Math.random() * 0.6;
            if (defender) {
                defender.spin -= impact * (0.6 + Math.random() * 0.3) * randSpin;
                attacker.spin -= impact * (0.22 + Math.random() * 0.15) * randSpin;
                // 被攻擊方操控不穩定，混亂時間與衝擊成正比
                defender.wobble = 35 + impact * 5 + Math.random() * 20;
                attacker.wobble = Math.max(attacker.wobble, 8);
            } else {
                const spinLoss = impact * 0.5 * randSpin;
                b1.spin -= spinLoss;
                b2.spin -= spinLoss;
                b1.wobble = Math.max(b1.wobble, 12 + Math.random() * 10);
                b2.wobble = Math.max(b2.wobble, 12 + Math.random() * 10);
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
class AIController {
    constructor(beyblade, target) {
        this.beyblade = beyblade;
        this.target = target;
        this.aggression = 1.2; // 攻擊性
        this.reactionDelay = 0;
    }
    
    update(dt) {
        if (!this.beyblade.active || !this.target.active) return;
        if (!this.beyblade.launched) return;
        
        this.reactionDelay -= dt;
        if (this.reactionDelay > 0) return;
        this.reactionDelay = 3; // 反應延遲
        
        const dx = this.target.x - this.beyblade.x;
        const dy = this.target.y - this.beyblade.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // 計算追蹤方向
        let targetVx = 0;
        let targetVy = 0;
        
        if (distance > 100) {
            // 追蹤目標
            targetVx = (dx / distance) * 3 * this.aggression;
            targetVy = (dy / distance) * 3 * this.aggression;
        } else {
            // 近距離時隨機移動
            targetVx = (Math.random() - 0.5) * 4;
            targetVy = (Math.random() - 0.5) * 4;
        }
        
        // 閃避牆壁
        const margin = 80;
        if (this.beyblade.x < margin) targetVx += 2;
        if (this.beyblade.x > canvas.width - margin) targetVx -= 2;
        if (this.beyblade.y < margin) targetVy += 2;
        if (this.beyblade.y > canvas.height - margin) targetVy -= 2;
        
        // 被撞混亂時 AI 也會失控亂飄
        let steer = 0.18 * dt;
        if (this.beyblade.wobble > 0) {
            targetVx += (Math.random() - 0.5) * 6;
            targetVy += (Math.random() - 0.5) * 6;
            steer *= 0.4;
        }
        // 平滑轉向
        this.beyblade.vx += (targetVx - this.beyblade.vx) * steer;
        this.beyblade.vy += (targetVy - this.beyblade.vy) * steer;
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
const roundNumberDisplay = document.getElementById('round-number');

// ==================== 遊戲流程控制 ====================
function showScreen(screen) {
    [menuScreen, helpScreen, launchScreen, roundEndScreen, gameEndScreen].forEach(s => {
        s.classList.add('hidden');
    });
    if (screen) screen.classList.remove('hidden');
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
    startRound();
}

// 停滯判定計時（避免雙方停住卡死）
let p1StopTimer = 0;
let p2StopTimer = 0;

function startRound() {
    // 創建陀螺
    player1 = new Beyblade(150, canvas.height / 2, '#0088ff', '#00ccff', 1);
    player2 = new Beyblade(canvas.width - 150, canvas.height / 2, '#ff4444', '#ff8844', 2);
    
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
    
    // 重置粒子與停滯計時
    particles = [];
    p1StopTimer = 0;
    p2StopTimer = 0;
    
    // 開始發射階段
    currentState = GameState.LAUNCH;
    currentLauncher = 1;
    launchPower = 0;
    chargeDir = 1;
    isCharging = false;
    
    showScreen(launchScreen);
    hud.classList.remove('hidden');
    updateScoreDisplay();
    updateSpinBars();
    updateLaunchScreen();
}

function updateLaunchScreen() {
    if (currentLauncher === 1) {
        launchTitle.textContent = '🔵 玩家 1 準備發射！';
        launchInstruction.textContent = '按住 空白鍵 蓄力，在高能量區放開！能量越高越快越持久';
    } else {
        if (gameMode === 'pve') {
            launchTitle.textContent = '🤖 AI 準備發射！';
            launchInstruction.textContent = 'AI 即將發射...';
        } else {
            launchTitle.textContent = '🔴 玩家 2 準備發射！';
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
    // 被撞混亂時操控大幅下降 + 隨機打滑
    let acc = acceleration;
    if (b.wobble > 0) {
        acc *= 0.35;
        b.vx += (Math.random() - 0.5) * 0.6 * dt;
        b.vy += (Math.random() - 0.5) * 0.6 * dt;
    }
    if (up) b.vy -= acc * dt;
    if (down) b.vy += acc * dt;
    if (left) b.vx -= acc * dt;
    if (right) b.vx += acc * dt;
}

function handlePlayerInput(dt) {
    if (currentState !== GameState.PLAYING) return;
    
    const acceleration = 0.5;
    const maxSpeed = 8;
    
    // 玩家 1 控制 (WASD)
    if (player1 && player1.active && player1.launched) {
        applyControl(player1, keys['KeyW'], keys['KeyS'], keys['KeyA'], keys['KeyD'], dt, acceleration);
        
        // 限制最大速度
        const speed1 = Math.sqrt(player1.vx * player1.vx + player1.vy * player1.vy);
        if (speed1 > maxSpeed) {
            player1.vx = (player1.vx / speed1) * maxSpeed;
            player1.vy = (player1.vy / speed1) * maxSpeed;
        }
    }
    
    // 玩家 2 控制 (方向鍵) - 只在雙人模式
    if (gameMode === 'pvp' && player2 && player2.active && player2.launched) {
        applyControl(player2, keys['ArrowUp'], keys['ArrowDown'], keys['ArrowLeft'], keys['ArrowRight'], dt, acceleration);
        
        // 限制最大速度
        const speed2 = Math.sqrt(player2.vx * player2.vx + player2.vy * player2.vy);
        if (speed2 > maxSpeed) {
            player2.vx = (player2.vx / speed2) * maxSpeed;
            player2.vy = (player2.vy / speed2) * maxSpeed;
        }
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
        
        // 檢查勝負（含同時出局與停滯判定，避免卡死）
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
        } else {
            // 停滯判定：速度 < 0.8 視為停住，持續 ~2 秒判負
            const s1 = Math.sqrt(player1.vx * player1.vx + player1.vy * player1.vy);
            const s2 = Math.sqrt(player2.vx * player2.vx + player2.vy * player2.vy);
            p1StopTimer = s1 < 0.8 ? p1StopTimer + dt : 0;
            p2StopTimer = s2 < 0.8 ? p2StopTimer + dt : 0;
            if (p1StopTimer > 120 && p2StopTimer > 120) {
                if (player1.spin > player2.spin) endRound(1);
                else if (player2.spin > player1.spin) endRound(2);
                else endRound(0);
            } else if (p1StopTimer > 120) {
                endRound(2);
            } else if (p2StopTimer > 120) {
                endRound(1);
            }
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
    showScreen(menuScreen);
});

// ==================== 啟動遊戲 ====================
showScreen(menuScreen);
requestAnimationFrame(gameLoop);

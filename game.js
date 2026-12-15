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
const WIN_SCORE = 4;
const stadiumCanvas = document.getElementById('stadium');
let stadium;
try {
    stadium = createStadium(stadiumCanvas);
} catch (error) {
    document.getElementById('menu-screen').textContent = '無法啟動 3D 畫面，請用支援 WebGL 的瀏覽器並開啟硬體加速。';
    throw error;
}
let launchStart, finishStart, pendingResult, accumulator = 0;
const powers = [75,75];
const charging = [null,null];

// ==================== 陀螺圖鑑 ====================
const { BEYBLADE_TYPES, BEYBLADE_ORDER, castAbility } = window.SimCore;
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
class Beyblade extends SimCore.SimBey {
    constructor(x, y, typeId, playerId) {
        super(x,y,typeId);
        this.playerId = playerId;
        this.typeName = this.stats.name;
        this.color = this.stats.color;
        this.rotation = 0;
        this.trail = [];
    }

    update(dt, opponent) {
        super.update(dt, opponent);
        this.rotation += dt * (0.12 + 0.35 * this.spin / this.maxSpin);
        this.trail.unshift({x:this.x-450, z:this.y-350, boost:SimCore.boosted(this)});
        if (this.trail.length > 12) this.trail.pop();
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

function checkCollision(a,b) {
    const speed = Math.hypot(a.vx-b.vx,a.vy-b.vy);
    const boosted = SimCore.boosted(a) || SimCore.boosted(b);
    if (!SimCore.collide(a,b)) return;
    const p = stadium.project({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    createCollisionBurst(p.x,p.y,speed,a,b);
    if (boosted) createFlash(p.x,p.y,60,'rgba(94,245,255,0.9)');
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
        if (!b.active || !b.launched || SimCore.locked(b)) return;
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
const meters = [document.getElementById('charge1'), document.getElementById('charge2')];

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
        const state = b.orbit ? "環盤加速" : b.dive > 0 ? "強襲" : b.pulse > 0 ? '發動！' : b.cooldown > 0 ? Math.ceil(b.cooldown / 60) + '秒' : ready ? '就緒' : '靠近';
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
    player1 = new Beyblade(240,350,pickers[0].value,1);
    player2 = new Beyblade(660,350,pickers[gameMode === 'pve' ? 0 : 1].value,2);
    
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
    charging.fill(null);
    powers[0] = 75;
    powers[1] = gameMode === 'pve' ? 78 + Math.random()*19 : 75;
    pendingResult = null;
    accumulator = 0;
    launchInstruction.textContent = gameMode === 'pve'
        ? '空白鍵蓄力 · 放開鎖定力道 · 倒數結束同步發射'
        : '玩家 1 空白鍵  /  玩家 2 Enter · 按住蓄力，放開鎖定';
    stadium.render([player1,player2],1,powers,0,performance.now());
    launchStart = performance.now();
    showScreen(launchScreen);
    hud.classList.remove('hidden');
    updateScoreDisplay();
    updateBeyLabels();
    updateSpinBars();
    updateLaunch(launchStart);
}

function updateLaunch(now) {
    const elapsed = Math.max(0,Math.min(3000,now-launchStart));
    launchTitle.textContent = Math.max(1,Math.ceil((3000-elapsed)/1000));
    meters.forEach((meter,i)=>{
        if (charging[i] !== null) {
            const phase = (launchStart+elapsed-charging[i])/700;
            powers[i] = 50 + 50*(1-Math.abs(phase%2-1));
        }
        meter.value = powers[i];
    });
    if (elapsed < 3000) return;
    player1.launch(powers[0],0);
    player2.launch(powers[1],Math.PI);
    currentState = GameState.PLAYING;
    showScreen(null);
}

function endRound({winner,points}) {
    currentState = GameState.ROUND_END;
    if (winner) scores['p'+winner] += points;
    const name = winner === 1 ? '玩家 1' : gameMode === 'pve' ? 'AI' : '玩家 2';
    const detail = winner ? name + (points === 2 ? ' 擊飛對手 +2' : ' 對手停轉 +1') : '同時出局 · 平手不計分';
    document.getElementById('round-result').textContent = detail;
    document.getElementById('finish-detail').textContent = detail;
    document.getElementById('round-score').textContent = `比分：${scores.p1} - ${scores.p2}`;
    updateScoreDisplay();
    
    // 檢查遊戲是否結束
    if (scores.p1 >= WIN_SCORE || scores.p2 >= WIN_SCORE) {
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
    roundNumberDisplay.textContent = `第 ${roundNumber} 回合 · 先得 4 分`;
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

    if (player1.active && player1.launched && !SimCore.locked(player1)) {
        applyControl(player1, keys.KeyW, keys.KeyS, keys.KeyA, keys.KeyD, dt, player1.stats.accel * PLAYER_SPEED_FACTOR);
        limitSpeed(player1, PLAYER_SPEED_FACTOR);
    }
    if (gameMode === 'pvp' && player2.active && player2.launched && !SimCore.locked(player2)) {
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

function stepBattle() {
    handlePlayerInput(1);
    if (aiController) {
        aiController.update(1);
        castAbility(player2,player1);
    }
    player1.update(1,player2);
    player2.update(1,player1);
    checkCollision(player1,player2);
    updateParticles(1);
    return SimCore.result(player1,player2);
}

function gameLoop(timestamp) {
    const elapsed = Math.max(0,timestamp-lastTime);
    lastTime = timestamp;
    const launching = currentState === GameState.LAUNCH;
    if (launching) updateLaunch(timestamp);
    if (launching || currentState === GameState.PLAYING) {
        if (!launching && !pendingResult) {
            accumulator += Math.min(8,elapsed*0.06);
            while (accumulator >= 1 && !pendingResult) {
                pendingResult = stepBattle();
                accumulator--;
                if (pendingResult) finishStart = timestamp;
            }
        }
        const lift = Math.max(0,Math.min(1,(launchStart+3250-timestamp)/250));
        const flight = pendingResult ? Math.min(1,(timestamp-finishStart)/560) : 0;
        stadium.render([player1,player2],lift,powers,flight,timestamp);
        ctx.clearRect(0,0,900,700);
        const a = {...player1,...stadium.project(player1)};
        const b = {...player2,...stadium.project(player2)};
        drawAbility(a,b);
        drawAbility(b,a);
        drawParticles();
        const shake = screenShake.t > 0 && !pendingResult ? screenShake.mag*Math.min(1,screenShake.t/6) : 0;
        stadiumCanvas.style.transform = shake ? 'translateY(' + Math.sin(timestamp)*shake + 'px)' : '';
        updateSpinBars();
        if (flight >= 1) endRound(pendingResult);
    }
    requestAnimationFrame(gameLoop);
}

// ==================== 事件處理 ====================
const GAME_KEYS = ['KeyF', 'KeyG', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
window.addEventListener('blur', () => {
    for (const code of GAME_KEYS) keys[code] = false;
    charging.fill(null);
});
document.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat || pendingResult) return;
    if (currentState === GameState.PLAYING) {
        if (e.code === 'KeyF') castAbility(player1, player2);
        if (gameMode === 'pvp' && e.code === 'KeyG') castAbility(player2, player1);
    }
    
    if (currentState === GameState.LAUNCH) {
        const i = e.code === 'Space' ? 0 : e.code === 'Enter' && gameMode === 'pvp' ? 1 : -1;
        if (i >= 0) charging[i] = performance.now();
    }
});

document.addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.code === 'Space') charging[0] = null;
    if (e.code === 'Enter') charging[1] = null;
});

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

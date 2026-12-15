# ⚔️ 戰鬥陀螺大對戰 · game-beyblade

A zero-dependency HTML5 Canvas Beyblade battle game: pick your top, nail the launch, auto-chase around the arena, and burn off your opponent's spin with collisions + ults. Best-of-3 wins.

No build step. No framework. Just open it and play.

## ✨ Features

- **2 modes:** local 2-player PvP (`👥 雙人對戰`) + vs AI (`🤖 對戰 AI`)
- **3 bey types** with distinct physics, shapes, and PNG textures (`assets/`, with procedural fallback):
  - 🔥 **烈焰攻擊型 (Attack)** — fastest, hardest hits, drains spin fast
  - 🛡️ **磐石防禦型 (Defense)** — big body, takes hits well, slow
  - 🌀 **旋風持久型 (Stamina)** — longest spin, most agile, wins by outlasting
- **3 skills per bey:** shared `💥衝撞 Charge` (4s CD) + 2 signature ults each:
  - Attack: `🌪️狂暴亂衝 Frenzy` (homing dash, 5s invuln) + `🔥烈焰群衝 Legion` (splits into 3, 6s)
  - Defense: `🧲磐石核心 Core` (teleport to center + pull, 5s invuln) + `⛰️磐石巨像 Titan` (3× size + pull, 6s)
  - Stamina: `☠️毒霧瀰漫 Poison` (arena-wide poison cloud, 5s) + `👥旋風分身 Mirror` (3 poison clones, 6s)
- **Skill-based launch:** oscillating power meter — higher energy = faster + longer spin
- **Autopilot movement:** beys auto-chase; you just time skills (great for party play)
- **Battle feel:** attacker advantage, knockback + wobble, random bounce, collision sparks, damage numbers, HUD cooldowns
- **Best-of-3:** first to 2 round wins takes the match; same beys all match
- **Balance lab included:** seeded simulator shared between game and tools (`sim-core.js`), with browser UI + Node CLI

## 🎮 Controls

Movement is automatic — focus on launch timing and skills.

| | Player 1 🔵 | Player 2 🔴 |
|---|---|---|
| Launch | `Space` | `Enter` |
| Charge (common dash) | `F` | `，` (comma) |
| Ult 1 | `G` | `．` (period) |
| Ult 2 | `H` | `／` (slash) |

In PVE mode you play Player 1, AI plays Player 2 (same physics, no cheats).

Rules in short:
- Faster bey is the attacker on collision; victim takes knockback + wobble.
- Spin (`旋轉值`) hitting 0 = eliminated. Wall hits also chip spin.
- Cooldown icons in the HUD glow when ready.

## 🚀 Quick start

Option 1 — just open it:
```bash
# clone
git clone https://github.com/demongiggle/game-beyblade.git
cd game-beyblade

# play (double-click, or serve to avoid any image/CORS quirks)
open index.html
```

Option 2 — local server (recommended):
```bash
# Python
python3 -m http.server 8000
# then visit http://localhost:8000/

# or Node
npx serve .
```

No `npm install` needed — plain `<canvas>` + vanilla JS + CSS.

## ⚖️ Balance testing

Game physics and the simulator share one source of truth (`sim-core.js` — keep `BEYBLADE_TYPES` / `SKILL_DEFS` / damage formulas in sync with `game.js`).

Browser version:
```bash
# open balance.html, set games/seed, hit 開始測試
# exports JSON / CSV, shows win-rate matrix + tuning suggestions
```

Node version (headless, seeded):
```bash
node balance.js --games 300 --seed 42
node balance.js --games 500 --seed 123 --launch-power 85 --json report.json
node balance.js --help
```

Default is 300 games per matchup (9 matchups incl. mirrors = 2700 battles). Target balance band is **45–55%** win rate — the tool warns and suggests stat tweaks outside that.

## 📁 Project structure

```
.
├── index.html      # game shell: menu / select / help / launch / HUD / round-end
├── game.js         # core engine: physics, AI, skills, rendering, input (~2.4k lines)
├── style.css       # arena + overlay + HUD styling
├── assets/         # bey PNG textures (attack / defense / stamina)
├── sim-core.js     # DOM-free simulation core (browser + Node shared)
├── balance.html    # browser balance lab UI
├── balance-ui.js   # balance lab frontend
└── balance.js      # Node balance CLI
```

Canvas is fixed at `900×700`, responsively scaled via CSS (`min(900px, 95vw)`).

## 🛠️ Tech notes

- Vanilla JS, no dependencies
- Seeded RNG (`mulberry32`) for reproducible balance runs
- PNG textures with automatic fallback to procedural drawing if assets fail to load
- AI uses the same virtual-key physics as human input (no speed/dash cheats)

## 📜 License

No license file yet — add one (e.g. MIT) if you want others to reuse this freely.

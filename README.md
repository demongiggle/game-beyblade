# ⚔️ 戰鬥陀螺大對戰 · game-beyblade

Challenge a friend or take on the AI in this fast, party-ready Beyblade battler. Pick your top, time your launch, and outspin your rival in a best-of-3 showdown.

No install. No build. Just open and play.

![HTML5](https://img.shields.io/badge/html5-canvas-orange) ![JS](https://img.shields.io/badge/vanilla-js-yellow) ![No deps](https://img.shields.io/badge/dependencies-zero-green)

## 🎮 Play it

**Try it in seconds:**

1. Clone or download this repo:
   ```bash
   git clone https://github.com/demongiggle/game-beyblade.git
   cd game-beyblade
   ```
2. Start a local server (recommended so artwork loads reliably):
   ```bash
   python3 -m http.server 8000
   ```
3. Open http://localhost:8000/ and hit **雙人對戰 (2P)** or **對戰 AI (vs AI)**.

> Tip: you can also just double-click `index.html`, but serving it is more reliable.

## 🕹️ How to play

You don't steer — your bey auto-chases. You time the launch and the skills.

**Launch:** a power bar sweeps back and forth. Release in the high-energy zone to launch faster and spin longer.

**Win a round:** smash into your opponent to drain their spin (`旋轉值`). When it hits zero, they're out. Walls hurt too, so don't get knocked around. First to **2 round wins** takes the match.

### Controls

| | Player 1 🔵 (you in solo) | Player 2 🔴 |
|---|---|---|
| Launch | `Space` | `Enter` |
| Charge dash | `F` | `，` |
| Ult 1 | `G` | `．` |
| Ult 2 | `H` | `／` |

Watch the HUD — skill icons glow when ready.

### Pick your bey

- 🔥 **烈焰攻擊型 / Attack** — Fast and brutal. Hits hardest, but burns spin quickly. Best if you love aggression.
- 🛡️ **磐石防禦型 / Defense** — Big, heavy, and hard to knock around. Slower, but forgiving. Best if you're new.
- 🌀 **旋風持久型 / Stamina** — Spins the longest and moves the sharpest. Best if you like outlasting and poisoning rivals away.

Every bey has 3 moves: a shared `💥衝撞 Charge` dash plus 2 signature ults:

- **Attack:** `🌪️狂暴亂衝` locked-on rampage + `🔥烈焰群衝` triple-split charge
- **Defense:** `🧲磐石核心` center-anchor pull + `⛰️磐石巨像` giant 3× form
- **Stamina:** `☠️毒霧瀰漫` arena poison cloud + `👥旋風分身` poison clones

Full details (in Traditional Chinese) are on the in-game **📖 操作說明** help screen.

## ✨ Why you'll like it

- 👥 Couch versus on one keyboard, or solo vs a fair AI (same physics as you — no cheats)
- ⚡ Snappy battles: knockback, wobble, sparks, damage numbers, comeback ults
- 🎨 Hand-drawn-feel PNG tops with automatic fallback if images can't load
- 📱 Responsive 900×700 arena that scales to your window

## 🛠️ For builders & tinkerers

Want to tweak balance, add a bey, or learn from the physics? You're welcome here.

```
index.html      # menus, bey select, help, HUD
game.js         # battle engine: physics, AI, skills, rendering
style.css       # arena + UI styling
assets/         # bey artwork
sim-core.js     # headless battle simulator (shared with the game)
balance.html    # visual balance lab — win-rate matrix + suggestions
balance.js      # CLI version: node balance.js --games 300 --seed 42
```

Open `balance.html` to run hundreds of simulated battles and see which bey is over- or under-powered, or run it headless:

```bash
node balance.js --games 300 --seed 42
```

## 🤝 Contributing

Issues and PRs are welcome — new beys, arenas, sound, mobile touch controls, English UI, you name it. If you run the balance lab, include the seed + games count in your PR so others can reproduce it.

## 📜 License

No license chosen yet. Until one is added, please treat this as all-rights-reserved — you're free to play and look around, but ask before reusing the code or art.

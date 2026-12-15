# ⚔️ 戰鬥陀螺大對戰 · game-beyblade

Challenge a friend or take on the AI in this fast, party-ready Beyblade battler. Time your launch, and outspin your rival in a best-of-3 showdown.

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

Time your launch, then steer your top. Release the movement keys to coast.

**Launch:** a power bar sweeps back and forth. Release in the high-energy zone to launch faster and spin longer.

**Win a round:** smash into your opponent to drain their spin (`旋轉值`). When it hits zero, they're out. Walls hurt too, so don't get knocked around. First to **2 round wins** takes the match.

### Controls

| | Player 1 🔵 (you in solo) | Player 2 🔴 |
|---|---|---|
| Move | `W A S D` | `↑ ← ↓ →` |
| Ability (in range) | `F` | `G` |
| Launch | `Space` | `Enter` |

Start with 星環 (Nova). Every two completed best-of-three matches unlock a stronger top, win or lose. The 15th unlocks after 28 matches. Both players share the browser collection. AI mirrors player one. In local versus, each player activates their own ability. Press the ability key when the HUD turns green. Higher tiers deal more damage over a wider range and recharge faster.

Full details (in Traditional Chinese) are on the in-game **📖 操作說明** help screen.

## ✨ Why you'll like it

- 👥 Couch versus on one keyboard, or solo vs a fair AI (same physics as you — no cheats)
- ⚡ Snappy battles: knockback, wobble, sparks
- 🎨 Rotating tops drawn directly on the canvas
- 📱 Responsive 900×700 arena that scales to your window

## 🛠️ For builders & tinkerers

Want to tweak balance, add a bey, or learn from the physics? You're welcome here.

```
index.html      # menus, help, HUD
game.js         # battle engine: physics, AI, rendering
style.css       # arena + UI styling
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

MIT — you're free to play, fork, and reuse. See [LICENSE](LICENSE) for details.

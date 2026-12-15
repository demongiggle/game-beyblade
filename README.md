# ⚔️ 戰鬥陀螺大對戰 · game-beyblade

Challenge a friend or take on the AI in this fast, party-ready Beyblade battler. Time your launch, and outspin your rival in a race to four points.

Open in a WebGL-enabled browser. Three.js is bundled locally, so no installation or build is required.

![HTML5](https://img.shields.io/badge/html5-canvas-orange) ![JS](https://img.shields.io/badge/vanilla-js-yellow) ![WebGL](https://img.shields.io/badge/Three.js-r160-blue)

![Opposing launchers](docs/launch.jpg)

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

During the shared 3–2–1 countdown, hold your launch key and release to lock in power. Both tops drop together. Without input you launch at 75% power.

Score **2 points** by knocking your opponent over the rim, or **1 point** when they stop spinning first. Simultaneous eliminations score zero. First to **4 points** wins.

Ride the bank for one accelerating lap and a fast dive to the center. A boosted hit deals 85% more impact damage. Only a collision can knock a top out.

### Controls

| | Player 1 🔵 (you in solo) | Player 2 🔴 |
|---|---|---|
| Move | `W A S D` | `↑ ← ↓ →` |
| Ability (in range) | `F` | `G` |
| Launch | `Space` | `Enter` |

Start with 星環 (Nova). Every two completed matches unlock a stronger top, win or lose. The 15th unlocks after 28 matches. Both players share the browser collection. AI mirrors player one. In local versus, each player activates their own ability. Press the ability key when the HUD turns green. Higher tiers deal more damage over a wider range and recharge faster.

Full details (in Traditional Chinese) are on the in-game **📖 操作說明** help screen.

## ✨ Why you'll like it

- 👥 Couch versus on one keyboard, or solo vs a fair AI (same physics as you — no cheats)
- ⚡ Snappy battles: knockback, wobble, sparks
- 🎨 3D tops, opposed launchers and a curved stadium
- 📱 Responsive 900×700 arena that scales to your window

![Ability in play](docs/battle.jpg)

## 🛠️ For builders & tinkerers

Want to tweak balance, add a bey, or learn from the physics? You're welcome here.

```
index.html      # menus, help, HUD
game.js         # controls, scoring, effects and AI
stadium.js      # WebGL stadium, launchers and tops
style.css       # arena + UI styling
sim-core.js     # headless battle simulator (shared with the game)
balance.html    # visual balance lab — win-rate matrix + suggestions
balance.js      # CLI version: node balance.js --games 300 --seed 42
```

Run `node battle.test.js` for focused checks of banked movement, impact damage, scoring and abilities.

Open `balance.html` to run hundreds of simulated battles and see which bey is over- or under-powered, or run it headless:

```bash
node balance.js --games 300 --seed 42
```

## 🤝 Contributing

Issues and PRs are welcome — new beys, arenas, sound, mobile touch controls, English UI, you name it. If you run the balance lab, include the seed + games count in your PR so others can reproduce it.

## 📜 License

Three.js r160 is distributed under its [MIT license](vendor/LICENSE).

MIT — you're free to play, fork, and reuse. See [LICENSE](LICENSE) for details.

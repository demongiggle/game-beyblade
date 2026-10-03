#!/usr/bin/env node
// ==================== 陀螺平衡測試（Node 版） ====================
// 用法：
//   node balance.js [--games 300] [--seed 42] [--launch-power 85] [--max-frames 3600] [--json report.json] [--no-suggest]
// 預設每對戰組合 300 場（含鏡像內戰共 9 宮格，2700 場）。
// 只輸出報告與改值建議，不修改任何遊戲檔案。

const SimCore = require('./sim-core.js');

function parseArgs(argv) {
    const o = { games: 300, seed: 42, launchPower: 85, maxFrames: 3600, json: null, suggest: true };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--games' && i + 1 < argv.length) o.games = Math.max(1, parseInt(argv[++i], 10) || 300);
        else if (a === '--seed' && i + 1 < argv.length) o.seed = parseInt(argv[++i], 10) || 0;
        else if (a === '--launch-power' && i + 1 < argv.length) o.launchPower = Math.max(0, Math.min(100, parseFloat(argv[++i])));
        else if (a === '--max-frames' && i + 1 < argv.length) o.maxFrames = Math.max(60, parseInt(argv[++i], 10) || 3600);
        else if (a === '--json' && i + 1 < argv.length) o.json = argv[++i];
        else if (a === '--no-suggest') o.suggest = false;
        else if (a === '--help' || a === '-h') {
            console.log('用法：node balance.js [--games 300] [--seed 42] [--launch-power 85] [--max-frames 3600] [--json report.json] [--no-suggest]');
            process.exit(0);
        }
    }
    return o;
}

function bar(rate) {
    // 簡易熱力條：勝率高→偏紅（A 優勢）
    const n = Math.round(rate / 10);
    return '█'.repeat(n) + '░'.repeat(10 - n);
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    console.log(`陀螺平衡測試：每組合 ${opts.games} 場，seed=${opts.seed}，launchPower=${opts.launchPower}`);
    const t0 = Date.now();
    const report = SimCore.runMatrix({
        games: opts.games, seed: opts.seed,
        launchPower: opts.launchPower, maxFrames: opts.maxFrames
    });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const order = SimCore.BEYBLADE_ORDER;
    const nameOf = (t) => SimCore.BEYBLADE_TYPES[t].name;

    console.log(`\n完成 ${order.length * order.length * opts.games} 場，共耗時 ${secs}s`);
    console.log('\n== 勝率矩陣（列＝先攻方 A，欄＝後攻方 B；數字＝A 勝率%） ==');
    const head = 'A \\ B'.padEnd(14) + order.map((t) => nameOf(t).padEnd(14)).join('');
    console.log(head);
    order.forEach((ta) => {
        let row = nameOf(ta).padEnd(14);
        order.forEach((tb) => {
            const p = report.pairs.find((x) => x.a === ta && x.b === tb);
            const r = (p.winsA / p.games * 100).toFixed(1) + '%';
            row += `${bar(p.winsA / p.games * 100)} ${r}`.padEnd(14);
        });
        console.log(row);
    });

    console.log('\n== 總勝率 / 平均傷害 / 平均時長 / 平均施放 ==');
    report.summary.forEach((s) => {
        console.log(`${s.name}：勝率 ${s.winRate.toFixed(1)}%（${s.wins}/${s.games}）｜均傷 ${s.avgDamage.toFixed(1)}｜均時 ${(s.avgFrames / 60).toFixed(1)}s｜均放 [${s.avgCasts.map((c) => c.toFixed(2)).join(', ')}]`);
    });

    if (report.warnings.length) {
        console.log('\n== 告警 ==');
        report.warnings.forEach((w) => console.log(`[${w.level}] ${w.msg}`));
    } else {
        console.log('\n無告警：全部落在 45–55% 平衡帶內。');
    }

    if (opts.suggest) {
        if (report.suggestions.length) {
            console.log('\n== 自動改值建議（僅建議，需手動套用後重跑驗證） ==');
            report.suggestions.forEach((s) => {
                console.log(`\n${s.name}（勝率 ${s.winRate.toFixed(1)}% → ${s.action}）：`);
                s.changes.forEach((c) => console.log(`  - ${c}`));
                console.log(`  ※ ${s.note}`);
            });
        } else {
            console.log('\n不需改值建議。');
        }
    }

    if (opts.json) {
        const fs = require('fs');
        fs.writeFileSync(opts.json, JSON.stringify({
            options: opts,
            pairs: report.pairs, summary: report.summary,
            warnings: report.warnings, suggestions: report.suggestions
        }, null, 2), 'utf-8');
        console.log(`\n報告已寫入 ${opts.json}`);
    }
}

main();

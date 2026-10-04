// ==================== 平衡測試瀏覽器 UI ====================
// 與 Node 版 balance.js 共用 sim-core.js；分批執行避免凍結畫面。
(function () {
    'use strict';

    let lastReport = null;
    let running = false;

    function el(id) { return document.getElementById(id); }

    function cellClass(rate) {
        if (rate >= 60) return 'cell-hot';
        if (rate >= 55) return 'cell-warm';
        if (rate >= 45) return 'cell-ok';
        return 'cell-cold';
    }

    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderReport(report) {
        const order = SimCore.BEYBLADE_ORDER;
        const nameOf = (t) => SimCore.BEYBLADE_TYPES[t].name;
        let html = '<h2>勝率矩陣（列＝A，欄＝B；數字＝A 勝率%）</h2>';
        html += '<table class="balance-table"><tr><th>A \\ B</th>' +
            order.map((t) => `<th>${esc(nameOf(t))}</th>`).join('') + '</tr>';
        order.forEach((ta) => {
            html += `<tr><th>${esc(nameOf(ta))}</th>`;
            order.forEach((tb) => {
                const p = report.pairs.find((x) => x.a === ta && x.b === tb);
                const rate = p.games ? (p.winsA / p.games * 100) : 0;
                html += `<td class="${cellClass(rate)}">${rate.toFixed(1)}%<br><small>${p.winsA}/${p.games}</small></td>`;
            });
            html += '</tr>';
        });
        html += '</table>';

        html += '<h2>總勝率 / 均傷 / 均時 / 均施放</h2>';
        html += '<table class="balance-table"><tr><th>陀螺</th><th>總勝率</th><th>均傷</th><th>均時(s)</th><th>均施放 [1/2/3]</th></tr>';
        report.summary.forEach((s) => {
            html += `<tr><td>${esc(s.name)}</td><td>${s.winRate.toFixed(1)}% (${s.wins}/${s.games})</td>` +
                `<td>${s.avgDamage.toFixed(1)}</td><td>${(s.avgFrames / 60).toFixed(1)}</td>` +
                `<td>${s.avgCasts.map((c) => c.toFixed(2)).join(' / ')}</td></tr>`;
        });
        html += '</table>';

        html += '<h2>告警（&gt;55% 偏強、&gt;60% 過強、內戰偏離 50% 提醒）</h2>';
        if (report.warnings.length) {
            html += '<ul>' + report.warnings.map((w) => {
                const cls = w.level === 'OP' ? 'warn-op' : (w.level === 'WARN' ? 'warn-warn' : (w.level === 'WEAK' ? 'warn-weak' : 'warn-noise'));
                return `<li class="${cls}">[${esc(w.level)}] ${esc(w.msg)}</li>`;
            }).join('') + '</ul>';
        } else {
            html += '<p>無告警：全部落在 45–55% 平衡帶內。</p>';
        }

        html += '<h2>自動改值建議（僅建議，需手動套用後重跑驗證）</h2>';
        if (report.suggestions.length) {
            report.suggestions.forEach((s) => {
                html += `<div class="suggest-box"><strong>${esc(s.name)}</strong>（勝率 ${s.winRate.toFixed(1)}% → ${esc(s.action)}）<ul>` +
                    s.changes.map((c) => `<li>${esc(c)}</li>`).join('') +
                    `</ul><small>※ ${esc(s.note)}</small></div>`;
            });
        } else {
            html += '<p>不需改值建議。</p>';
        }
        el('balance-results').innerHTML = html;
    }

    function download(filename, text, mime) {
        const blob = new Blob([text], { type: mime || 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }

    function toCSV(report) {
        const rows = ['pair_a,pair_b,games,winsA,winsB,draws,winRateA,avgFrames,damageA,damageB'];
        report.pairs.forEach((p) => {
            const rate = p.games ? (p.winsA / p.games * 100).toFixed(2) : '0';
            const avgF = p.games ? (p.frames / p.games).toFixed(1) : '0';
            const dA = p.games ? (p.damageA / p.games).toFixed(2) : '0';
            const dB = p.games ? (p.damageB / p.games).toFixed(2) : '0';
            rows.push(`${p.a},${p.b},${p.games},${p.winsA},${p.winsB},${p.draws},${rate},${avgF},${dA},${dB}`);
        });
        return rows.join('\n');
    }

    async function run() {
        if (running) return;
        if (!window.SimCore) {
            el('balance-status').textContent = '載入 sim-core.js 失敗';
            return;
        }
        running = true;
        const games = Math.max(1, Math.min(2000, parseInt(el('input-games').value, 10) || 100));
        const seed = parseInt(el('input-seed').value, 10) || 0;
        const order = SimCore.BEYBLADE_ORDER;
        const total = order.length * order.length * games;
        let done = 0;
        const pairs = [];
        el('balance-results').innerHTML = '';
        el('balance-export').classList.add('hidden');

        for (const ta of order) {
            for (const tb of order) {
                const st = {
                    a: ta, b: tb, games: games,
                    winsA: 0, winsB: 0, draws: 0,
                    frames: 0, damageA: 0, damageB: 0,
                    castsA: [0, 0, 0], castsB: [0, 0, 0]
                };
                for (let g = 0; g < games; g++) {
                    const r = SimCore.runBattle(ta, tb, {
                        seed: seed + g * 7919 + ta.length * 131 + tb.length * 17,
                        launchPower: 85, maxFrames: 3600
                    });
                    if (r.winner === 1) st.winsA++;
                    else if (r.winner === 2) st.winsB++;
                    else st.draws++;
                    st.frames += r.frames;
                    st.damageA += r.damageA; st.damageB += r.damageB;
                    for (let i = 0; i < 3; i++) { st.castsA[i] += (r.castsA[i] || 0); st.castsB[i] += (r.castsB[i] || 0); }
                    done++;
                    if (done % 20 === 0) {
                        const pct = (done / total * 100);
                        el('balance-progress-fill').style.width = pct.toFixed(1) + '%';
                        el('balance-status').textContent = `執行中：${done}/${total}（${pct.toFixed(0)}%）… ${ta} vs ${tb}`;
                        await new Promise((res) => setTimeout(res, 0));
                    }
                }
                pairs.push(st);
            }
        }
        lastReport = SimCore.buildReport(pairs);
        renderReport(lastReport);
        el('balance-progress-fill').style.width = '100%';
        el('balance-status').textContent = `完成：共 ${total} 場`;
        el('balance-export').classList.remove('hidden');
        running = false;
    }

    document.addEventListener('DOMContentLoaded', () => {
        el('btn-run-balance').addEventListener('click', (e) => { e.currentTarget.blur(); run(); });
        el('btn-export-json').addEventListener('click', (e) => {
            e.currentTarget.blur();
            if (lastReport) download('balance-report.json', JSON.stringify(lastReport, null, 2));
        });
        el('btn-export-csv').addEventListener('click', (e) => {
            e.currentTarget.blur();
            if (lastReport) download('balance-report.csv', toCSV(lastReport), 'text/csv');
        });
    });
})();

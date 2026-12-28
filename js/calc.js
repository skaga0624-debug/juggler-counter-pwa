(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory(require("./specs.js"));
  } else {
    root.JugglerCalc = factory(root.JugglerSpecs);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Specs) {
  "use strict";

  function createEmptyUnit(overrides) {
    const o = overrides || {};
    const startG = Number(o.startG) || 0;
    const startHamariG = Number(o.startHamariG) || 0;
    const currentG = o.currentG !== undefined ? Number(o.currentG) || 0 : startG;
    return {
      id: o.id || "u_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
      hall: o.hall || "BDH",
      hallCustom: o.hallCustom || "",
      unitNo: o.unitNo || "",
      machineId: o.machineId || "my_vi",
      startG,
      startHamariG,
      startBb: Number(o.startBb) || 0,
      startRb: Number(o.startRb) || 0,
      currentG,
      lastBonusTotalG: o.lastBonusTotalG !== undefined ? Number(o.lastBonusTotalG) || 0 : currentG,
      currentHamariG: o.currentHamariG !== undefined ? Number(o.currentHamariG) || 0 : startHamariG,
      firstBonusDone: Boolean(o.firstBonusDone),
      budo: Number(o.budo) || 0,
      cherry: Number(o.cherry) || 0,
      piero: Number(o.piero) || 0,
      bell: Number(o.bell) || 0,
      soloBb: Number(o.soloBb) || 0,
      chBb: Number(o.chBb) || 0,
      rareBb: Number(o.rareBb) || 0,
      soloRb: Number(o.soloRb) || 0,
      chRb: Number(o.chRb) || 0,
      investYen: Number(o.investYen) || 0,
      investMedals: Number(o.investMedals) || 0,
      currentMedals: o.currentMedals !== undefined ? o.currentMedals : "",
      bonusHistory: [],
      budoMilestones: [],
      undoStack: [],
      showPieroBell: false,
      showMinorCherry: false,
      memo: "",
    };
  }

  function getLocalDateStr(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function createEmptySession(dateStr) {
    const d = dateStr || getLocalDateStr();
    return {
      date: d,
      rateId: "46_50",
      lendPer1k: 46,
      exchPer1k: 50,
      investMode: "cash", // "cash" | "medal"
      medalStep: 46, // 46 | 50
      wakeLockOn: true,
      landscapeSwap: false,
      activeUnitIndex: 0,
      units: [createEmptyUnit()],
    };
  }

  function deleteUnit(session, index) {
    if (!session || !Array.isArray(session.units) || session.units.length <= 1) {
      return { ok: false, reason: "最後の1台は削除できません。初期化は設定のリセットを使ってください。" };
    }
    const idx = Number(index);
    if (Number.isNaN(idx) || idx < 0 || idx >= session.units.length) {
      return { ok: false, reason: "無効な台インデックスです。" };
    }
    const removed = session.units.splice(idx, 1)[0];
    session.activeUnitIndex = Math.min(idx, session.units.length - 1);
    return { ok: true, removed, activeUnitIndex: session.activeUnitIndex };
  }

  function getPersonalG(u) {
    return Math.max(0, (Number(u.currentG) || 0) - (Number(u.startG) || 0));
  }

  function getCounts(u) {
    const myBb = (u.soloBb || 0) + (u.chBb || 0) + (u.rareBb || 0);
    const myRb = (u.soloRb || 0) + (u.chRb || 0);
    const totalBb = (Number(u.startBb) || 0) + myBb;
    const totalRb = (Number(u.startRb) || 0) + myRb;
    return {
      myBb,
      myRb,
      myTotal: myBb + myRb,
      totalBb,
      totalRb,
      grandTotal: totalBb + totalRb,
    };
  }

  function formatDenom(g, count, digits) {
    const dg = digits == null ? 1 : digits;
    if (!g || g <= 0 || !count || count <= 0) return "-";
    return "1/" + (g / count).toFixed(dg);
  }

  function calcFinance(u, session) {
    const lend = Number(session.lendPer1k) || 46;
    const exch = Number(session.exchPer1k) || 50;
    const yen = Number(u.investYen) || 0;
    const medalsIn = Number(u.investMedals) || 0;
    const totalInMedals = Math.round((yen / 1000) * lend) + medalsIn;
    const hasOut = u.currentMedals !== "" && u.currentMedals !== null && u.currentMedals !== undefined;
    const outMedals = hasOut ? Math.max(0, Number(u.currentMedals) || 0) : null;
    const investYenEq = yen + Math.round((medalsIn / exch) * 1000);

    if (!hasOut) {
      return {
        totalInMedals,
        outMedals: null,
        diffMedals: null,
        balanceYen: -investYenEq,
        investYenEq,
        returnYen: null,
      };
    }
    const diffMedals = outMedals - totalInMedals;
    const returnYen = Math.round((outMedals / exch) * 1000);
    const balanceYen = returnYen - investYenEq;
    return {
      totalInMedals,
      outMedals,
      diffMedals,
      balanceYen,
      investYenEq,
      returnYen,
    };
  }

  function calcReverseBudo(u, session) {
    const spec = Specs.getMachineById(u.machineId);
    const pg = getPersonalG(u);
    const fin = calcFinance(u, session);
    if (pg < 100 || fin.diffMedals === null) return null;
    const c = getCounts(u);
    const inCoins = pg * Specs.META.inPerG;
    const repCoins = (pg / Specs.META.repDenom) * Specs.META.repPay;
    const chCoins = (pg / spec.chDenom) * spec.chPay;
    const bbCoins = c.myBb * spec.bbNet;
    const rbCoins = c.myRb * spec.rbNet;
    const budoCoins = fin.diffMedals + inCoins - bbCoins - rbCoins - repCoins - chCoins;
    if (budoCoins <= 0) return null;
    return pg / (budoCoins / Specs.META.budoPay);
  }

  function binomLogLik(k, n, p) {
    if (n <= 0) return 0;
    const pc = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
    const kk = Math.min(Math.max(k, 0), n);
    return kk * Math.log(pc) + (n - kk) * Math.log(1 - pc);
  }

  // Bayesian setting estimation (mode: "combined" | "personal")
  function estimateSettings(u, mode) {
    const estMode = mode || "combined";
    const spec = Specs.getMachineById(u.machineId);
    const pg = getPersonalG(u);
    const tg = Math.max(0, Number(u.currentG) || 0);
    const c = getCounts(u);

    const logPosts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) {
      let ll = 0;
      if (estMode === "personal") {
        if (pg > 0) {
          ll += binomLogLik(c.myBb, pg, 1 / spec.bb[i]);
          ll += binomLogLik(u.soloRb || 0, pg, 1 / spec.soloRb[i]);
          ll += binomLogLik(u.chRb || 0, pg, 1 / spec.chRb[i]);
        }
      } else {
        // Combined: pre-play BB/RB uses total denominators; personal part uses solo/ch RB split
        const preG = Math.max(0, Number(u.startG) || 0);
        if (preG > 0) {
          ll += binomLogLik(Number(u.startBb) || 0, preG, 1 / spec.bb[i]);
          ll += binomLogLik(Number(u.startRb) || 0, preG, 1 / spec.rb[i]);
        }
        if (pg > 0) {
          ll += binomLogLik(c.myBb, pg, 1 / spec.bb[i]);
          ll += binomLogLik(u.soloRb || 0, pg, 1 / spec.soloRb[i]);
          ll += binomLogLik(u.chRb || 0, pg, 1 / spec.chRb[i]);
        }
      }
      // Personal grape count
      if (pg > 0 && (u.budo || 0) > 0) {
        ll += spec.budoWeight * binomLogLik(u.budo, pg, 1 / spec.budo[i]);
      }
      // Personal non-overlapping cherry (only if machine has setting diff)
      if (spec.nonOverlapCherry && pg > 0 && (u.cherry || 0) > 0) {
        ll += 0.5 * binomLogLik(u.cherry, pg, 1 / spec.nonOverlapCherry[i]);
      }
      logPosts[i] = ll;
    }

    const maxL = Math.max.apply(null, logPosts);
    const exps = logPosts.map((x) => Math.exp(x - maxL));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    const probs = exps.map((x) => (x / sum) * 100);
    const bestIdx = probs.reduce((bi, p, i) => (p > probs[bi] ? i : bi), 0);
    return {
      probs, // length 6, percent sum=100
      bestSetting: bestIdx + 1,
      highProb: probs[4] + probs[5],
      mode: estMode,
      baseG: estMode === "personal" ? pg : tg,
    };
  }

  function pushUndo(u, entry) {
    if (!u.undoStack) u.undoStack = [];
    u.undoStack.push(entry);
    if (u.undoStack.length > 200) {
      u.undoStack.shift();
    }
  }

  function detectGrapeMilestone(before, after) {
    if (Math.floor(after / 100) > Math.floor(before / 100)) {
      return {
        milestone: Math.floor(after / 100) * 100,
        grapeCount: after,
      };
    }
    return null;
  }

  function applyCounter(u, field, delta) {
    ensureUnitDefaults(u);
    const d = delta == null ? 1 : delta;
    const before = Number(u[field]) || 0;
    const after = Math.max(0, before + d);
    u[field] = after;
    pushUndo(u, { type: "counter", field, delta: d, addedMilestone: false });
    return u;
  }

  function recordGrapeMilestone(u, milestone, grapeCount, inputHamariG) {
    ensureUnitDefaults(u);
    const prevCurrentG = Number(u.currentG) || 0;
    const prevCurrentHamariG = Number(u.currentHamariG) || 0;
    const hasG = inputHamariG !== null && inputHamariG !== undefined && inputHamariG !== "" && !Number.isNaN(Number(inputHamariG));
    if (hasG) {
      setCurrentHamariG(u, Math.max(0, Number(inputHamariG)));
    }
    const pg = getPersonalG(u);
    const tg = Number(u.currentG) || 0;
    const entry = {
      milestone,
      grapeCount,
      currentGames: Number(u.currentHamariG) || 0,
      personalGames: pg,
      totalGames: tg,
      grapeRate: pg > 0 ? formatDenom(pg, grapeCount, 2) : "-",
      timestamp: Date.now(),
    };
    u.budoMilestones.push(entry);

    // Attach to the immediately preceding budo counter undo entry so 1 Undo reverts both
    const top = u.undoStack && u.undoStack.length ? u.undoStack[u.undoStack.length - 1] : null;
    if (top && top.type === "counter" && top.field === "budo") {
      top.addedMilestone = true;
      top.prevCurrentG = prevCurrentG;
      top.prevCurrentHamariG = prevCurrentHamariG;
    } else {
      pushUndo(u, {
        type: "milestone",
        prevCurrentG,
        prevCurrentHamariG,
      });
    }
    return entry;
  }

  function applyInvestCash(u, yen) {
    u.investYen = Math.max(0, (Number(u.investYen) || 0) + yen);
    pushUndo(u, { type: "investYen", delta: yen });
    return u;
  }

  function applyInvestMedal(u, medals) {
    u.investMedals = Math.max(0, (Number(u.investMedals) || 0) + medals);
    pushUndo(u, { type: "investMedals", delta: medals });
    return u;
  }

  function ensureUnitDefaults(u) {
    if (!Array.isArray(u.bonusHistory)) u.bonusHistory = [];
    if (!Array.isArray(u.budoMilestones)) u.budoMilestones = [];
    if (!Array.isArray(u.undoStack)) u.undoStack = [];
    if (u.budo === undefined || u.budo === null || Number.isNaN(Number(u.budo))) u.budo = 0;
    if (u.cherry === undefined || u.cherry === null || Number.isNaN(Number(u.cherry))) u.cherry = 0;
    if (u.startHamariG === undefined) u.startHamariG = 0;
    if (u.lastBonusTotalG === undefined) u.lastBonusTotalG = Number(u.currentG) || Number(u.startG) || 0;
    if (u.currentHamariG === undefined) u.currentHamariG = 0;
    if (u.firstBonusDone === undefined) {
      const c = getCounts(u);
      u.firstBonusDone = c.myTotal > 0;
    }
    return u;
  }

  function syncTotalGFromHamari(u) {
    ensureUnitDefaults(u);
    const base = Number(u.lastBonusTotalG) || 0;
    const h = Math.max(0, Number(u.currentHamariG) || 0);
    const offset = !u.firstBonusDone ? Math.max(0, Number(u.startHamariG) || 0) : 0;
    const added = Math.max(0, h - offset);
    u.currentG = base + added;
    return u.currentG;
  }

  function setCurrentHamariG(u, hamariG) {
    ensureUnitDefaults(u);
    u.currentHamariG = Math.max(0, Number(hamariG) || 0);
    return syncTotalGFromHamari(u);
  }

  function setDirectTotalG(u, totalG) {
    ensureUnitDefaults(u);
    const tg = Math.max(0, Number(totalG) || 0);
    // Keep lastBonusTotalG anchored to the previous bonus (or startG before first bonus)
    // so the next bonus hamariG does NOT double-add onto a manually corrected total G.
    u.currentG = tg;
    const base = Number(u.lastBonusTotalG) || 0;
    if (tg >= base) {
      u.currentHamariG = u.firstBonusDone ? tg - base : (tg - base) + Math.max(0, Number(u.startHamariG) || 0);
    } else {
      // User corrected totalG below previous anchor (e.g., typo recovery on startG/totalG)
      u.lastBonusTotalG = tg;
      u.currentHamariG = 0;
    }
    return tg;
  }

  // kind: "soloBb" | "chBb" | "rareBb" | "soloRb" | "chRb"
  // hamariG: data-lamp current games since last bonus (optional; null/"" skips G update)
  function applyBonus(u, kind, hamariG) {
    ensureUnitDefaults(u);
    const prevCurrentG = Number(u.currentG) || 0;
    const prevLastBonusTotalG = Number(u.lastBonusTotalG) || 0;
    const prevCurrentHamariG = Number(u.currentHamariG) || 0;
    const prevFirstBonusDone = Boolean(u.firstBonusDone);

    const parsedG = hamariG !== null && hamariG !== undefined && hamariG !== "" ? Number(hamariG) : null;
    const hasG = parsedG !== null && !Number.isNaN(parsedG) && parsedG >= 0;

    u[kind] = (Number(u[kind]) || 0) + 1;
    let histEntry = null;
    if (hasG) {
      const startOffset = !prevFirstBonusDone ? Math.max(0, Number(u.startHamariG) || 0) : 0;
      const addedG = Math.max(0, parsedG - startOffset);
      const newTotalG = prevLastBonusTotalG + addedG;
      u.lastBonusTotalG = newTotalG;
      u.currentG = newTotalG;
      u.currentHamariG = 0;
      u.firstBonusDone = true;
      histEntry = {
        kind,
        totalG: newTotalG,
        gap: parsedG,
        addedG,
        ts: Date.now(),
      };
      u.bonusHistory.push(histEntry);
    }
    pushUndo(u, {
      type: "bonus",
      kind,
      prevCurrentG,
      prevLastBonusTotalG,
      prevCurrentHamariG,
      prevFirstBonusDone,
      addedHistory: Boolean(histEntry),
    });
    return { unit: u, histEntry };
  }

  function undoLast(u) {
    if (!u.undoStack || u.undoStack.length === 0) return null;
    const last = u.undoStack.pop();
    if (last.type === "counter") {
      u[last.field] = Math.max(0, (Number(u[last.field]) || 0) - last.delta);
      if (last.addedMilestone && Array.isArray(u.budoMilestones) && u.budoMilestones.length) {
        u.budoMilestones.pop();
      }
      if (last.prevCurrentG !== undefined) u.currentG = last.prevCurrentG;
      if (last.prevCurrentHamariG !== undefined) u.currentHamariG = last.prevCurrentHamariG;
    } else if (last.type === "milestone") {
      if (Array.isArray(u.budoMilestones) && u.budoMilestones.length) {
        u.budoMilestones.pop();
      }
      if (last.prevCurrentG !== undefined) u.currentG = last.prevCurrentG;
      if (last.prevCurrentHamariG !== undefined) u.currentHamariG = last.prevCurrentHamariG;
    } else if (last.type === "investYen") {
      u.investYen = Math.max(0, (Number(u.investYen) || 0) - last.delta);
    } else if (last.type === "investMedals") {
      u.investMedals = Math.max(0, (Number(u.investMedals) || 0) - last.delta);
    } else if (last.type === "bonus") {
      u[last.kind] = Math.max(0, (Number(u[last.kind]) || 0) - 1);
      if (last.addedHistory && u.bonusHistory && u.bonusHistory.length) {
        u.bonusHistory.pop();
      }
      u.currentG = last.prevCurrentG;
      if (last.prevLastBonusTotalG !== undefined) u.lastBonusTotalG = last.prevLastBonusTotalG;
      if (last.prevCurrentHamariG !== undefined) u.currentHamariG = last.prevCurrentHamariG;
      if (last.prevFirstBonusDone !== undefined) u.firstBonusDone = last.prevFirstBonusDone;
    }
    return last;
  }

  function calcSessionTotals(session) {
    let totalInYenEq = 0;
    let totalBalanceYen = 0;
    let totalDiffMedals = 0;
    let allClosed = true;
    session.units.forEach((u) => {
      const f = calcFinance(u, session);
      totalInYenEq += f.investYenEq;
      totalBalanceYen += f.balanceYen;
      if (f.diffMedals !== null) {
        totalDiffMedals += f.diffMedals;
      } else {
        allClosed = false;
      }
    });
    return { totalInYenEq, totalBalanceYen, totalDiffMedals, allClosed };
  }

  const BONUS_LABELS = {
    soloBb: "単独BB",
    chBb: "チェBB",
    rareBb: "レアBB",
    soloRb: "単独RB",
    chRb: "チェRB",
  };

  function formatMidSessionCopy(u, session) {
    const spec = Specs.getMachineById(u.machineId);
    const pg = getPersonalG(u);
    const tg = Number(u.currentG) || 0;
    const c = getCounts(u);
    const fin = calcFinance(u, session);
    const est = estimateSettings(u, "combined");
    const revBudo = calcReverseBudo(u, session);
    const hall = u.hall === "その他" && u.hallCustom ? u.hallCustom : u.hall;
    const probLine = est.probs.map((p, i) => `S${i + 1}:${p.toFixed(1)}%`).join(" ");
    const recentHist = (u.bonusHistory || [])
      .slice(-8)
      .map((h) => `${h.totalG}G(+${h.gap}) ${BONUS_LABELS[h.kind] || h.kind}`)
      .join(" / ");

    const lines = [
      `【ジャグラー途中相談 ${session.date || getLocalDateStr()}】`,
      `ホール: ${hall} / 台番: ${u.unitNo || "未入力"} / 機種: ${spec.name}`,
      `総G: ${tg}G (開始 ${u.startG}G / 個人 ${pg}G)`,
      `全体: BB${c.totalBb}(${formatDenom(tg, c.totalBb)}) RB${c.totalRb}(${formatDenom(tg, c.totalRb)}) 合算${formatDenom(tg, c.grandTotal)}`,
      `個人: BB${c.myBb}(${formatDenom(pg, c.myBb)}) [単独${u.soloBb}(${formatDenom(pg, u.soloBb)})/チェ${u.chBb}(${formatDenom(pg, u.chBb)})/レア${u.rareBb}(${formatDenom(pg, u.rareBb)})]`,
      `個人RB: ${c.myRb}(${formatDenom(pg, c.myRb)}) [単独${u.soloRb}(${formatDenom(pg, u.soloRb)})/チェ${u.chRb}(${formatDenom(pg, u.chRb)})]`,
      `小役: ぶどう${u.budo}(${formatDenom(pg, u.budo, 2)}) / 非重複チェ${u.cherry}(${formatDenom(pg, u.cherry, 2)})`,
      `投資: 現金${u.investYen.toLocaleString()}円 / 貯メダル${u.investMedals}枚 (総投入${fin.totalInMedals}枚)`,
      fin.outMedals !== null
        ? `持玉: ${fin.outMedals}枚 / 差枚: ${fin.diffMedals >= 0 ? "+" : ""}${fin.diffMedals}枚 / 収支: ${fin.balanceYen >= 0 ? "+" : ""}${fin.balanceYen.toLocaleString()}円`
        : "持玉: 未入力",
      revBudo ? `逆算ぶどう参考: 1/${revBudo.toFixed(2)}` : null,
      `推定設定: ${probLine} (最有力: 設定${est.bestSetting} / 5・6合算 ${est.highProb.toFixed(1)}%)`,
      recentHist ? `直近履歴: ${recentHist}` : null,
      u.memo ? `メモ: ${u.memo}` : null,
      "→ 押し引きと設定見立てを相談したいです。",
    ].filter(Boolean);
    return lines.join("\n");
  }

  function formatEndSessionCopy(session) {
    const totals = calcSessionTotals(session);
    const lines = [
      `【ジャグラー稼働終了ログ ${session.date || getLocalDateStr()}】`,
      `交換率設定: ${session.lendPer1k}枚貸 / ${session.exchPer1k}枚交換`,
      `トータル: 投資換算 ${totals.totalInYenEq.toLocaleString()}円 / 収支 ${totals.totalBalanceYen >= 0 ? "+" : ""}${totals.totalBalanceYen.toLocaleString()}円 / 差枚 ${totals.totalDiffMedals >= 0 ? "+" : ""}${totals.totalDiffMedals}枚`,
      "",
    ];
    session.units.forEach((u, idx) => {
      const spec = Specs.getMachineById(u.machineId);
      const pg = getPersonalG(u);
      const c = getCounts(u);
      const fin = calcFinance(u, session);
      const est = estimateSettings(u, "combined");
      const hall = u.hall === "その他" && u.hallCustom ? u.hallCustom : u.hall;
      lines.push(
        `■ ${idx + 1}台目: ${hall} ${u.unitNo || "-"}番台 ${spec.name}`,
        `  個人${pg}G (総${u.currentG}G) / BB${c.myBb}(単${u.soloBb}/チェ${u.chBb}) RB${c.myRb}(単${u.soloRb}/チェ${u.chRb}) / ぶどう${formatDenom(pg, u.budo, 2)}`,
        `  投資${fin.investYenEq.toLocaleString()}円 / 回収${fin.outMedals !== null ? fin.outMedals + "枚" : "未入力"} / 収支${fin.balanceYen >= 0 ? "+" : ""}${fin.balanceYen.toLocaleString()}円 / 最有力:設定${est.bestSetting}(5・6:${est.highProb.toFixed(1)}%)`
      );
    });
    return lines.join("\n");
  }

  return {
    getLocalDateStr,
    createEmptyUnit,
    createEmptySession,
    deleteUnit,
    ensureUnitDefaults,
    syncTotalGFromHamari,
    setCurrentHamariG,
    setDirectTotalG,
    getPersonalG,
    getCounts,
    formatDenom,
    calcFinance,
    calcReverseBudo,
    estimateSettings,
    detectGrapeMilestone,
    applyCounter,
    recordGrapeMilestone,
    applyInvestCash,
    applyInvestMedal,
    applyBonus,
    undoLast,
    calcSessionTotals,
    formatMidSessionCopy,
    formatEndSessionCopy,
    BONUS_LABELS,
  };
});

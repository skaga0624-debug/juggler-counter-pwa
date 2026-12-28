(function () {
  "use strict";

  const Specs = window.JugglerSpecs;
  const Calc = window.JugglerCalc;
  const STORAGE_KEY = "juggler_counter_pwa_v1";
  const APP_VERSION = "v8";

  let session = loadSession();
  let estMode = "combined"; // "combined" | "personal"
  let pendingBonusKind = null;
  let pendingGrapeMilestone = null;
  let numpadBuf = "";
  let wakeLockObj = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.units) && parsed.units.length > 0) {
          if (parsed.wakeLockOn === undefined) parsed.wakeLockOn = true;
          if (parsed.lendPer1k === undefined) parsed.lendPer1k = 46;
          if (parsed.exchPer1k === undefined) parsed.exchPer1k = 50;
          if (parsed.rateId === undefined) parsed.rateId = "46_50";
          parsed.date = Calc.getLocalDateStr();
          return parsed;
        }
      }
    } catch (_) {
      // ignore corrupted storage
    }
    return Calc.createEmptySession();
  }

  function saveSession() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch (_) {
      // ignore storage quota errors
    }
  }

  function curUnit() {
    const idx = Math.min(Math.max(0, session.activeUnitIndex || 0), session.units.length - 1);
    session.activeUnitIndex = idx;
    return session.units[idx];
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 1800);
  }

  function flashEl(el, cls) {
    if (!el) return;
    const targetCls = cls || "flash";
    el.classList.remove("flash", "flash-budo", "flash-cherry", "flash-minor", "flash-bonus");
    void el.offsetWidth;
    el.classList.add(targetCls);
  }

  async function copyText(text, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showToast(label + "をコピーしました");
    } catch (_) {
      showToast("コピーに失敗しました");
    }
  }

  async function acquireWakeLock(silent) {
    if (!("wakeLock" in navigator) || wakeLockObj) return false;
    try {
      wakeLockObj = await navigator.wakeLock.request("screen");
      wakeLockObj.addEventListener("release", () => {
        wakeLockObj = null;
        updateWakeLockBtn();
      });
      updateWakeLockBtn();
      if (!silent) showToast("スリープ防止 ON");
      return true;
    } catch (_) {
      updateWakeLockBtn();
      return false;
    }
  }

  async function toggleWakeLock() {
    if (!("wakeLock" in navigator)) {
      showToast("このブラウザはスリープ防止非対応です");
      return;
    }
    try {
      if (wakeLockObj || session.wakeLockOn) {
        if (wakeLockObj) {
          await wakeLockObj.release();
          wakeLockObj = null;
        }
        session.wakeLockOn = false;
        showToast("スリープ防止 OFF");
      } else {
        session.wakeLockOn = true;
        const ok = await acquireWakeLock(false);
        if (!ok) showToast("スリープ防止の取得待機中（画面操作で有効化）");
      }
      saveSession();
      updateWakeLockBtn();
    } catch (_) {
      showToast("スリープ防止の切替に失敗しました");
    }
  }

  function updateWakeLockBtn() {
    $("wakelock-btn").classList.toggle("on", Boolean(wakeLockObj) || Boolean(session.wakeLockOn));
  }

  function initWakeLockAuto() {
    if (session.wakeLockOn) {
      acquireWakeLock(true);
    }
    const onFirstInteract = () => {
      if (session.wakeLockOn && !wakeLockObj) {
        acquireWakeLock(true);
      }
    };
    document.addEventListener("pointerdown", onFirstInteract, { passive: true });
    document.addEventListener("touchstart", onFirstInteract, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && session.wakeLockOn && !wakeLockObj) {
        acquireWakeLock(true);
      }
    });
  }

  function initSelects() {
    $("hall-select").innerHTML = Specs.HALL_PRESETS.map(
      (h) => `<option value="${h}">${h}</option>`
    ).join("");
    $("machine-select").innerHTML = Specs.MACHINES.map(
      (m) => `<option value="${m.id}">${m.name}</option>`
    ).join("");
    $("rate-select").innerHTML = Specs.RATE_PRESETS.map(
      (r) => `<option value="${r.id}">${r.label}</option>`
    ).join("");
  }

  function renderTabs() {
    const tabs = session.units
      .map((u, idx) => {
        const spec = Specs.getMachineById(u.machineId);
        const cls = idx === session.activeUnitIndex ? "tab-btn active" : "tab-btn";
        return `<button class="${cls}" type="button" data-tab-idx="${idx}">${idx + 1}台目 ${spec.shortName}</button>`;
      })
      .join("");
    $("unit-tabs").innerHTML = tabs + `<button id="add-unit-btn" class="tab-btn add" type="button">＋台移動</button>`;
    $("unit-tabs").querySelectorAll("[data-tab-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        session.activeUnitIndex = Number(btn.dataset.tabIdx);
        saveSession();
        renderAll();
      });
    });
    $("add-unit-btn").addEventListener("click", () => {
      const prev = curUnit();
      const next = Calc.createEmptyUnit({ hall: prev.hall, hallCustom: prev.hallCustom });
      session.units.push(next);
      session.activeUnitIndex = session.units.length - 1;
      saveSession();
      renderAll();
      showToast(`${session.units.length}台目を追加しました`);
    });
  }

  function renderInvestButtons() {
    const isCash = session.investMode === "cash";
    $("inv-cash-btn").classList.toggle("active", isCash);
    $("inv-medal-btn").classList.toggle("active", !isCash);
    if (isCash) {
      $("inv-buttons").innerHTML = `
        <button class="inv-btn" type="button" data-cash="1000">+1k</button>
        <button class="inv-btn" type="button" data-cash="5000">+5k</button>
        <button class="inv-btn" type="button" data-cash="10000">+10k</button>
      `;
      $("inv-buttons").querySelectorAll("[data-cash]").forEach((b) => {
        b.addEventListener("click", () => {
          Calc.applyInvestCash(curUnit(), Number(b.dataset.cash));
          saveSession();
          flashEl(b);
          renderAll();
        });
      });
    } else {
      const step = session.medalStep || 46;
      $("inv-buttons").innerHTML = `
        <button class="inv-btn" type="button" data-medal="${step}">+${step}枚</button>
        <button class="inv-btn" type="button" data-medal="${step * 5}">+${step * 5}枚</button>
        <button class="inv-btn" type="button" id="toggle-medal-step">単位:${step}</button>
      `;
      $("inv-buttons").querySelectorAll("[data-medal]").forEach((b) => {
        b.addEventListener("click", () => {
          Calc.applyInvestMedal(curUnit(), Number(b.dataset.medal));
          saveSession();
          flashEl(b);
          renderAll();
        });
      });
      $("toggle-medal-step").addEventListener("click", () => {
        session.medalStep = session.medalStep === 46 ? 50 : 46;
        saveSession();
        renderInvestButtons();
      });
    }
  }

  function renderAll() {
    const u = Calc.ensureUnitDefaults(curUnit());
    const spec = Specs.getMachineById(u.machineId);
    const pg = Calc.getPersonalG(u);
    const tg = Number(u.currentG) || 0;
    const c = Calc.getCounts(u);
    const fin = Calc.calcFinance(u, session);
    const revBudo = Calc.calcReverseBudo(u, session);
    const est = Calc.estimateSettings(u, estMode);
    const totals = Calc.calcSessionTotals(session);

    renderTabs();
    renderInvestButtons();

    // Form values
    $("hall-select").value = u.hall;
    $("hall-custom-wrap").classList.toggle("hidden", u.hall !== "その他");
    $("hall-custom-input").value = u.hallCustom || "";
    $("unit-no-input").value = u.unitNo || "";
    $("machine-select").value = u.machineId;
    $("start-g-input").value = u.startG || 0;
    $("start-hamari-input").value = u.startHamariG || 0;
    $("current-hamari-input").value = u.currentHamariG || 0;
    $("current-g-input").value = u.currentG || 0;
    $("start-bb-input").value = u.startBb || 0;
    $("start-rb-input").value = u.startRb || 0;
    $("out-medals-input").value = u.currentMedals === "" ? "" : u.currentMedals;
    $("setup-summary").textContent = `${u.hall} ${u.unitNo ? u.unitNo + "番台 " : ""}${spec.shortName}（総${tg}G / 個人${pg}G）`;

    // Stats
    $("st-personal-g").textContent = `${pg}G`;
    $("st-comb").textContent = Calc.formatDenom(tg, c.grandTotal);
    $("st-bb").textContent = `${c.myBb}回`;
    $("st-bb-rate").textContent = Calc.formatDenom(pg, c.myBb, 1);
    $("st-rb").textContent = `${c.myRb}回`;
    $("st-rb-rate").textContent = Calc.formatDenom(pg, c.myRb, 1);
    $("st-budo").textContent = Calc.formatDenom(pg, u.budo, 2);
    $("st-budo-cnt").textContent = `${u.budo}回`;
    $("st-cherry").textContent = Calc.formatDenom(pg, u.cherry, 2);
    $("st-cherry-cnt").textContent = `${u.cherry}回`;
    $("split-probs").innerHTML = [
      ["単独BB", u.soloBb || 0, "bb"],
      ["チェBB", u.chBb || 0, "bb"],
      ["レアBB", u.rareBb || 0, "bb"],
      ["単独RB", u.soloRb || 0, "rb"],
      ["チェRB", u.chRb || 0, "rb"],
    ].map(([lbl, cnt, cls]) =>
      `<div class="sp-cell ${cls}"><span class="sp-lbl">${lbl}</span><strong>${cnt}</strong><span>${Calc.formatDenom(pg, cnt, 1)}</span></div>`
    ).join("");
    $("mr-note").textContent = spec.note ? `※ ${spec.note}` : "";
    $("mr-note").classList.toggle("hidden", !spec.note);

    // Thumb dock counters
    ["soloBb", "chBb", "soloRb", "chRb", "rareBb"].forEach((k) => {
      $("cnt-" + k).textContent = String(u[k] || 0);
    });
    $("budo-btn-sub").textContent = `${u.budo}回 / ${Calc.formatDenom(pg, u.budo, 2)}`;
    $("cherry-btn-sub").textContent = `${u.cherry}回 (${Calc.formatDenom(pg, u.cherry, 1)})`;
    $("cherry-btn").classList.toggle("prominent", Boolean(spec.bigCherryProminent));
    $("toggle-piero-bell").checked = Boolean(u.showPieroBell);
    $("minor-row").classList.toggle("hidden", !u.showPieroBell);
    $("cnt-piero").textContent = String(u.piero || 0);
    $("cnt-bell").textContent = String(u.bell || 0);

    // Estimation bars
    $("est-combined-btn").classList.toggle("active", estMode === "combined");
    $("est-personal-btn").classList.toggle("active", estMode === "personal");
    $("est-head").textContent = `最有力: 設定${est.bestSetting}（設定5・6合算 ${est.highProb.toFixed(1)}%） / 基準 ${est.baseG}G`;
    $("est-bars").innerHTML = est.probs
      .map((p, i) => {
        const cls = i >= 4 ? "bar-fill high" : "bar-fill";
        return `<div class="est-row"><span>S${i + 1}</span><div class="bar-bg"><div class="${cls}" style="width:${p.toFixed(1)}%"></div></div><span>${p.toFixed(1)}%</span></div>`;
      })
      .join("");
    $("est-split-note").textContent =
      `個人内訳: 単独BB ${u.soloBb || 0}(${Calc.formatDenom(pg, u.soloBb, 1)}) / チェBB ${u.chBb || 0}(${Calc.formatDenom(pg, u.chBb, 1)}) / レアBB ${u.rareBb || 0}(${Calc.formatDenom(pg, u.rareBb, 1)})｜単独RB ${u.soloRb || 0}(${Calc.formatDenom(pg, u.soloRb, 1)}) / チェRB ${u.chRb || 0}(${Calc.formatDenom(pg, u.chRb, 1)})`;

    // Finance
    $("fin-in").textContent = `投入: ${fin.investYenEq.toLocaleString()}円 (${fin.totalInMedals}枚)`;
    const balCls = fin.balanceYen >= 0 ? "pos" : "neg";
    const diffTxt = fin.diffMedals !== null ? ` (${fin.diffMedals >= 0 ? "+" : ""}${fin.diffMedals}枚)` : "";
    $("fin-balance").innerHTML = `収支: <span class="${balCls}">${fin.balanceYen >= 0 ? "+" : ""}${fin.balanceYen.toLocaleString()}円</span>${diffTxt}`;
    $("fin-rev-budo").textContent = revBudo ? `逆算ぶどう参考: 1/${revBudo.toFixed(2)}` : "逆算ぶどう参考: -";
    $("session-total-bar").innerHTML = `本日トータル(${session.units.length}台): 投資 ${totals.totalInYenEq.toLocaleString()}円 / 収支 <span class="${totals.totalBalanceYen >= 0 ? "pos" : "neg"}">${totals.totalBalanceYen >= 0 ? "+" : ""}${totals.totalBalanceYen.toLocaleString()}円</span>`;

    // Combined bonus + grape milestone history (newest first)
    const mergedHist = [
      ...(u.bonusHistory || []).map((h) => ({
        kind: "bonus",
        ts: h.ts || 0,
        html: `<span>${h.totalG}G (+${h.gap})</span><strong>${Calc.BONUS_LABELS[h.kind] || h.kind}</strong>`,
        cls: "",
      })),
      ...(u.budoMilestones || []).map((m) => ({
        kind: "milestone",
        ts: m.timestamp || 0,
        html: `<span>🍇 ぶどう${m.milestone}回（${m.grapeCount}回）</span><strong>個人${m.personalGames}G (${m.grapeRate})</strong>`,
        cls: "hist-milestone",
      })),
    ]
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 14);
    $("bonus-history").innerHTML = mergedHist.length
      ? mergedHist.map((item) => `<li class="${item.cls}">${item.html}</li>`).join("")
      : `<li class="muted"><span>まだ履歴がありません</span></li>`;

    // Delete unit button guard
    const canDelete = session.units.length > 1;
    $("delete-unit-btn").disabled = !canDelete;
    $("delete-unit-hint").textContent = canDelete
      ? `現在 ${session.units.length}台登録中`
      : "最後の1台は削除できません（初期化は設定のリセット）";

    // Landscape swap class
    document.body.classList.toggle("landscape-swap", Boolean(session.landscapeSwap));
    $("landscape-swap-chk").checked = Boolean(session.landscapeSwap);

    // Inline spec accordion (table + DMM link only)
    renderSpecAccordion(spec);

    // Settings inputs
    $("rate-select").value = session.rateId || "46_50";
    $("lend-input").value = session.lendPer1k;
    $("exch-input").value = session.exchPer1k;
    $("memo-input").value = u.memo || "";
    updateWakeLockBtn();
  }

  function renderSpecAccordion(spec) {
    $("spec-accordion-summary").textContent = `📊 ${spec.name} 設定差`;
    const hasChDiff = Boolean(spec.nonOverlapCherry);
    const head = `<thead><tr><th>設定</th><th>BIG</th><th>REG</th><th>合算</th><th>単独RB</th><th>チェRB</th><th>ぶどう</th><th class="${hasChDiff ? "hl-cherry" : ""}">非重複チェ</th><th>機械割</th></tr></thead>`;
    const rows = [0, 1, 2, 3, 4, 5].map((i) => {
      const comb = 1 / (1 / spec.bb[i] + 1 / spec.rb[i]);
      const chTxt = hasChDiff ? `1/${spec.nonOverlapCherry[i].toFixed(1)}` : "-";
      const rowCls = i >= 4 ? "hl-high" : "";
      return `<tr class="${rowCls}"><td><b>設定${i + 1}</b></td><td>1/${spec.bb[i].toFixed(1)}</td><td>1/${spec.rb[i].toFixed(1)}</td><td>1/${comb.toFixed(1)}</td><td>1/${spec.soloRb[i].toFixed(1)}</td><td>1/${spec.chRb[i].toFixed(1)}</td><td>1/${spec.budo[i].toFixed(2)}</td><td class="${hasChDiff ? "hl-cherry" : ""}">${chTxt}</td><td>${spec.payout[i].toFixed(1)}%</td></tr>`;
    }).join("");
    $("spec-table").innerHTML = head + `<tbody>${rows}</tbody>`;
    $("spec-detail-link").href = spec.detailUrl || "#";
  }

  function openBonusModal(kind) {
    pendingBonusKind = kind;
    const u = Calc.ensureUnitDefaults(curUnit());
    numpadBuf = u.currentHamariG > 0 ? String(u.currentHamariG) : "";
    $("bonus-modal-title").textContent = `${Calc.BONUS_LABELS[kind]} 入力`;
    $("numpad-display").textContent = numpadBuf ? `${numpadBuf}G` : "-";
    $("bonus-modal").classList.remove("hidden");
  }

  function closeBonusModal() {
    pendingBonusKind = null;
    numpadBuf = "";
    $("bonus-modal").classList.add("hidden");
  }

  function openGrapeModal(milestone, grapeCount) {
    pendingGrapeMilestone = { milestone, grapeCount };
    const u = Calc.ensureUnitDefaults(curUnit());
    $("grape-modal-title").textContent = `🍇 ぶどう${milestone}回突破（${grapeCount}回）`;
    $("grape-hamari-input").value = u.currentHamariG > 0 ? String(u.currentHamariG) : "";
    $("grape-modal").classList.remove("hidden");
  }

  function closeGrapeModal() {
    pendingGrapeMilestone = null;
    $("grape-modal").classList.add("hidden");
  }

  function bindEvents() {
    function handleBudoAdd(delta, el, toastMsg) {
      const u = Calc.ensureUnitDefaults(curUnit());
      const before = Number(u.budo) || 0;
      Calc.applyCounter(u, "budo", delta);
      const after = Number(u.budo) || 0;
      saveSession();
      flashEl(el, "flash-budo");
      const ms = Calc.detectGrapeMilestone(before, after);
      if (ms) {
        renderAll();
        openGrapeModal(ms.milestone, ms.grapeCount);
        return;
      }
      if (toastMsg) showToast(toastMsg);
      renderAll();
    }

    $("budo-btn").addEventListener("click", () => handleBudoAdd(1, $("budo-btn"), null));
    $("budo-10-btn").addEventListener("click", () => handleBudoAdd(10, $("budo-10-btn"), "ぶどう +10"));
    $("grape-ok-btn").addEventListener("click", () => {
      if (!pendingGrapeMilestone) return;
      const val = $("grape-hamari-input").value.trim();
      const entry = Calc.recordGrapeMilestone(
        curUnit(),
        pendingGrapeMilestone.milestone,
        pendingGrapeMilestone.grapeCount,
        val === "" ? null : val
      );
      saveSession();
      closeGrapeModal();
      renderAll();
      showToast(`🍇 ${entry.milestone}回を記録 (${entry.grapeRate})`);
    });
    $("grape-skip-btn").addEventListener("click", () => {
      if (!pendingGrapeMilestone) return;
      const entry = Calc.recordGrapeMilestone(
        curUnit(),
        pendingGrapeMilestone.milestone,
        pendingGrapeMilestone.grapeCount,
        null
      );
      saveSession();
      closeGrapeModal();
      renderAll();
      showToast(`🍇 ${entry.milestone}回を記録しました`);
    });
    $("cherry-btn").addEventListener("click", () => {
      Calc.applyCounter(curUnit(), "cherry", 1);
      saveSession();
      flashEl($("cherry-btn"), "flash-cherry");
      renderAll();
    });
    document.querySelectorAll("[data-counter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        Calc.applyCounter(curUnit(), btn.dataset.counter, 1);
        saveSession();
        flashEl(btn, "flash-minor");
        renderAll();
      });
    });
    $("undo-btn").addEventListener("click", () => {
      const undone = Calc.undoLast(curUnit());
      if (undone) {
        saveSession();
        showToast("1つ戻しました");
        renderAll();
      } else {
        showToast("戻す操作がありません");
      }
    });

    document.querySelectorAll("[data-bonus]").forEach((btn) => {
      btn.addEventListener("click", () => openBonusModal(btn.dataset.bonus));
    });

    document.querySelectorAll("[data-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.key;
        if (k === "clear") numpadBuf = "";
        else if (k === "back") numpadBuf = numpadBuf.slice(0, -1);
        else if (numpadBuf.length < 5) numpadBuf += k;
        $("numpad-display").textContent = numpadBuf ? `${numpadBuf}G` : "-";
      });
    });
    $("modal-ok-btn").addEventListener("click", () => {
      if (!pendingBonusKind) return;
      Calc.applyBonus(curUnit(), pendingBonusKind, numpadBuf || null);
      saveSession();
      closeBonusModal();
      renderAll();
    });
    $("modal-skip-btn").addEventListener("click", () => {
      if (!pendingBonusKind) return;
      Calc.applyBonus(curUnit(), pendingBonusKind, null);
      saveSession();
      closeBonusModal();
      renderAll();
    });
    $("modal-cancel-btn").addEventListener("click", closeBonusModal);

    // Basic fields
    $("hall-select").addEventListener("change", (e) => {
      curUnit().hall = e.target.value;
      saveSession();
      renderAll();
    });
    $("hall-custom-input").addEventListener("input", (e) => {
      curUnit().hallCustom = e.target.value;
      saveSession();
    });
    $("unit-no-input").addEventListener("input", (e) => {
      curUnit().unitNo = e.target.value;
      saveSession();
      $("setup-summary").textContent = `${curUnit().hall} ${curUnit().unitNo ? curUnit().unitNo + "番台 " : ""}${Specs.getMachineById(curUnit().machineId).shortName}`;
    });
    $("machine-select").addEventListener("change", (e) => {
      curUnit().machineId = e.target.value;
      saveSession();
      renderAll();
    });
    $("start-g-input").addEventListener("change", (e) => {
      const u = Calc.ensureUnitDefaults(curUnit());
      const v = Math.max(0, Number(e.target.value) || 0);
      u.startG = v;
      if (!u.firstBonusDone) {
        u.lastBonusTotalG = v;
        Calc.syncTotalGFromHamari(u);
      }
      saveSession();
      renderAll();
    });
    $("start-hamari-input").addEventListener("change", (e) => {
      const u = Calc.ensureUnitDefaults(curUnit());
      u.startHamariG = Math.max(0, Number(e.target.value) || 0);
      if (!u.firstBonusDone) {
        u.currentHamariG = Math.max(u.currentHamariG, u.startHamariG);
        Calc.syncTotalGFromHamari(u);
      }
      saveSession();
      renderAll();
    });
    $("current-hamari-input").addEventListener("change", (e) => {
      Calc.setCurrentHamariG(curUnit(), e.target.value);
      saveSession();
      renderAll();
    });
    $("current-g-input").addEventListener("change", (e) => {
      Calc.setDirectTotalG(curUnit(), e.target.value);
      saveSession();
      renderAll();
    });
    ["start-bb-input", "start-rb-input"].forEach((id) => {
      const map = { "start-bb-input": "startBb", "start-rb-input": "startRb" };
      $(id).addEventListener("change", (e) => {
        curUnit()[map[id]] = Math.max(0, Number(e.target.value) || 0);
        saveSession();
        renderAll();
      });
    });
    $("out-medals-input").addEventListener("input", (e) => {
      curUnit().currentMedals = e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0);
      saveSession();
      renderAll();
    });
    $("toggle-piero-bell").addEventListener("change", (e) => {
      curUnit().showPieroBell = e.target.checked;
      saveSession();
      renderAll();
    });

    $("est-combined-btn").addEventListener("click", () => { estMode = "combined"; renderAll(); });
    $("est-personal-btn").addEventListener("click", () => { estMode = "personal"; renderAll(); });
    $("inv-cash-btn").addEventListener("click", () => { session.investMode = "cash"; saveSession(); renderInvestButtons(); });
    $("inv-medal-btn").addEventListener("click", () => { session.investMode = "medal"; saveSession(); renderInvestButtons(); });

    const doCopyMid = () => {
      session.date = Calc.getLocalDateStr();
      saveSession();
      copyText(Calc.formatMidSessionCopy(curUnit(), session), "途中相談テキスト");
    };
    const doCopyEnd = () => {
      session.date = Calc.getLocalDateStr();
      saveSession();
      copyText(Calc.formatEndSessionCopy(session), "終了ログ");
    };
    $("copy-mid-btn").addEventListener("click", doCopyMid);
    $("copy-end-btn").addEventListener("click", doCopyEnd);
    $("dock-copy-mid-btn").addEventListener("click", doCopyMid);
    $("dock-copy-end-btn").addEventListener("click", doCopyEnd);
    $("wakelock-btn").addEventListener("click", toggleWakeLock);

    // Delete current unit tab
    $("delete-unit-btn").addEventListener("click", () => {
      if (session.units.length <= 1) {
        showToast("最後の1台は削除できません");
        return;
      }
      const idx = session.activeUnitIndex;
      const spec = Specs.getMachineById(curUnit().machineId);
      if (!confirm(`${idx + 1}台目（${spec.shortName}）を削除しますか？`)) return;
      const res = Calc.deleteUnit(session, idx);
      if (res.ok) {
        saveSession();
        renderAll();
        showToast(`${idx + 1}台目を削除しました`);
      } else {
        showToast(res.reason);
      }
    });

    // Landscape swap toggle
    $("landscape-swap-chk").addEventListener("change", (e) => {
      session.landscapeSwap = e.target.checked;
      saveSession();
      renderAll();
    });

    // Settings modal
    $("settings-btn").addEventListener("click", () => $("settings-modal").classList.remove("hidden"));
    $("settings-close-btn").addEventListener("click", () => $("settings-modal").classList.add("hidden"));
    $("rate-select").addEventListener("change", (e) => {
      const rp = Specs.RATE_PRESETS.find((r) => r.id === e.target.value);
      if (rp) {
        session.rateId = rp.id;
        session.lendPer1k = rp.lendPer1k;
        session.exchPer1k = rp.exchPer1k;
        saveSession();
        renderAll();
      }
    });
    $("lend-input").addEventListener("change", (e) => {
      session.lendPer1k = Math.max(1, Number(e.target.value) || 46);
      saveSession();
      renderAll();
    });
    $("exch-input").addEventListener("change", (e) => {
      session.exchPer1k = Math.max(1, Number(e.target.value) || 50);
      saveSession();
      renderAll();
    });
    $("memo-input").addEventListener("input", (e) => {
      curUnit().memo = e.target.value;
      saveSession();
    });
    $("export-json-btn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `juggler-session-${session.date}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast("JSONを書き出しました");
    });
    $("app-version-label").textContent = `App ${APP_VERSION}`;
    $("force-update-btn").addEventListener("click", async () => {
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
        showToast("キャッシュを削除し再読み込みします");
        setTimeout(() => window.location.reload(), 250);
      } catch (_) {
        window.location.reload();
      }
    });
    $("reset-day-btn").addEventListener("click", () => {
      if (!confirm("本日の全データをリセットしますか？")) return;
      session = Calc.createEmptySession();
      saveSession();
      $("settings-modal").classList.add("hidden");
      renderAll();
      showToast("データをリセットしました");
    });
  }

  function registerSW() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => {
          if (reg && reg.update) reg.update().catch(() => {});
        })
        .catch(() => {});
    }
  }

  initSelects();
  bindEvents();
  renderAll();
  initWakeLockAuto();
  registerSW();
})();

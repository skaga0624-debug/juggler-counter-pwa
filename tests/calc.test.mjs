import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const Specs = require("../js/specs.js");
const Calc = require("../js/calc.js");

test("9 machines are loaded with Garizo confirmed BB payouts", () => {
  assert.equal(Specs.MACHINES.length, 9);
  const neo = Specs.getMachineById("neo_aim");
  assert.equal(neo.bbNet, 252);
  const my6 = Specs.getMachineById("my_vi");
  assert.equal(my6.bbNet, 240);
  assert.equal(my6.bigCherryProminent, true);
  const mr = Specs.getMachineById("mr_jug");
  assert.equal(mr.chPay, 4);
  assert.equal(mr.chDenom, 37.24);
});

test("budo +1 and +10 counters and Undo stack work safely", () => {
  const u = Calc.createEmptyUnit();
  Calc.applyCounter(u, "budo", 1);
  Calc.applyCounter(u, "budo", 10);
  assert.equal(u.budo, 11);

  Calc.undoLast(u); // undo +10
  assert.equal(u.budo, 1);

  Calc.undoLast(u); // undo +1
  assert.equal(u.budo, 0);
});

test("bonus hamari G auto-calculates total G from morning start and Undo restores it", () => {
  const u = Calc.createEmptyUnit({ startG: 0, startHamariG: 0 });
  const r1 = Calc.applyBonus(u, "soloBb", 150);
  assert.equal(u.currentG, 150);
  assert.equal(u.lastBonusTotalG, 150);
  assert.equal(r1.histEntry.gap, 150);

  const r2 = Calc.applyBonus(u, "chRb", 85);
  assert.equal(u.currentG, 235);
  assert.equal(u.lastBonusTotalG, 235);
  assert.equal(r2.histEntry.gap, 85);

  Calc.setCurrentHamariG(u, 100);
  assert.equal(u.currentG, 335);
  assert.equal(Calc.getPersonalG(u), 335);

  // Undo second bonus restores totalG to 150
  Calc.undoLast(u);
  assert.equal(u.chRb, 0);
  assert.equal(u.currentG, 150);
  assert.equal(u.lastBonusTotalG, 150);
  assert.equal(u.bonusHistory.length, 1);

  // Skip G input keeps currentG unchanged
  Calc.applyBonus(u, "rareBb", null);
  assert.equal(u.rareBb, 1);
  assert.equal(u.currentG, 150);
  assert.equal(u.bonusHistory.length, 1);
});

test("atozumo (startG + startHamariG) calculates personal G and total G accurately", () => {
  const u = Calc.createEmptyUnit({ startG: 2000, startHamariG: 120, startBb: 8, startRb: 6 });
  assert.equal(Calc.getPersonalG(u), 0);

  // Current lamp hamari 200 -> played 80G
  Calc.setCurrentHamariG(u, 200);
  assert.equal(u.currentG, 2080);
  assert.equal(Calc.getPersonalG(u), 80);

  // First bonus at 250G -> adds 250 - 120 = 130G
  Calc.applyBonus(u, "soloRb", 250);
  assert.equal(u.currentG, 2130);
  assert.equal(u.lastBonusTotalG, 2130);
  assert.equal(u.currentHamariG, 0);
  assert.equal(Calc.getPersonalG(u), 130);

  // Second bonus at 100G -> adds full 100G
  Calc.applyBonus(u, "chBb", 100);
  assert.equal(u.currentG, 2230);
  assert.equal(Calc.getPersonalG(u), 230);

  // Undo back before 2nd bonus, then before 1st bonus
  Calc.undoLast(u);
  assert.equal(u.currentG, 2130);
  assert.equal(u.firstBonusDone, true);

  Calc.undoLast(u);
  assert.equal(u.currentG, 2080);
  assert.equal(u.firstBonusDone, false);
  assert.equal(u.currentHamariG, 200);
});

test("finance calculation handles cash, medals, and exchange rates", () => {
  const s = Calc.createEmptySession("2026-12-27");
  s.lendPer1k = 46;
  s.exchPer1k = 50;
  const u = s.units[0];
  Calc.applyInvestCash(u, 10000);
  Calc.applyInvestMedal(u, 46);
  u.currentMedals = 1000;
  const fin = Calc.calcFinance(u, s);
  assert.equal(fin.totalInMedals, 506);
  assert.equal(fin.diffMedals, 494);
  assert.equal(fin.returnYen, 20000);
  assert.equal(fin.investYenEq, 10920);
  assert.equal(fin.balanceYen, 9080);
});

test("Bayesian estimation responds to high-setting RB and grape rates", () => {
  const uHigh = Calc.createEmptyUnit({
    machineId: "my_vi",
    startG: 0,
    currentG: 6000,
    soloRb: 18,
    chRb: 8,
    soloBb: 18,
    chBb: 8,
    budo: 1060,
  });
  const estH = Calc.estimateSettings(uHigh, "combined");
  assert.ok(estH.bestSetting >= 5, `expected >=5, got ${estH.bestSetting}`);
  assert.ok(estH.highProb > 50, `expected >50%, got ${estH.highProb}`);

  const uLow = Calc.createEmptyUnit({
    machineId: "my_vi",
    startG: 0,
    currentG: 6000,
    soloRb: 9,
    chRb: 4,
    soloBb: 14,
    chBb: 6,
    budo: 1005,
  });
  const estL = Calc.estimateSettings(uLow, "combined");
  assert.ok(estL.bestSetting <= 3, `expected <=3, got ${estL.bestSetting}`);
});

test("mid-session copy includes split BB/RB probabilities and reverse grape", () => {
  const s = Calc.createEmptySession("2026-12-27");
  const u = s.units[0];
  u.hall = "BDH";
  u.unitNo = "738";
  u.machineId = "my_vi";
  u.currentG = 3000;
  u.budo = 520;
  u.soloBb = 10;
  u.chBb = 3;
  u.rareBb = 1;
  u.soloRb = 8;
  u.chRb = 3;
  u.investYen = 5000;
  u.currentMedals = 650;

  const mid = Calc.formatMidSessionCopy(u, s);
  assert.match(mid, /単独10\(1\/300\.0\)/);
  assert.match(mid, /チェ3\(1\/1000\.0\)/);
  assert.match(mid, /レア1\(1\/3000\.0\)/);
  assert.match(mid, /単独8\(1\/375\.0\)/);
  assert.match(mid, /逆算ぶどう参考/);
});

test("deleteUnit removes unit, shifts active index, guards last unit, and recalculates totals", () => {
  const s = Calc.createEmptySession("2026-12-27");
  s.units[0].investYen = 5000;
  s.units.push(Calc.createEmptyUnit({ investYen: 3000, machineId: "neo_aim" }));
  s.units.push(Calc.createEmptyUnit({ investYen: 2000, machineId: "gogo_3" }));
  s.activeUnitIndex = 2;

  assert.equal(Calc.calcSessionTotals(s).totalInYenEq, 10000);

  const r1 = Calc.deleteUnit(s, 2);
  assert.equal(r1.ok, true);
  assert.equal(s.units.length, 2);
  assert.equal(s.activeUnitIndex, 1);
  assert.equal(Calc.calcSessionTotals(s).totalInYenEq, 8000);

  const r2 = Calc.deleteUnit(s, 0);
  assert.equal(r2.ok, true);
  assert.equal(s.units.length, 1);
  assert.equal(s.activeUnitIndex, 0);
  assert.equal(s.units[0].machineId, "neo_aim");
  assert.equal(Calc.calcSessionTotals(s).totalInYenEq, 3000);

  const rLast = Calc.deleteUnit(s, 0);
  assert.equal(rLast.ok, false);
  assert.equal(s.units.length, 1);
});

test("all 9 machines have verified DMM detailUrl, 6 payout values, and tips", () => {
  const expected = {
    my_vi: "https://p-town.dmm.com/machines/5054",
    my_v: "https://p-town.dmm.com/machines/4029",
    neo_aim: "https://p-town.dmm.com/machines/4801",
    funky_2: "https://p-town.dmm.com/machines/3961",
    happy_v3: "https://p-town.dmm.com/machines/4230",
    gogo_3: "https://p-town.dmm.com/machines/4375",
    girls_ss: "https://p-town.dmm.com/machines/4540",
    mr_jug: "https://p-town.dmm.com/machines/4588",
    ultra_miracle: "https://p-town.dmm.com/machines/4683",
  };
  for (const m of Specs.MACHINES) {
    assert.equal(m.detailUrl, expected[m.id], `mismatch for ${m.id}`);
    assert.equal(m.payout.length, 6);
    assert.equal(m.bb.length, 6);
    assert.equal(m.rb.length, 6);
    assert.equal(m.budo.length, 6);
    assert.ok(m.tips && m.tips.length >= 20);
  }
});

test("budo milestones detect 100/200, cross-over +10, record modal hamari G, and Undo restores G", () => {
  // Exact 100 via +1 with modal hamari G input
  const u1 = Calc.createEmptyUnit({ startG: 0, currentG: 500, lastBonusTotalG: 400, currentHamariG: 100, budo: 99 });
  const before1 = u1.budo;
  Calc.applyCounter(u1, "budo", 1);
  const ms1 = Calc.detectGrapeMilestone(before1, u1.budo);
  assert.deepEqual(ms1, { milestone: 100, grapeCount: 100 });
  const e1 = Calc.recordGrapeMilestone(u1, ms1.milestone, ms1.grapeCount, 180);
  assert.equal(u1.currentHamariG, 180);
  assert.equal(u1.currentG, 580);
  assert.equal(e1.currentGames, 180);
  assert.equal(e1.personalGames, 580);
  assert.equal(e1.grapeRate, "1/5.80");

  // Single Undo reverts grape count, milestone, AND modal-updated hamari/total G
  Calc.undoLast(u1);
  assert.equal(u1.budo, 99);
  assert.equal(u1.budoMilestones.length, 0);
  assert.equal(u1.currentHamariG, 100);
  assert.equal(u1.currentG, 500);

  // Reach 200 (skip G input keeps existing G)
  u1.budo = 199;
  u1.currentG = 1160;
  u1.lastBonusTotalG = 1000;
  u1.currentHamariG = 160;
  Calc.applyCounter(u1, "budo", 1);
  const ms2 = Calc.detectGrapeMilestone(199, u1.budo);
  assert.deepEqual(ms2, { milestone: 200, grapeCount: 200 });
  const e2 = Calc.recordGrapeMilestone(u1, ms2.milestone, ms2.grapeCount, null);
  assert.equal(e2.totalGames, 1160);
  assert.equal(e2.grapeRate, "1/5.80");

  // +10 crossing 95 -> 105 records actual count 105
  const u2 = Calc.createEmptyUnit({ startG: 0, lastBonusTotalG: 400, currentHamariG: 150, currentG: 550, budo: 95 });
  Calc.applyCounter(u2, "budo", 10);
  const msCross = Calc.detectGrapeMilestone(95, u2.budo);
  assert.deepEqual(msCross, { milestone: 100, grapeCount: 105 });
  const eCross = Calc.recordGrapeMilestone(u2, msCross.milestone, msCross.grapeCount, 210);
  assert.equal(eCross.grapeCount, 105);
  assert.equal(eCross.personalGames, 610);
  assert.equal(eCross.grapeRate, "1/5.81");

  // Undo +10 reverts to 95, removes milestone, and restores hamari G 150
  Calc.undoLast(u2);
  assert.equal(u2.budo, 95);
  assert.equal(u2.budoMilestones.length, 0);
  assert.equal(u2.currentHamariG, 150);
  assert.equal(u2.currentG, 550);
});

test("legacy v1-v5 unit objects without milestone/history fields recover safely", () => {
  const legacy = {
    id: "u_old",
    hall: "BDH",
    unitNo: "738",
    machineId: "my_vi",
    startG: 1000,
    startBb: 3,
    startRb: 4,
    currentG: 1500,
    budo: 99,
    cherry: 20,
    soloBb: 1,
    chBb: 0,
    rareBb: 0,
    soloRb: 1,
    chRb: 0,
    investYen: 5000,
    investMedals: 0,
    currentMedals: "",
  };
  Calc.ensureUnitDefaults(legacy);
  assert.ok(Array.isArray(legacy.budoMilestones));
  assert.ok(Array.isArray(legacy.bonusHistory));
  assert.ok(Array.isArray(legacy.undoStack));

  Calc.applyCounter(legacy, "budo", 1);
  const ms = Calc.detectGrapeMilestone(99, legacy.budo);
  assert.deepEqual(ms, { milestone: 100, grapeCount: 100 });
  const entry = Calc.recordGrapeMilestone(legacy, ms.milestone, ms.grapeCount, 120);
  assert.equal(entry.milestone, 100);
  assert.equal(entry.grapeCount, 100);
  assert.equal(legacy.budoMilestones.length, 1);

  Calc.undoLast(legacy);
  assert.equal(legacy.budo, 99);
  assert.equal(legacy.budoMilestones.length, 0);
});

test("manual setDirectTotalG does not cause double-addition on next bonus", () => {
  const u = Calc.createEmptyUnit({ startG: 0, startHamariG: 0 });
  Calc.applyBonus(u, "soloBb", 5000);
  assert.equal(u.lastBonusTotalG, 5000);
  assert.equal(u.currentG, 5000);

  // User manually adjusts totalG to 5140 during play
  Calc.setDirectTotalG(u, 5140);
  assert.equal(u.currentG, 5140);
  assert.equal(u.lastBonusTotalG, 5000); // anchor stays at previous bonus!
  assert.equal(u.currentHamariG, 140);

  // Next bonus registered at hamari 409G -> 5000 + 409 = 5409G (NOT 5140 + 409 = 5549G)
  const r = Calc.applyBonus(u, "chRb", 409);
  assert.equal(u.currentG, 5409);
  assert.equal(u.lastBonusTotalG, 5409);
  assert.equal(r.histEntry.totalG, 5409);
  assert.equal(r.histEntry.gap, 409);
});

test("default session uses 46 lend, wakeLockOn true, local YYYY-MM-DD date, and rate presets", () => {
  const s = Calc.createEmptySession();
  assert.equal(s.lendPer1k, 46);
  assert.equal(s.rateId, "46_50");
  assert.equal(s.wakeLockOn, true);
  assert.match(s.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(s.date, Calc.getLocalDateStr(new Date()));

  const lends = new Set(Specs.RATE_PRESETS.map((r) => r.lendPer1k));
  assert.ok(lends.has(46) && lends.has(47) && lends.has(50));
  assert.ok(Specs.RATE_PRESETS.some((r) => r.exchPer1k === 52));
});

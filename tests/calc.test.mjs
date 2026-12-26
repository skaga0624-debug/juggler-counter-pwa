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

test("personal G, counts, and Undo stack work safely", () => {
  const u = Calc.createEmptyUnit({ startG: 2000, startBb: 8, startRb: 6, currentG: 2500 });
  assert.equal(Calc.getPersonalG(u), 500);

  Calc.applyCounter(u, "budo", 1);
  Calc.applyCounter(u, "budo", 1);
  Calc.applyCounter(u, "cherry", 1);
  assert.equal(u.budo, 2);
  assert.equal(u.cherry, 1);

  Calc.undoLast(u);
  assert.equal(u.cherry, 0);

  const { histEntry } = Calc.applyBonus(u, "soloRb", 2750);
  assert.equal(u.soloRb, 1);
  assert.equal(u.currentG, 2750);
  assert.equal(histEntry.gap, 750);
  assert.equal(u.bonusHistory.length, 1);

  Calc.undoLast(u);
  assert.equal(u.soloRb, 0);
  assert.equal(u.currentG, 2500);
  assert.equal(u.bonusHistory.length, 0);

  // Skip G input
  Calc.applyBonus(u, "chBb", null);
  assert.equal(u.chBb, 1);
  assert.equal(u.bonusHistory.length, 0);
  assert.equal(u.currentG, 2500);
});

test("finance calculation handles cash, medals, and exchange rates", () => {
  const s = Calc.createEmptySession("2026-12-27");
  s.lendPer1k = 46;
  s.exchPer1k = 50;
  const u = s.units[0];
  Calc.applyInvestCash(u, 10000); // 460 medals
  Calc.applyInvestMedal(u, 46); // +46 medals => 506 total in
  u.currentMedals = 1000;
  const fin = Calc.calcFinance(u, s);
  assert.equal(fin.totalInMedals, 506);
  assert.equal(fin.diffMedals, 494);
  assert.equal(fin.returnYen, 20000);
  assert.equal(fin.investYenEq, 10920);
  assert.equal(fin.balanceYen, 9080);

  Calc.undoLast(u); // undo 46 medal invest
  assert.equal(u.investMedals, 0);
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
    budo: 1060, // ~1/5.66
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
    budo: 1005, // ~1/5.97
  });
  const estL = Calc.estimateSettings(uLow, "combined");
  assert.ok(estL.bestSetting <= 3, `expected <=3, got ${estL.bestSetting}`);
});

test("reverse grape and Gemini copy outputs are well formed", () => {
  const s = Calc.createEmptySession("2026-12-27");
  const u = s.units[0];
  u.hall = "BDH";
  u.unitNo = "738";
  u.machineId = "my_vi";
  u.currentG = 3000;
  u.budo = 520;
  u.soloBb = 10;
  u.chBb = 3;
  u.soloRb = 8;
  u.chRb = 3;
  u.investYen = 5000;
  u.currentMedals = 650;
  u.bonusHistory = [{ kind: "soloRb", totalG: 3000, gap: 250, ts: 1 }];

  const rev = Calc.calcReverseBudo(u, s);
  assert.ok(rev !== null && rev > 4.5 && rev < 7.5, `unexpected rev budo: ${rev}`);

  const mid = Calc.formatMidSessionCopy(u, s);
  assert.match(mid, /ジャグラー途中相談/);
  assert.match(mid, /BDH/);
  assert.match(mid, /738/);
  assert.match(mid, /マイジャグラーVI/);
  assert.match(mid, /逆算ぶどう参考/);

  const end = Calc.formatEndSessionCopy(s);
  assert.match(end, /ジャグラー稼働終了ログ/);
  assert.match(end, /1台目/);
});

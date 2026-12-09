import assert from "node:assert/strict";
import test from "node:test";
import { reportRanks } from "./local-rank-report.mjs";

const point = { keyword: "test term", lat: 35, lng: -90, ring: 1, depth: 10 };
const ranked = { ...point, status: "ranked", rank: 1, competitorRanks: { rival: 2 } };
const report = (date, observations) => ({ date, surface: "test", method: "test", competitors: ["rival"], observations });

test("ranked points and competitor share use their respective matched denominators", () => {
  const sample = report("2026-12-09", [
    ranked,
    { ...point, lat: 36, depth: 3, status: "outside_depth" },
    { ...point, lat: 37, depth: null, status: "unmeasured" },
  ]);
  const result = reportRanks(sample).current.keywords[point.keyword];
  assert.deepEqual(result.coverage.top10, { matches: 1, eligible: 1, percent: 100 });
  assert.deepEqual(result.coverage.top3, { matches: 1, eligible: 2, percent: 50 });
  assert.deepEqual(result.rings[1].competitorVisibility, {
    matched: 1, sharePercent: { sweetEscape: 52.6, rival: 47.4 },
  });
});

test("changes require the same complete eligible points and matched competitors", () => {
  const current = report("2026-12-09", [ranked]);
  const earlier = report("2026-12-02", [{ ...ranked, rank: 2, competitorRanks: { rival: 1 } }]);
  const delta = reportRanks(current, earlier).deltaPercent[point.keyword];
  assert.deepEqual(delta, { top1: 100, top3: 0, top10: 0, competitorShare: { sweetEscape: 5.2, rival: -5.2 } });
  const missing = report("2026-12-02", [{ ...ranked, competitorRanks: undefined }]);
  assert.equal(reportRanks(current, missing).deltaPercent[point.keyword].competitorShare.rival, null);
  assert.equal(reportRanks(earlier, current).comparable, false);
});

test("malformed dates and repeated points or placements are rejected", () => {
  assert.throws(() => reportRanks(report("2026-02-30", [ranked])), /ISO date/);
  assert.throws(() => reportRanks(report("2026-12-09", [ranked, ranked])), /repeated observation/);
  assert.throws(() => reportRanks(report("2026-12-09", [{ ...ranked, competitorRanks: { rival: 1 } }])), /competitor rank/);
});

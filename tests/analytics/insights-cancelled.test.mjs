// 취소한 스캔은 인식 실패가 아니므로 인사이트 집계(전체 스캔·인식률·퍼널·일별 활동)에서 빠진다. 실행: npm run test:analytics
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { computeInsights } = await import('../../src/analytics/insights.ts');

const at = Date.now();
const start = { t: 'scan_start', at };
const result = (outcome) => ({ t: 'scan_result', at, outcome, path: 'vlm' });
const today = (r) => r.activity.at(-1).count;

test('취소한 스캔은 전체 스캔·인식률·퍼널·일별 활동에서 모두 빠진다', () => {
  const r = computeInsights([start, result('recognized'), start, result('no_match'), start, result('cancelled')]);
  assert.equal(r.kpis.scans, 2);
  assert.equal(r.kpis.recognizeRate, 0.5);
  assert.equal(r.funnel[0].count, 2);
  assert.equal(r.path.noMatch, 1);
  assert.equal(today(r), 2);
});

test('모두 취소했으면 0 이고, 시작 기록이 잘려도 음수가 되지 않는다', () => {
  const all = computeInsights([start, result('cancelled'), start, result('cancelled')]);
  assert.deepEqual([all.kpis.scans, all.kpis.recognizeRate, today(all)], [0, 0, 0]);
  assert.equal(today(computeInsights([result('cancelled')])), 0);
});

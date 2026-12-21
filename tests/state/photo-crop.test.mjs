// 사진첩 자르기 상자 좌표 계산(src/scan/crop.ts). 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CROP_MIN_PIXELS, cropToPixels, dragCrop, fitContain, FULL_CROP, hitCrop, isCropping, isFullCrop, minCropSize, tapCrop } from '../../src/scan/crop.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const nearBox = (a, b) => ['x', 'y', 'w', 'h'].forEach((k) => near(a[k], b[k]));
const LAND = { width: 4032, height: 3024 };

test('fitContain: 가로·세로 사진 모두 전체가 보이게 가운데에 놓는다', () => {
  assert.deepEqual(fitContain(LAND, { width: 400, height: 600 }), { x: 0, y: 150, width: 400, height: 300 });
  assert.deepEqual(fitContain({ width: 3000, height: 6000 }, { width: 400, height: 632 }, 16), { x: 50, y: 16, width: 300, height: 600 });
  assert.equal(fitContain(LAND, { width: 0, height: 0 }).width, 0);
});

test('hitCrop: 모서리·변·안쪽·바깥을 구분하고, 작은 상자도 가운데는 이동으로 남는다', () => {
  const frame = { x: 0, y: 0, width: 400, height: 400 };
  const box = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }; // 100~300
  assert.deepEqual(hitCrop({ x: 95, y: 105 }, box, frame), { h: 'l', v: 't', move: false });
  assert.deepEqual(hitCrop({ x: 310, y: 200 }, box, frame), { h: 'r', v: null, move: false });
  assert.deepEqual(hitCrop({ x: 200, y: 200 }, box, frame), { h: null, v: null, move: true });
  assert.equal(hitCrop({ x: 20, y: 200 }, box, frame), null);
  assert.equal(hitCrop({ x: 128, y: 128 }, { x: 0.25, y: 0.25, w: 0.14, h: 0.14 }, frame).move, true);
});

test('dragCrop: 이동은 사진 안에 머물고, 크기는 최소보다 작아지거나 뒤집히지 않는다', () => {
  const frame = { width: 400, height: 400 };
  const min = { w: 0.2, h: 0.2 };
  const box = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  nearBox(dragCrop(box, { h: null, v: null, move: true }, 1000, -1000, frame, min), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
  nearBox(dragCrop(box, { h: 'l', v: 't', move: false }, 40, -40, frame, min), { x: 0.35, y: 0.15, w: 0.4, h: 0.6 });
  nearBox(dragCrop(box, { h: 'l', v: 't', move: false }, 1000, 1000, frame, min), { x: 0.55, y: 0.55, w: 0.2, h: 0.2 });
  nearBox(dragCrop(box, { h: 'r', v: 'b', move: false }, -1000, 1000, frame, min), { x: 0.25, y: 0.25, w: 0.2, h: 0.75 });
});

test('minCropSize: 원본 200px 와 화면 56pt 중 큰 쪽, 작은 사진은 사진 전체까지', () => {
  near(minCropSize(LAND, { width: 400, height: 300 }).w, 56 / 400);
  near(minCropSize({ width: 800, height: 600 }, { width: 400, height: 300 }).w, CROP_MIN_PIXELS / 800);
  assert.deepEqual(minCropSize({ width: 120, height: 90 }, { width: 400, height: 300 }), { w: 1, h: 1 });
  nearBox(dragCrop(FULL_CROP, { h: 'r', v: 'b', move: false }, -300, -300, { width: 400, height: 300 }, { w: 1, h: 1 }), FULL_CROP);
});

test('cropToPixels: 정수 픽셀이고 반올림해도 사진 밖으로 나가지 않는다', () => {
  assert.deepEqual(cropToPixels(FULL_CROP, LAND), { originX: 0, originY: 0, width: 4032, height: 3024 });
  for (const w of [997, 1001, 4031]) {
    for (let i = 1; i < 60; i++) {
      const x = i / 61;
      const r = cropToPixels({ x, y: x, w: 1 - x, h: 1 - x }, { width: w, height: w - 3 });
      assert.ok(Number.isInteger(r.originX) && Number.isInteger(r.width) && r.width >= 1);
      assert.ok(r.originX + r.width <= w && r.originY + r.height <= w - 3);
    }
  }
});

test('isFullCrop: 없거나 손끝 오차 수준이면 사진 전체로 본다', () => {
  assert.equal(isFullCrop(null), true);
  assert.equal(isFullCrop({ x: 0.003, y: 0, w: 0.996, h: 1 }), true);
  assert.equal(isFullCrop({ x: 0.02, y: 0, w: 0.98, h: 1 }), false);
});

test('tapCrop: 누른 곳에 라벨 크기의 상자를 놓고, 끌기로 볼 자리와 사진 밖은 건드리지 않는다', () => {
  const frame = { x: 0, y: 100, width: 300, height: 400 };
  const min = { w: 0.2, h: 0.2 };
  const at = (x, y, box = FULL_CROP, f = frame, m = min) => tapCrop({ x, y }, box, f, m);
  const mid = at(150, 300);
  near(mid.w * 300, 126); near(mid.h * 400, 126 * 1.15);
  near(mid.x + mid.w / 2, 0.5); near(mid.y + mid.h / 2, 0.5);
  near(at(290, 300).x + mid.w, 1); // 사진 끝을 눌러도 안쪽에 남는다
  assert.equal(at(5, 105), null, '사진 전체일 때 모서리는 끌기');
  assert.equal(at(150, 90), null, '사진 밖');
  assert.equal(at(150, 300, mid), null, '고른 상자 안');
  nearBox(at(150, 150, mid), { ...mid, y: 0 });
  assert.deepEqual(at(60, 200, FULL_CROP, frame, { w: 1, h: 1 }), FULL_CROP, '작은 사진은 사진 전체');
});

test('isCropping: 스캔 탭에서 사진을 자르는 동안만 — 스캔을 시작하면 탭 바가 돌아온다', () => {
  const s = { tab: 'scan', photo: 'file:///a.jpg', photoSize: LAND, scanning: false };
  assert.equal(isCropping(s), true);
  for (const p of [{ tab: 'atlas' }, { photo: null }, { photoSize: null }, { scanning: true }]) assert.equal(isCropping({ ...s, ...p }), false);
});

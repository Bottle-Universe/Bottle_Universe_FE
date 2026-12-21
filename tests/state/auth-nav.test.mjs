// 로그인 화면 열기·닫기(state/authNav) — 진입점 개선: 인트로·설정·리뷰 쓰기에서 별도 로그인 화면으로.
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { isSignedIn, openAuthPatch, closeAuthPatch, resetScanPatch } = await import('../../src/state/authNav.ts');

const base = { page: null, backTo: null, authReturn: null, authView: 'signup', socialNicknamePrompt: 'kakao',
  authPassword: 'pw', authPasswordConfirm: 'pw', authError: '오류', authErrorCode: 'x', authNotice: '안내' };

test('고스트(데모)와 프로필 없음은 로그인 안 된 상태, 그 외 프로필은 로그인 상태', () => {
  assert.equal(isSignedIn(null), false);
  assert.equal(isSignedIn(undefined), false);
  assert.equal(isSignedIn({ name: 'Ghost Explorer', joined: 0, ghost: true }), false);
  assert.equal(isSignedIn({ name: 'a', joined: 0 }), true);
});

test('열 때 지금 화면을 기억하고 로그인 폼부터 보여 준다 — 안내·오류 문구는 그대로 둔다', () => {
  const p = openAuthPatch({ ...base, page: 'detail', backTo: 'report' });
  assert.equal(p.page, 'auth');
  assert.deepEqual(p.authReturn, { page: 'detail', backTo: 'report' });
  assert.equal(p.authView, 'login');
  assert.equal(p.socialNicknamePrompt, null);
  assert.equal('authError' in p, false);
  assert.equal('authNotice' in p, false);
});

test('이미 로그인 화면이면 다시 열어도 돌아갈 곳을 덮어쓰지 않는다', () => {
  assert.deepEqual(openAuthPatch({ ...base, page: 'auth', authReturn: { page: 'detail', backTo: null } }), {});
});

test('닫으면 기억한 화면으로 돌아가고 입력 중 비밀번호·문구를 비운다', () => {
  const p = closeAuthPatch({ ...base, page: 'auth', authReturn: { page: 'detail', backTo: 'scans' } });
  assert.equal(p.page, 'detail');
  assert.equal(p.backTo, 'scans');
  assert.equal(p.authReturn, null);
  assert.equal(p.authView, 'login');
  assert.equal(p.authPassword, '');
  assert.equal(p.authError, null);
  assert.equal(p.authNotice, null);
});

test('돌아갈 곳 정보가 없으면 탭 화면으로', () => {
  const p = closeAuthPatch({ ...base, page: 'auth' });
  assert.equal(p.page, null);
  assert.equal(p.backTo, null);
});

test('[최종 4번] resetScanPatch: 세션/계정 세대 전환 시 진행 중 스캔 잠금과 이전 계정의 사진·캡처·결과를 모두 비운다', () => {
  const clean = { scanning: false, scanReady: false, scanResultOn: false, photo: null, photoOwner: null, photoSize: null, photoCrop: null, scanIntent: null, capture: null, scanResult: null };
  assert.deepEqual(resetScanPatch({ ...clean, scanning: true }), clean);
  assert.deepEqual(resetScanPatch({ ...clean, scanReady: true }), clean);
  assert.deepEqual(resetScanPatch({ ...clean, scanResultOn: true }), clean);
  assert.deepEqual(
    resetScanPatch({
      ...clean,
      photo: 'file:///cache/ImageManipulator/a.jpg',
      photoOwner: { accountId: 'user-A', epoch: 1 },
      photoSize: { width: 4032, height: 3024 },
      photoCrop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
      capture: 'file:///cache/ImageManipulator/c.jpg',
      scanResult: { candidates: [], source: 'vlm' },
    }),
    clean,
  );
  assert.deepEqual(resetScanPatch(clean), {});
});

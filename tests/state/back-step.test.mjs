// Android 뒤로가기 한 단계(useHardwareBack.backStep) — 위에 떠 있는 것부터 닫는 순서.
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { backStep } = await import('../../src/state/useHardwareBack.ts');

const base = {
  tab: 'universe', page: null, backTo: null, scanResultOn: false, emailVerify: null,
  searchOn: false, q: '', filterOn: false, hintOn: false, sel: null, focus: null, country: null, uniMode: null, finding: null,
  profile: null, socialNicknamePrompt: null, authView: 'login', welcome: null,
};
// 상태에 패치를 계속 적용하며 뒤로가기를 끝까지 누른다 → 단계별로 무엇을 닫았는지
function pressUntilExit(state) {
  let s = { ...base, ...state };
  const steps = [];
  for (let i = 0; i < 20; i++) {
    let patch = null; let cleared = false;
    const handled = backStep(s, (p) => { patch = typeof p === 'function' ? p(s) : p; }, () => { cleared = true; });
    if (!handled) { steps.push('EXIT'); break; }
    if (cleared) { steps.push('country'); s = { ...s, country: null }; continue; }
    steps.push(Object.keys(patch).filter((k) => k !== 'backTo' && k !== 'q' && k !== 'focus' && k !== 'authName' && k !== 'authError' && k !== 'authErrorCode' && k !== 'authErrorSupport').join('+'));
    s = { ...s, ...patch };
  }
  return { steps, s };
}

test('상세(스캔 기록에서 연) → 스캔 기록 → 탭 화면 → 첫 탭 → 종료', () => {
  const { steps } = pressUntilExit({ tab: 'acct', page: 'detail', backTo: 'scans', profile: { name: 'a' } });
  assert.deepEqual(steps, ['page', 'page', 'tab', 'EXIT']);
});

test('상세에서 돌아갈 곳이 있으면 그 화면으로', () => {
  for (const from of ['scans', 'insights']) {
    let patch;
    backStep({ ...base, page: 'detail', backTo: from }, (p) => { patch = p; }, () => {});
    assert.deepEqual(patch, { page: from, backTo: null });
  }
});

test('[원칙 B] 탈퇴 진행 중(accountDeleting=true)에는 Android 뒤로가기를 막는다', () => {
  let touched = false;
  const handled = backStep({ ...base, page: 'settings', accountDeleting: true }, () => { touched = true; }, () => { touched = true; });
  assert.equal(handled, true);
  assert.equal(touched, false);
});

test('탐색 탭에서 연 상세 → 보던 목록 → 첫 탭 → 종료', () => {
  const { steps, s } = pressUntilExit({ tab: 'find', page: 'detail' });
  assert.deepEqual(steps, ['page', 'tab', 'EXIT']);
  assert.equal(s.page, null);
});

test('탐색 탭: 이름으로 찾기나 길잡이가 권한 이번 주의 술을 보고 있었으면 그것부터 닫고 추천으로', () => {
  for (const finding of ['name', 'flavor', 'category']) {
    assert.deepEqual(pressUntilExit({ tab: 'find', page: 'detail', finding }).steps, ['page', 'finding', 'tab', 'EXIT'], finding);
  }
});

test('설정에서 연 인사이트 콘솔 → 설정 → 탭 화면 → 첫 탭 → 종료', () => {
  const { steps, s } = pressUntilExit({ tab: 'acct', page: 'insights' });
  assert.deepEqual(steps, ['page', 'page', 'tab', 'EXIT']);
  assert.equal(s.page, null);
});

test('우주: 검색창 → 필터 → 힌트 → 선택 카드 → 선택 나라 → 지구본→별자리 → 종료', () => {
  const { steps } = pressUntilExit({ tab: 'universe', searchOn: true, filterOn: true, hintOn: true, sel: 'x', country: { id: '826' }, uniMode: 'globe' });
  assert.deepEqual(steps, ['searchOn', 'filterOn', 'hintOn', 'sel', 'country', 'uniMode', 'EXIT']);
});

test('팝업이 먼저: 이메일 인증 결과 → 스캔 결과 → 서브 화면', () => {
  const { steps } = pressUntilExit({ emailVerify: { status: 'success' }, scanResultOn: true, page: 'badges' });
  assert.deepEqual(steps, ['emailVerify', 'scanResultOn', 'page', 'EXIT']);
});

test('로그인 화면: 닉네임 입력 → 가입 화면 → 로그인 화면 닫기 → 계정 탭에서 첫 탭으로 → 종료', () => {
  const { steps, s } = pressUntilExit({ tab: 'acct', page: 'auth', authReturn: { page: null, backTo: null }, socialNicknamePrompt: 'google', authView: 'signup' });
  assert.equal(steps[0], 'socialNicknamePrompt');
  assert.equal(steps[1], 'authView');
  assert.ok(steps[2].split('+').includes('page'));
  assert.deepEqual(steps.slice(3), ['tab', 'EXIT']);
  assert.equal(s.authReturn, null);
});

test('상세에서 연 로그인 화면을 닫으면 그 상세(와 상세의 돌아갈 곳)로 돌아간다', () => {
  let patch;
  backStep({ ...base, page: 'auth', authReturn: { page: 'detail', backTo: 'scans' } }, (p) => { patch = p; }, () => {});
  assert.equal(patch.page, 'detail');
  assert.equal(patch.backTo, 'scans');
  assert.equal(patch.authReturn, null);
});

test('첫 탭(우주)에서 닫을 게 없으면 처리하지 않음(종료 안내로)', () => {
  assert.equal(backStep(base, () => { throw new Error('no set'); }, () => {}), false);
});

test('프로필 탭의 숫자로 연 기록 탭의 갈래는 프로필 탭으로 돌아간다. 거기서 연 상세가 먼저 닫힌다', () => {
  let patch;
  for (const shelf of ['wants', 'reviews']) {
    assert.equal(backStep({ ...base, tab: 'atlas', shelf }, (p) => { patch = p; }, () => {}), true);
    assert.deepEqual(patch, { tab: 'acct' }, shelf);
  }
  backStep({ ...base, tab: 'atlas', shelf: 'reviews', page: 'detail' }, (p) => { patch = p; }, () => {});
  assert.deepEqual(patch, { page: null, backTo: null });
});

test('어느 탭에서든 뒤로 가면 우주 탭이 열린다', () => {
  for (const tab of ['atlas', 'scan', 'find', 'acct']) {
    assert.deepEqual(pressUntilExit({ tab }).steps, ['tab', 'EXIT']);
  }
});

test('Android 뒤로가기로 닉네임 화면을 닫을 때 authError·authErrorCode·authErrorSupport·authName 도 함께 정리한다', () => {
  let patch = null;
  const handled = backStep(
    {
      ...base,
      page: 'auth',
      socialNicknamePrompt: 'kakao',
      authName: 'TypedNick',
      authError: '닉네임 중복',
      authErrorCode: 'nickname_already_taken',
      authErrorSupport: true,
    },
    (p) => { patch = p; },
    () => {},
  );
  assert.equal(handled, true);
  assert.deepEqual(patch, {
    socialNicknamePrompt: null,
    authName: '',
    authError: null,
    authErrorCode: null,
    authErrorSupport: false,
  });

  // cancelSocialNickname 콜백이 전달되면 이를 재사용한다
  let cancelled = 0;
  let setCalled = 0;
  const handledViaCallback = backStep(
    { ...base, page: 'auth', socialNicknamePrompt: 'google', authName: 'TypedNick' },
    () => { setCalled += 1; },
    () => {},
    () => { cancelled += 1; },
  );
  assert.equal(handledViaCallback, true);
  assert.equal(cancelled, 1);
  assert.equal(setCalled, 0);

  // 이름을 보내고 답을 기다리는 동안에는 화면의 취소 버튼처럼 잠근다 — 닫았는데 뒤늦게 가입되지 않게
  assert.equal(backStep({ ...base, socialNicknamePrompt: 'google', authBusy: 'google' }, () => { setCalled += 1; }, () => {}, () => { cancelled += 1; }), true);
  assert.deepEqual([cancelled, setCalled], [1, 0]);
});

test('첫 화면에서 가입할 때도 뒤로가기는 닉네임 입력부터 닫는다(로그인 화면이 열려 있지 않다)', () => {
  const { steps } = pressUntilExit({ introOn: true, page: null, socialNicknamePrompt: 'kakao' });
  assert.deepEqual(steps, ['socialNicknamePrompt', 'EXIT']);
});

test('온보딩 중에는 뒤에 가려진 화면을 건드리지 않는다', () => {
  for (const welcome of ['sea', 'sky', 'taste', 'gather']) {
    assert.equal(backStep({ ...base, tab: 'atlas', searchOn: true, sel: 'x', page: 'settings', welcome }, () => { throw new Error('no set'); }, () => { throw new Error('no clear'); }), false);
  }
});

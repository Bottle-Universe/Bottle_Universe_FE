// auth/mutex.ts — 인증·탈퇴·정리·동의 스코프 전환을 하나로 직렬화하는 전역 async mutex.
// 동시 실행 자체를 없애 "A 정리 중 B 로그인", "배너 정리 중 204 도착" 같은 경합을 구조적으로 차단한다.
let tail: Promise<void> = Promise.resolve();

export function runAuthExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const prev = tail;
  let release!: () => void;
  tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(fn).finally(() => release());
}

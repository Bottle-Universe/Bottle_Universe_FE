// idle.ts — 급하지 않은 일을 앱이 쉬는 틈에 한다.
export const whenIdle = (run: () => void): void => { if (typeof requestIdleCallback === 'function') requestIdleCallback(run); else setTimeout(run, 30); };

// 오래 걸리는 일은 잘게 나눠(yield) 한 번에 몇 ms 씩만 하고, 남은 것은 다음 틈에 이어서 한다. 돌려주는 함수를 부르면 그만둔다
const SPELL = 4; // ms — 한 화면을 그리는 16ms 안에 끝나게
export function littleByLittle(job: Iterator<unknown>): () => void {
  let on = true;
  const turn = () => {
    for (const till = Date.now() + SPELL; on;) {
      if (job.next().done) return;
      if (Date.now() >= till) { whenIdle(turn); return; }
    }
  };
  whenIdle(turn);
  return () => { on = false; };
}

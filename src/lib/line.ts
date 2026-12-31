// line.ts — 서버에 하나씩, 물은 차례대로 묻는 줄. 여럿을 한꺼번에 보내면 서버 전체가 멈춘 적이 있다(2026-12-29).
// 앞의 답이 너무 늦으면 기다리지 않는다. 앞의 것을 받지 못해도 다음 것을 묻는다.
const WAIT = 2000;

export function makeLine() {
  let line: Promise<unknown> = Promise.resolve();
  return function inLine<T>(ask: () => Promise<T>): Promise<T> {
    const asked = line.then(ask);
    line = Promise.race([asked.catch(() => { /* 받지 못한 까닭은 물은 쪽이 안다 */ }), line.then(() => new Promise((r) => { setTimeout(r, WAIT); }))]);
    return asked;
  };
}

// 화면 테스트에서 src/recap/make.ts 를 대신한다 — 만들기가 끝나는 때와 결과를 테스트가 정한다
export const jobs = []; // makeRecap 으로 시작한 일
export const cleared = { times: 0 }; // 파일을 지운 횟수
export const __reset = () => { jobs.length = 0; cleared.times = 0; };
export const clearRecap = () => { cleared.times += 1; };
export function makeRecap(options) {
  const job = { options, cancelled: false }, done = new Promise((ok, no) => { job.finish = ok; job.fail = no; });
  jobs.push(job);
  return { cancel: () => { job.cancelled = true; }, done };
}

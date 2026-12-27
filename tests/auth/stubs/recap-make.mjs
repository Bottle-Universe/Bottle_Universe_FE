// 화면 테스트에서 src/recap/make.ts 를 대신한다 — 만들기가 끝나는 때와 결과를 테스트가 정한다
export const jobs = []; // makeRecap 으로 시작한 일
export const cleared = { times: 0 }; // 파일을 지운 횟수
export const silenced = { times: 0, broken: false }; // 소리 없는 영상을 만든 횟수 · 만들지 못하게 할지
export const __reset = () => { jobs.length = 0; cleared.times = 0; Object.assign(silenced, { times: 0, broken: false }); };
export const clearRecap = () => { cleared.times += 1; };
export const silence = async (video) => { silenced.times += 1; if (silenced.broken) throw new Error('disk'); return video.replace(/[^/]+$/, 'silent/$&'); };
export function makeRecap(options) {
  const job = { options, cancelled: false }, done = new Promise((ok, no) => { job.finish = ok; job.fail = no; });
  jobs.push(job);
  return { cancel: () => { job.cancelled = true; }, done };
}

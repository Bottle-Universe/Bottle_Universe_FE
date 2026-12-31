// 화면 테스트에서 src/recap/make.ts 를 대신한다 — 언제 다 만들어지는지를 테스트가 정한다
export const jobs = []; // makeRecap 으로 시작한 일 — options(받은 것) · cancelled(그만두었는지)
export const prepared = []; // 미리 챙겨 두라고 받은 것
export const cleared = { times: 0 }; // 파일을 지운 횟수
export const silenced = { times: 0, broken: false, hold: null }; // 소리 없는 영상을 만든 횟수 · 만들지 못하게 할지 · 이것이 끝날 때까지 기다릴지
export const lost = new Set(); // 저장 공간이 모자라 iOS 가 지운 영상
export const __reset = () => { jobs.length = prepared.length = 0; cleared.times = 0; lost.clear(); Object.assign(silenced, { times: 0, broken: false, hold: null }); };
export const prepare = (cast) => { prepared.push(cast); };
export const intact = ({ film }) => !lost.has(film);
export const clearRecap = () => { cleared.times += 1; };
export const silence = async (film) => { silenced.times += 1; await silenced.hold; if (silenced.broken) throw new Error('disk'); return film.replace(/[^/]+$/, 'silent/$&'); };
export function makeRecap(options) {
  const job = { options, cancelled: false }, done = new Promise((ok, no) => { job.end = ok; job.fail = no; });
  job.progress = (ratio) => options.onProgress(ratio);
  jobs.push(job);
  return { cancel: () => { job.cancelled = true; }, done };
}

// 주 단위 계산 — 기기 시간 기준, 월요일 0시에 시작한다.

/** 그 날이 속한 주의 월요일 0시. offset 주만큼 앞뒤로 옮긴다. */
export function weekStart(d: Date, offset = 0): Date {
  // 날짜로 옮기면(밀리초를 더하지 않으면) 서머타임으로 하루가 23·25시간인 주에도 0시가 유지된다
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
}

/** 매주 1씩 커지는 번호 — 해가 바뀌어도 끊기지 않아 과제를 돌아가며 고를 때 쓴다. */
export function weekIndex(d: Date): number {
  const m = weekStart(d);
  return Math.round((Date.UTC(m.getFullYear(), m.getMonth(), m.getDate()) - Date.UTC(1970, 0, 5)) / (7 * 86400000));
}

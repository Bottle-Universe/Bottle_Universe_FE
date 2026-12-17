// 속도는 라디안/ms 단위. 입력 주기가 달라도 같은 시간 동안 같은 거리를 회전한다.
export function sampleVelocity(previous: number, delta: number, elapsed: number) {
  const speed = Math.max(-0.009, Math.min(0.009, delta / Math.max(5, elapsed)));
  return previous + (speed - previous) * (1 - Math.exp(-elapsed / 42));
}

export function coast(velocity: number, elapsed: number) {
  const lifetime = 155;
  const next = velocity * Math.exp(-elapsed / lifetime);
  return { delta: (velocity - next) * lifetime, velocity: Math.abs(next) < 0.000025 ? 0 : next };
}

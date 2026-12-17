// The full sequence is reserved for the first tasting in a collection.
export const birthDuration = (first: boolean) => first ? 1550 : 950;

export function birthFrame(progress: number) {
  const p = Math.max(0, Math.min(1, progress));
  const gather = Math.min(1, p / 0.54);
  const release = Math.max(0, (p - 0.54) / (1 - 0.54));
  return {
    radius: 2.5 * (1 - gather) ** 2 + 1.6 * release,
    opacity: Math.min(1, p * 8) * (1 - release) ** 2,
    glow: gather ** 3 * (1 - release) ** 2,
    ring: release,
    zoom: Math.sin(Math.PI * p) ** 2,
  };
}

// Evenly distribute points over a sphere, then spiral toward the selected star.
export function moveDust(buffer: Float32Array, radius: number, progress: number) {
  const count = buffer.length / 3;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count;
    const angle = i * 2.399963 + progress * (2 + i % 4);
    const r = radius * (0.55 + (i % 11) / 20);
    const xz = r * Math.sqrt(1 - y * y);
    buffer[i * 3] = xz * Math.cos(angle);
    buffer[i * 3 + 1] = y * r;
    buffer[i * 3 + 2] = xz * Math.sin(angle);
  }
}

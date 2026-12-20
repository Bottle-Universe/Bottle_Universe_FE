// expo-crypto 테스트 스텁 — Node crypto 로 실제 SHA-256 hex 를 계산한다.
import { createHash, randomBytes } from 'node:crypto';

export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
export const calls = [];
export const __reset = () => { calls.length = 0; };

export function getRandomBytes(size) {
  calls.push({ op: 'getRandomBytes', size });
  return new Uint8Array(randomBytes(size));
}
export async function getRandomBytesAsync(size) {
  calls.push({ op: 'getRandomBytesAsync', size });
  return new Uint8Array(randomBytes(size));
}
export async function digestStringAsync(algorithm, data) {
  calls.push({ op: 'digestStringAsync', algorithm });
  const alg = algorithm === 'SHA-256' ? 'sha256' : String(algorithm).toLowerCase().replace('-', '');
  return createHash(alg).update(data).digest('hex');
}

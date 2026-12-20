// expo-crypto 테스트 스텁 — Node crypto 로 실제 SHA-256 hex 를 계산한다.
import { createHash, randomBytes } from 'node:crypto';

export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
export function getRandomBytes(size) {
  return new Uint8Array(randomBytes(size));
}
export async function digestStringAsync(algorithm, data) {
  const alg = algorithm === 'SHA-256' ? 'sha256' : String(algorithm).toLowerCase().replace('-', '');
  return createHash(alg).update(data).digest('hex');
}

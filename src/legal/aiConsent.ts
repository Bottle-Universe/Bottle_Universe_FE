// legal/aiConsent.ts — 외부 AI(Anthropic / BizRouter) 데이터 전송 명시적 동의 상태 (Apple 가이드라인 5.1.2(i)).
// 기기 로컬 저장소(storage)에 'granted' | 'denied' 를 영속 저장하고, 설정 화면에서 언제든 확인·철회할 수 있다.
import { useEffect, useState } from 'react';
import { storage } from '../data/storage';

export type AiConsentStatus = 'unset' | 'granted' | 'denied';

const KEY = 'bu:ai-consent:v1';
let current: AiConsentStatus = 'unset';
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => { listeners.forEach((fn) => fn()); };

export const getAiConsent = (): AiConsentStatus => current;
export const hasAiConsent = (): boolean => current === 'granted';
export const isAiConsentLoaded = (): boolean => loaded;

export async function loadAiConsent(): Promise<AiConsentStatus> {
  try {
    const raw = await storage.getItem(KEY);
    current = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    current = 'unset';
  }
  loaded = true;
  emit();
  return current;
}

export async function setAiConsent(status: 'granted' | 'denied'): Promise<AiConsentStatus> {
  current = status;
  loaded = true;
  emit();
  try { await storage.setItem(KEY, status); } catch { /* noop */ }
  return current;
}

export async function clearAiConsent(opts?: { strict?: boolean }): Promise<void> {
  current = 'unset';
  loaded = true;
  emit();
  if (opts?.strict) {
    await storage.removeItem(KEY);
    return;
  }
  try { await storage.removeItem(KEY); } catch { /* noop */ }
}

export function subscribeAiConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useAiConsent(): AiConsentStatus {
  const [status, setStatus] = useState<AiConsentStatus>(current);
  useEffect(() => {
    setStatus(current);
    const off = subscribeAiConsent(() => setStatus(current));
    if (!loaded) { void loadAiConsent(); }
    return off;
  }, []);
  return status;
}

// 테스트 전용 메모리 초기화
export function __resetAiConsentForTest(): void {
  current = 'unset';
  loaded = false;
  listeners.clear();
}

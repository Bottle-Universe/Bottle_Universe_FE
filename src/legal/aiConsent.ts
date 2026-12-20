// legal/aiConsent.ts — 외부 AI(Anthropic / BizRouter) 데이터 전송 명시적 동의 상태 (Apple 가이드라인 5.1.2(i)).
// 동의를 사용자별 키(로그인=user:<userId>, 비로그인=guest)로 분리 저장해 다른 계정 전환 시 반드시 다시 동의를 받는다.
// 철회(denied) 저장에 실패해도 메모리 상태는 즉시 'denied' 로 고정해 이후 전송을 차단한다.
import { useEffect, useState } from 'react';
import { storage } from '../data/storage';

export type AiConsentStatus = 'unset' | 'granted' | 'denied';

const KEY_PREFIX = 'bu:ai-consent:v2:';

export function aiConsentScopeFor(userId?: string | null): string {
  return userId && userId.trim() ? `user:${userId.trim()}` : 'guest';
}

const keyFor = (scope: string) => `${KEY_PREFIX}${scope}`;

let activeScope = 'guest';
let current: AiConsentStatus = 'unset';
let loaded = false;
let loadSeq = 0;
const listeners = new Set<() => void>();

const emit = () => { listeners.forEach((fn) => fn()); };

export const getAiConsentScope = (): string => activeScope;
export const getAiConsent = (): AiConsentStatus => current;
export const hasAiConsent = (expectedScope?: string): boolean =>
  current === 'granted' && (expectedScope === undefined || activeScope === expectedScope);
export const isAiConsentLoaded = (): boolean => loaded;

export async function setAiConsentScope(userId?: string | null): Promise<AiConsentStatus> {
  const nextScope = aiConsentScopeFor(userId);
  const seq = ++loadSeq;
  if (nextScope !== activeScope) {
    activeScope = nextScope;
    // 사용자 전환 즉시 메모리 동의를 미설정(차단)으로 초기화해 이전 계정의 동의가 새 계정 요청에 쓰이지 않게 한다.
    current = 'unset';
    loaded = false;
    emit();
  }
  let next: AiConsentStatus = 'unset';
  try {
    const raw = await storage.getItem(keyFor(nextScope));
    next = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    next = 'unset';
  }
  if (seq !== loadSeq || activeScope !== nextScope) return current;
  current = next;
  loaded = true;
  emit();
  return current;
}

export async function loadAiConsent(userId?: string | null): Promise<AiConsentStatus> {
  if (userId !== undefined) return setAiConsentScope(userId);
  const scope = activeScope;
  const seq = ++loadSeq;
  let next: AiConsentStatus = 'unset';
  try {
    const raw = await storage.getItem(keyFor(scope));
    next = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    next = 'unset';
  }
  if (seq !== loadSeq || activeScope !== scope) return current;
  current = next;
  loaded = true;
  emit();
  return current;
}

export async function setAiConsent(status: 'granted' | 'denied', userId?: string | null): Promise<AiConsentStatus> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  if (scope === activeScope) {
    // 철회(denied) 저장에 실패해도 메모리 상태는 즉시 'denied' 로 고정해 전송을 막는다.
    current = status;
    loaded = true;
    emit();
  }
  try {
    await storage.setItem(keyFor(scope), status);
  } catch {
    /* 저장 실패 시에도 메모리의 'denied' 차단 상태는 유지한다 */
  }
  return scope === activeScope ? current : status;
}

export async function clearAiConsent(userId?: string | null, opts?: { strict?: boolean }): Promise<void> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  if (scope === activeScope) {
    current = 'unset';
    loaded = true;
    emit();
  }
  if (opts?.strict) {
    await storage.removeItem(keyFor(scope));
    return;
  }
  try { await storage.removeItem(keyFor(scope)); } catch { /* noop */ }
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
  activeScope = 'guest';
  current = 'unset';
  loaded = false;
  loadSeq = 0;
  listeners.clear();
}

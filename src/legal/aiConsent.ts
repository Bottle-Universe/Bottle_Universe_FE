// legal/aiConsent.ts — 외부 AI(Anthropic / BizRouter) 데이터 전송 명시적 동의 상태 (Apple 가이드라인 5.1.2(i)).
// 동의를 사용자별 키(로그인=user:<userId>, 비로그인=guest)로 분리 저장해 다른 계정 전환 시 반드시 다시 동의를 받는다.
// 1) 읽기 세대 번호(loadSeq)로 철회·스코프 변경 이전에 시작된 늦은 저장소 읽기가 메모리를 덮어쓰지 못하게 한다.
// 2) 철회(denied) 저장이 실패한 사용자는 앱 실행 동안 메모리의 pinnedDeniedScopes 로 'denied' 를 고정한다.
// 3) 전송 가드(hasAiConsentForSession)는 현재 인증 세션 userId 와 동의 스코프가 일치하고 'granted' 일 때만 통과시킨다.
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
// 철회 저장에 실패한 스코프는 앱 실행 동안 다시 로그인해도 이전 granted 로 되살아나지 않게 고정한다.
const pinnedDeniedScopes = new Set<string>();
const listeners = new Set<() => void>();

const emit = () => { listeners.forEach((fn) => fn()); };

export const getAiConsentScope = (): string => activeScope;
export const getAiConsent = (): AiConsentStatus => current;
export const hasAiConsent = (expectedScope?: string): boolean =>
  current === 'granted' && (expectedScope === undefined || activeScope === expectedScope);
export const hasAiConsentForSession = (sessionUserId?: string | null): boolean =>
  hasAiConsent(aiConsentScopeFor(sessionUserId));
export const isAiConsentLoaded = (): boolean => loaded;

export async function setAiConsentScope(userId?: string | null): Promise<AiConsentStatus> {
  const nextScope = aiConsentScopeFor(userId);
  const seq = ++loadSeq;
  if (nextScope !== activeScope) {
    activeScope = nextScope;
    // 사용자 전환 즉시 메모리 동의를 차단 상태(고정 denied 또는 unset)로 전환해 이전 계정 동의가 새 계정 요청에 쓰이지 않게 한다.
    current = pinnedDeniedScopes.has(nextScope) ? 'denied' : 'unset';
    loaded = pinnedDeniedScopes.has(nextScope);
    emit();
  }
  if (pinnedDeniedScopes.has(nextScope)) {
    current = 'denied';
    loaded = true;
    emit();
    return current;
  }
  let next: AiConsentStatus = 'unset';
  try {
    const raw = await storage.getItem(keyFor(nextScope));
    next = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    next = 'unset';
  }
  if (seq !== loadSeq || activeScope !== nextScope) return current;
  current = pinnedDeniedScopes.has(nextScope) ? 'denied' : next;
  loaded = true;
  emit();
  return current;
}

export async function loadAiConsent(userId?: string | null): Promise<AiConsentStatus> {
  if (userId !== undefined) return setAiConsentScope(userId);
  const scope = activeScope;
  const seq = ++loadSeq;
  if (pinnedDeniedScopes.has(scope)) {
    current = 'denied';
    loaded = true;
    emit();
    return current;
  }
  let next: AiConsentStatus = 'unset';
  try {
    const raw = await storage.getItem(keyFor(scope));
    next = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    next = 'unset';
  }
  if (seq !== loadSeq || activeScope !== scope) return current;
  current = pinnedDeniedScopes.has(scope) ? 'denied' : next;
  loaded = true;
  emit();
  return current;
}

export async function setAiConsent(status: 'granted' | 'denied', userId?: string | null): Promise<AiConsentStatus> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  // 진행 중이던 저장소 읽기가 이 변경 이후 도착해 메모리를 덮어쓰지 않도록 세대 번호를 올린다.
  loadSeq += 1;
  if (scope === activeScope) {
    current = status;
    loaded = true;
    emit();
  }
  try {
    await storage.setItem(keyFor(scope), status);
    pinnedDeniedScopes.delete(scope);
  } catch {
    // 철회 저장이 실패하면 앱 실행 동안 해당 사용자의 동의를 denied 로 고정한다.
    if (status === 'denied') {
      pinnedDeniedScopes.add(scope);
    }
  }
  return scope === activeScope ? current : status;
}

export async function clearAiConsent(userId?: string | null, opts?: { strict?: boolean }): Promise<void> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  loadSeq += 1;
  if (scope === activeScope) {
    current = 'unset';
    loaded = true;
    emit();
  }
  if (opts?.strict) {
    await storage.removeItem(keyFor(scope));
    pinnedDeniedScopes.delete(scope);
    return;
  }
  try {
    await storage.removeItem(keyFor(scope));
    pinnedDeniedScopes.delete(scope);
  } catch { /* noop */ }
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
  pinnedDeniedScopes.clear();
  listeners.clear();
}

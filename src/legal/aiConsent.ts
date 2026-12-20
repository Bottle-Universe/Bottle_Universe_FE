// legal/aiConsent.ts — 외부 AI(Anthropic / BizRouter) 데이터 전송 명시적 동의 상태 (Apple 가이드라인 5.1.2(i)).
// 1) 사용자별 키(로그인=user:<userId>, 비로그인=guest)로 분리 저장한다.
// 2) 철회/동의 호출 시 await 전에 동기적으로 메모리 상태와 쓰기 버전(writeVersion)을 갱신한다.
//    저장소 읽기는 시작 시점의 writeVersion 이 현재와 같을 때만 반영한다.
// 3) 철회 저장에 실패한 스코프는 메모리(pinnedDeniedScopes)에 통합 고정해 앱 실행 동안 denied 를 유지한다.
// 4) 전송 가드(hasAiConsentForSession)는 이 메모리 상태만 보고 현재 인증 세션 userId 와 일치·granted 일 때만 통과시킨다.
import { useEffect, useState } from 'react';
import { storage } from '../data/storage';
import { runAuthExclusive } from '../auth/mutex';

export type AiConsentStatus = 'unset' | 'granted' | 'denied';

const KEY_PREFIX = 'bu:ai-consent:v2:';

export function aiConsentScopeFor(userId?: string | null): string {
  return userId && userId.trim() ? `user:${userId.trim()}` : 'guest';
}

const keyFor = (scope: string) => `${KEY_PREFIX}${scope}`;

let activeScope = 'guest';
let current: AiConsentStatus = 'unset';
let loaded = false;
// 쓰기·철회·스코프 전환마다 동기적으로 증가한다. 저장소 읽기는 시작 시점 버전과 같을 때만 반영된다.
let writeVersion = 0;
// 철회 저장 실패 등으로 앱 실행 동안 denied 로 고정된 스코프 집합(메모리 상태의 일부).
const pinnedDeniedScopes = new Set<string>();
const listeners = new Set<() => void>();

const emit = () => { listeners.forEach((fn) => fn()); };

export const getAiConsentScope = (): string => activeScope;
export const getAiConsent = (): AiConsentStatus =>
  pinnedDeniedScopes.has(activeScope) ? 'denied' : current;

export const hasAiConsent = (expectedScope?: string): boolean => {
  const scope = expectedScope ?? activeScope;
  if (pinnedDeniedScopes.has(scope)) return false;
  return activeScope === scope && current === 'granted';
};

export const hasAiConsentForSession = (sessionUserId?: string | null): boolean =>
  hasAiConsent(aiConsentScopeFor(sessionUserId));

export const isAiConsentLoaded = (): boolean => loaded;

async function readScopeFromStorage(scope: string, startVersion: number): Promise<AiConsentStatus> {
  if (pinnedDeniedScopes.has(scope)) {
    if (activeScope === scope) {
      current = 'denied';
      loaded = true;
      emit();
    }
    return 'denied';
  }
  let next: AiConsentStatus = 'unset';
  try {
    const raw = await storage.getItem(keyFor(scope));
    next = raw === 'granted' || raw === 'denied' ? raw : 'unset';
  } catch {
    next = 'unset';
  }
  // 읽기 시작 시점 이후 쓰기/철회/스코프 전환이 한 번이라도 있었으면 늦은 읽기 결과를 버린다.
  if (writeVersion !== startVersion || activeScope !== scope) {
    return getAiConsent();
  }
  current = pinnedDeniedScopes.has(scope) ? 'denied' : next;
  loaded = true;
  emit();
  return current;
}

export function setAiConsentScope(userId?: string | null): Promise<AiConsentStatus> {
  const nextScope = aiConsentScopeFor(userId);
  // await 전에 동기적으로 스코프·메모리 상태·버전을 전환한다(전송 가드가 즉시 새 스코프를 본다).
  const startVersion = ++writeVersion;
  if (nextScope !== activeScope) {
    activeScope = nextScope;
    current = pinnedDeniedScopes.has(nextScope) ? 'denied' : 'unset';
    loaded = pinnedDeniedScopes.has(nextScope);
    emit();
  }
  return runAuthExclusive(() => readScopeFromStorage(nextScope, startVersion));
}

export function loadAiConsent(userId?: string | null): Promise<AiConsentStatus> {
  if (userId !== undefined) return setAiConsentScope(userId);
  const scope = activeScope;
  const startVersion = writeVersion;
  return runAuthExclusive(() => readScopeFromStorage(scope, startVersion));
}

export function setAiConsent(status: 'granted' | 'denied', userId?: string | null): Promise<AiConsentStatus> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  // await 전에 동기적으로 메모리 상태를 갱신하고 쓰기 버전을 올린다.
  const myVersion = ++writeVersion;
  if (status === 'denied') {
    pinnedDeniedScopes.add(scope);
  } else {
    pinnedDeniedScopes.delete(scope);
  }
  if (scope === activeScope) {
    current = status;
    loaded = true;
    emit();
  }
  return runAuthExclusive(async () => {
    try {
      await storage.setItem(keyFor(scope), status);
      if (status === 'denied' && writeVersion === myVersion) {
        // 저장에 성공했으므로 영속 저장소와 일치 — pinned 해제(이미 저장소도 denied)
        pinnedDeniedScopes.delete(scope);
      }
    } catch {
      // 철회 저장이 실패하면 pinnedDeniedScopes 에 그대로 남겨 앱 실행 동안 denied 를 유지한다.
      if (status === 'denied' && writeVersion === myVersion) {
        pinnedDeniedScopes.add(scope);
      }
    }
    return scope === activeScope ? getAiConsent() : status;
  });
}

// runAuthExclusive 내부(탈퇴 정리)에서 데드락 없이 호출하는 내부 초기화 헬퍼.
export async function _clearAiConsentUnsafe(userId?: string | null, opts?: { strict?: boolean }): Promise<void> {
  const scope = userId !== undefined ? aiConsentScopeFor(userId) : activeScope;
  writeVersion += 1;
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

export function clearAiConsent(userId?: string | null, opts?: { strict?: boolean }): Promise<void> {
  return runAuthExclusive(() => _clearAiConsentUnsafe(userId, opts));
}

export function subscribeAiConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useAiConsent(): AiConsentStatus {
  const [status, setStatus] = useState<AiConsentStatus>(() => getAiConsent());
  useEffect(() => {
    setStatus(getAiConsent());
    const off = subscribeAiConsent(() => setStatus(getAiConsent()));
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
  writeVersion = 0;
  pinnedDeniedScopes.clear();
  listeners.clear();
}

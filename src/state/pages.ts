// 서브 화면의 부모 — 닫으면 돌아갈 화면. 설정에서 연 인사이트 콘솔은 설정으로 돌아간다.
// 나머지 서브 화면은 탭 화면(null)으로 돌아간다(상세는 backTo 로 따로 정한다).
import type { BUState } from './store';

export function parentPage(page: BUState['page']): BUState['page'] {
  return page === 'insights' ? 'settings' : null;
}

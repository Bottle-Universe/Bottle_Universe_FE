// 메모리 expo-file-system 테스트 스텁 — SDK 58 File 클래스의 exists / delete 동작과 삭제 실패를 시뮬레이션한다.
export const files = new Set();
export const deleted = [];
export const failDelete = new Set();

export const __reset = () => {
  files.clear();
  deleted.length = 0;
  failDelete.clear();
};

export const Paths = {
  cache: { uri: 'file:///cache/' },
  document: { uri: 'file:///documents/' },
};

export class File {
  constructor(uri) {
    this.uri = uri;
  }
  get exists() {
    return files.has(this.uri);
  }
  delete() {
    if (failDelete.has(this.uri)) throw new Error(`delete failed: ${this.uri}`);
    files.delete(this.uri);
    deleted.push(this.uri);
  }
}

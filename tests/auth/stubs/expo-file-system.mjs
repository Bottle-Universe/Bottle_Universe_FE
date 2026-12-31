// 메모리 expo-file-system 테스트 스텁 — SDK 58 File·Directory 클래스의 exists / delete 동작과 삭제 실패를 시뮬레이션한다.
export const files = new Set();
export const folders = new Set();
export const deleted = [];
export const failDelete = new Set();

export const __reset = () => {
  files.clear();
  folders.clear();
  deleted.length = 0;
  failDelete.clear();
};

// 조각으로 읽는 파일 — uri 에 바이트를 넣어 두면 open 으로 읽는다. reads 는 읽은 횟수, open 은 닫지 않은 파일 수
export const FileMode = { ReadOnly: 'r' };
export const contents = new Map();
export const handles = { reads: 0, open: 0 };

export const Paths = {
  cache: { uri: 'file:///cache/' },
  document: { uri: 'file:///documents/' },
};

const join = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.uri).replace(/\/+$/, '')).join('/');

// 기기에서처럼 폴더가 없으면 쓰지 못한다
export const write = (uri) => {
  if (!folders.has(uri.replace(/[^/]+$/, ''))) throw new Error(`no folder: ${uri}`);
  files.add(uri);
};

export class Directory {
  constructor(...parts) {
    this.uri = `${join(parts)}/`;
  }
  get exists() {
    return folders.has(this.uri);
  }
  create() {
    for (let uri = this.uri; uri.length > Paths.cache.uri.length; uri = uri.replace(/[^/]+\/$/, '')) folders.add(uri);
  }
  delete() {
    for (const set of [files, folders]) for (const uri of [...set]) if (uri.startsWith(this.uri)) set.delete(uri);
  }
}

export class File {
  constructor(...parts) {
    this.uri = parts.length > 1 ? join(parts) : parts[0];
  }
  static async downloadFileAsync(_url, to) {
    write(to.uri);
    return to;
  }
  get exists() {
    return files.has(this.uri);
  }
  open(mode) {
    const bytes = contents.get(this.uri);
    if (!bytes || mode !== FileMode.ReadOnly) throw new Error(`cannot open: ${this.uri}`);
    let at = 0;
    handles.open++;
    return {
      readBytes: async (length) => { handles.reads++; const part = bytes.slice(at, at + length); at += part.length; return part; },
      close: () => { handles.open--; },
    };
  }
  delete() {
    if (failDelete.has(this.uri)) throw new Error(`delete failed: ${this.uri}`);
    files.delete(this.uri);
    deleted.push(this.uri);
  }
}

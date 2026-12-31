// pieces.ts — 앱에 든 큰 글 파일(나라별 도감, 이름 목록)을 조각으로 잘라 읽기. 통째로 읽으면 글자로 바꾸는 동안 화면이 멈춘다.
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { File, FileMode } from 'expo-file-system';

const PIECE = 64 * 1024;

// 파일의 글을 앞에서부터 차례로 넘긴다. take 가 false 를 돌려주면 그친다. 끝까지 읽으면 end 로 알려 준다
export async function readPieces(mod: number, take: (text: string, end: boolean) => boolean | void): Promise<void> {
  const asset = Asset.fromModule(mod);
  if (!asset.downloaded) await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  if (Platform.OS === 'web') { // 웹에는 파일을 잘라 읽는 기능이 없다
    const res = await fetch(uri);
    if (!res.ok) throw new Error(`asset ${res.status}`); // 오류 화면을 데이터로 읽지 않게
    take(await res.text(), true);
    return;
  }
  const file = new File(uri).open(FileMode.ReadOnly), text = new TextDecoder(); // 조각의 끝에서 잘린 글자는 다음 조각과 이어 준다
  try {
    for (let end = false; !end;) {
      const bytes = await file.readBytes(PIECE);
      end = !bytes.length;
      if (take(text.decode(bytes, { stream: !end }), end) === false) return;
    }
  } finally { file.close(); }
}

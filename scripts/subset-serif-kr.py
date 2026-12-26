# 인트로·로그인 부제와 온보딩용 한글 명조(assets/fonts/BUSerifKR-Regular.ttf) 생성기.
# 나눔명조(3MB)에서 상용 한글 2,350자(KS X 1001)와 낱자, 영문·문장부호만 남기고 힌팅을 뺀다(약 1MB).
# 낱자(ㄱ–ㅣ)는 온보딩에서 이름을 쓰는 동안 잠깐 보인다 — 없으면 그 글자만 다른 글꼴로 바뀌어 튄다.
# 나눔 글꼴은 OFL 예약 이름(Nanum, NanumMyeongjo 등)이 있어 수정본은 이름을 BUSerifKR로 바꾼다.
#
#   python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools
#   npm pack @expo-google-fonts/nanum-myeongjo && tar -xzf expo-google-fonts-nanum-myeongjo-*.tgz
#   /tmp/fontvenv/bin/python scripts/subset-serif-kr.py package/400Regular/NanumMyeongjo_400Regular.ttf assets/fonts/BUSerifKR-Regular.ttf
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, out = sys.argv[1], sys.argv[2]
hangul = []
for hi in range(0xB0, 0xC9):
    for lo in range(0xA1, 0xFF):
        try:
            hangul.append(bytes([hi, lo]).decode('euc-kr'))
        except UnicodeDecodeError:
            pass
hangul = [c for c in hangul if '가' <= c <= '힣']
codes = set(map(ord, hangul)) | set(range(0x3131, 0x3164)) | set(range(0x20, 0x7F)) | {
    0xA0, 0xB7, 0xD7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2192}

font = TTFont(src)
opts = subset.Options()
opts.name_IDs = ['*']
opts.name_languages = ['*']
opts.layout_features = ['*']
opts.notdef_outline = True
opts.hinting = False  # 고해상도 휴대폰 화면은 힌팅을 쓰지 않는다
sub = subset.Subsetter(opts)
sub.populate(unicodes=codes)
sub.subset(font)

NAME = 'BUSerifKR'
for r in font['name'].names:
    if r.nameID in (1, 4, 6, 16):
        r.string = NAME
    elif r.nameID == 3:
        r.string = NAME + '-Regular-subset'
font['name'].setName('This Font Software is licensed under the SIL Open Font License, Version 1.1. '
                     'Subset of NanumMyeongjo (KS X 1001 Hangul + Latin), renamed per OFL Reserved Font Name terms.',
                     13, 3, 1, 0x409)
font['name'].setName('https://openfontlicense.org', 14, 3, 1, 0x409)
font.save(out)
print(f'{len(hangul)} hangul + latin -> {out}')

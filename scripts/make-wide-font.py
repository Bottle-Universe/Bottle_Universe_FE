# 내 우주 영상의 넓은 제목 글꼴(assets/fonts/BUWide*.ttf) 생성기.
# 로마자와 숫자는 Archivo 를 가장 넓은 폭(125%)으로 굳히고, 한글은 페이퍼로지를 그에 어울리게 가로로 10% 넓힌다. 두 글꼴은 한 줄에 섞어 쓴다(src/recap/marks.ts).
# 둘 다 OFL 이라 고쳐 쓸 수 있고, 원래 글꼴과 헷갈리지 않게 이름을 BUWideLatin · BUWideHangul 로 바꾼다. 영상에서는 쓰지 않는 세로쓰기 정보와 글리프 이름은 뺀다.
#
#   python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli
#   curl -LO https://cdn.jsdelivr.net/npm/@fontsource-variable/archivo@6.0.1/files/archivo-latin-wdth-normal.woff2
#   for w in 6SemiBold 8ExtraBold 9Black; do curl -LO "https://cdn.jsdelivr.net/gh/projectnoonnu/2408-3@1.0/Paperlogy-$w.woff2"; done
#   /tmp/fontvenv/bin/python scripts/make-wide-font.py <받아 둔 폴더> assets/fonts
import sys
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, out = sys.argv[1], sys.argv[2]
WIDER = 1.1


def save(font, family, weight):
    name = f'{family}-{weight}'
    for r in font['name'].names:
        if r.nameID in (1, 16):
            r.string = family
        elif r.nameID in (2, 17):
            r.string = weight
        elif r.nameID in (3, 4, 6):
            r.string = name
    for tag in ('vhea', 'vmtx', 'FFTM', 'STAT'):
        if tag in font:
            del font[tag]
    font['post'].formatType = 3.0
    font.flavor = None
    font.save(f'{out}/{name}.ttf')


for wght, weight in ((680, 'SemiBold'), (800, 'ExtraBold'), (900, 'Black')):
    save(instancer.instantiateVariableFont(TTFont(f'{src}/archivo-latin-wdth-normal.woff2'), {'wdth': 125, 'wght': wght}), 'BUWideLatin', weight)

for file, weight in (('6SemiBold', 'SemiBold'), ('8ExtraBold', 'ExtraBold'), ('9Black', 'Black')):
    font = TTFont(f'{src}/Paperlogy-{file}.woff2')
    glyphs, wide = font.getGlyphSet(), {}
    for g in font.getGlyphOrder():
        shape, pen = DecomposingRecordingPen(glyphs), TTGlyphPen(None)
        glyphs[g].draw(shape)
        shape.replay(TransformPen(pen, (WIDER, 0, 0, 1, 0, 0)))
        wide[g] = pen.glyph()
    for g, shape in wide.items():
        font['glyf'][g] = shape
        advance, left = font['hmtx'][g]
        font['hmtx'][g] = (round(advance * WIDER), round(left * WIDER))
    save(font, 'BUWideHangul', weight)

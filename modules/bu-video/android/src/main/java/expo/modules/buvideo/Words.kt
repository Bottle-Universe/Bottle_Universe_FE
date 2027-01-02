package expo.modules.buvideo

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.icu.text.BreakIterator
import android.os.Build
import com.facebook.react.common.assets.ReactFontManager
import expo.modules.kotlin.typedarray.Uint8Array
import java.io.File
import java.nio.ByteBuffer
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max

// 글자와 그림 — 영상에 쓸 글자의 폭을 재고 모양을 그린다. 픽셀은 모두 위쪽 행부터 담는다.
internal class Words(private val context: Context) {
  // 한 글꼴로 이어 쓰는 대목. whole: 앞뒤 글자에 따라 모양이 바뀌는 문자라 글자를 떼어 놓지 않는다
  private class Run(val text: String, val face: Typeface, val whole: Boolean)

  private fun paint(size: Double) = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply {
    textSize = size.toFloat()
    hinting = Paint.HINTING_OFF
    textLocale = Locale.JAPANESE // 넓은 제목 글꼴에 없는 한자는 거의 일본 술의 이름이다
    fontFeatureSettings = "'liga' 0, 'clig' 0" // 글자 사이를 따로 벌리므로 두 글자를 하나로 붙이지 않는다
  }

  // ── 글꼴 ── 앱이 읽어 둔 글꼴의 이름. 본문 글꼴은 App.tsx 에서 줄표 없이 부른다
  private fun own(name: String): Typeface? {
    val fonts = ReactFontManager.getInstance()
    val known = listOf(name, name.replace("-", "")).firstOrNull { it in fonts.customFontFamilies } ?: return null
    return fonts.getTypeface(known, Typeface.NORMAL, context.assets)
  }
  private val bold = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
  private val serif = Typeface.create(Typeface.SERIF, Typeface.BOLD)

  // 글꼴을 쉼표로 여럿 적으면 앞에서부터 그 글자가 있는 것을 쓴다. Paint.hasGlyph 는 기기의 글꼴까지 뒤져 늘 있다고 하므로, 우리 글꼴에 든 글자(assets/fonts)를 여기에 적어 둔다
  private fun holds(name: String, c: Int): Boolean = when {
    name.startsWith("BUWideLatin") -> c in 0x20..0x7e || c in 0xa0..0xff || c in 0x1ea4..0x1ead || c in 0x1ed0..0x1ed9 || c in 0x2018..0x201a || c in 0x201c..0x201e || c in MARKS
    name.startsWith("BUWideHangul") -> c in 0xac00..0xd7a3 || c in 0x3131..0x3163 || c in 0x3008..0x3011 || c in 0x2460..0x2473 || c in 0x2160..0x216b || c in 0x2190..0x2199 || c == 0x132 || c == 0x133 || c in 0x174..0x178 || c == 0x2010 || c == 0x203b || c == 0x2116
    else -> true
  }
  private fun faces(font: String): List<Pair<String, Typeface>> = font.split(",").map { name ->
    name to (own(name) ?: if (name.startsWith("Georgia") || name.startsWith("HiraMin")) serif else bold)
  }

  private fun clusters(text: String): List<String> {
    val cut = BreakIterator.getCharacterInstance(Locale.ROOT)
    cut.setText(text)
    val out = ArrayList<String>()
    var from = cut.first()
    var to = cut.next()
    while (to != BreakIterator.DONE) { out.add(text.substring(from, to)); from = to; to = cut.next() }
    return out
  }
  private fun runs(text: String, font: String): List<Run> {
    val faces = faces(font)
    val out = ArrayList<Run>()
    for (part in clusters(text)) {
      val c = part.codePointAt(0)
      val whole = c in 0x0590..0x10ff || c in 0x1780..0x18af
      val face = (faces.firstOrNull { (name, _) -> holds(name, c) } ?: faces.last()).second
      val last = out.lastOrNull()
      if (last != null && last.face === face && last.whole == whole) out[out.lastIndex] = Run(last.text + part, face, whole) else out.add(Run(part, face, whole))
    }
    return out
  }

  fun measure(text: String, font: String, size: Double = 100.0): Double {
    val p = paint(size)
    return runs(text, font).sumOf { p.typeface = it.face; p.measureText(it.text).toDouble() }
  }

  // 글자 한 줄의 윤곽. 첫 글자가 놓이는 점이 0이고 아래가 +다
  private fun outline(text: String, font: String, size: Double, tracking: Double): Path {
    val p = paint(size)
    val path = Path()
    val one = Path()
    var x = 0f
    for (run in runs(text, font)) {
      p.typeface = run.face
      val wide = FloatArray(run.text.length)
      p.getTextWidths(run.text, wide) // 줄 전체로 잰 폭이라 글자끼리 당겨 앉는 것까지 들어 있다
      var k = 0
      for (part in if (run.whole) listOf(run.text) else clusters(run.text)) {
        p.getTextPath(part, 0, part.length, x, 0f, one)
        path.addPath(one)
        repeat(part.length) { x += wide[k++] }
        x += tracking.toFloat()
      }
    }
    return path
  }

  // 한 점에 두 바이트씩 — 첫째는 글자, 둘째는 그 윤곽을 따라 두른 테두리. [폭, 높이, 왼쪽, 밑줄]
  fun glyph(text: String, font: String, size: Double, tracking: Double, stroke: Double, pixels: Uint8Array): List<Int> {
    val path = outline(text, font, size, tracking)
    val box = RectF()
    @Suppress("DEPRECATION")
    path.computeBounds(box, true)
    if (path.isEmpty || box.isEmpty) return emptyList()
    val pad = ceil(stroke / 2).toInt() + 3
    val left = pad + ceil(-box.left).toInt()
    val base = pad + ceil(-box.top).toInt()
    val w = left + ceil(box.right).toInt() + pad
    val h = base + ceil(box.bottom).toInt() + pad
    if (w <= 0 || h <= 0 || pixels.byteLength.toLong() < w.toLong() * h * 2) return emptyList()
    val out = ByteArray(w * h * 2)
    val sheet = Bitmap.createBitmap(w, h, Bitmap.Config.ALPHA_8)
    try {
      val canvas = Canvas(sheet)
      canvas.translate(left.toFloat(), base.toFloat())
      val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = stroke.toFloat(); strokeJoin = Paint.Join.ROUND }
      val row = sheet.rowBytes
      val read = ByteBuffer.allocate(row * h)
      for (part in 0 until if (stroke > 0) 2 else 1) {
        if (part == 1) sheet.eraseColor(0)
        ink.style = if (part == 0) Paint.Style.FILL else Paint.Style.STROKE
        canvas.drawPath(path, ink)
        read.rewind()
        sheet.copyPixelsToBuffer(read)
        val from = read.array()
        for (y in 0 until h) { var to = 2 * y * w + part; for (x in y * row until y * row + w) { out[to] = from[x]; to += 2 } }
      }
    } finally { sheet.recycle() }
    pixels.write(out, 0, out.size)
    return listOf(w, h, left, base)
  }

  // ── 그림 ── 큰 사진은 읽을 때부터 줄여 메모리를 아낀다
  fun picture(file: File, texts: List<TextItem>, pixels: Uint8Array, limit: Int): List<Int> {
    val image = decode(file, limit) ?: return emptyList()
    try {
      val w = image.width
      val h = image.height
      if (pixels.byteLength.toLong() < w.toLong() * h * 4) return emptyList()
      val canvas = Canvas(image)
      for (t in texts) draw(canvas, t)
      val read = ByteBuffer.allocate(image.rowBytes * h)
      image.copyPixelsToBuffer(read) // ARGB_8888 은 메모리에 앞곱 RGBA 로 놓여 있다
      if (image.rowBytes == w * 4) pixels.write(read.array(), 0, w * h * 4)
      else { val row = ByteArray(w * 4); val tight = ByteArray(w * h * 4); for (y in 0 until h) { read.position(y * image.rowBytes); read.get(row); row.copyInto(tight, y * w * 4) }; pixels.write(tight, 0, tight.size) }
      return listOf(w, h)
    } finally { image.recycle() }
  }
  private fun decode(file: File, limit: Int): Bitmap? = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
        val long = max(info.size.width, info.size.height)
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.isMutableRequired = true
        decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
        if (long > limit) decoder.setTargetSize(max(1, info.size.width * limit / long), max(1, info.size.height * limit / long))
      }.let { if (it.config == Bitmap.Config.ARGB_8888) it else it.copy(Bitmap.Config.ARGB_8888, true) }
    } else {
      val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(file.path, size)
      val long = max(size.outWidth, size.outHeight)
      var step = 1
      while (long / (step * 2) >= limit) step *= 2
      BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = step; inMutable = true; inPreferredConfig = Bitmap.Config.ARGB_8888 })?.let {
        val now = max(it.width, it.height)
        if (now <= limit) it else Bitmap.createScaledBitmap(it, max(1, it.width * limit / now), max(1, it.height * limit / now), true).copy(Bitmap.Config.ARGB_8888, true)
      }
    }
  } catch (_: Exception) { null } // 읽지 못하면 쓰는 쪽이 다른 그림을 고른다

  // 글자 한 줄. x, y 는 글자의 한가운데
  private fun draw(canvas: Canvas, t: TextItem) {
    val p = paint(t.size).apply { typeface = faces(t.font).first().second }
    val line = p.fontMetrics
    val at = Path(outline(t.text, t.font, t.size, 0.0)).apply { offset((t.x - measure(t.text, t.font, t.size) / 2).toFloat(), (t.y - (line.ascent + line.descent) / 2).toFloat()) }
    canvas.drawPath(at, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = (t.color.toIntOrNull(16) ?: 0xffffff) or (0xff shl 24) })
  }

  private companion object {
    val MARKS = setOf(0x131, 0x152, 0x153, 0x1ea0, 0x1ea1, 0x1eb8, 0x1eb9, 0x1ebe, 0x1ebf, 0x1ec0, 0x1ec1, 0x1ec2, 0x1ec3, 0x1ec4, 0x1ec5, 0x1ec6, 0x1ec7, 0x1ecc, 0x1ecd, 0x2009, 0x2013, 0x2014, 0x2022, 0x2026, 0x2032, 0x2033, 0x2039, 0x203a, 0x2044, 0x20ac, 0x2122, 0x2212, 0x2215)
  }
}

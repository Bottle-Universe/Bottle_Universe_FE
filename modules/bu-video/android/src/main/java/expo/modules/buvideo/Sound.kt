package expo.modules.buvideo

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

private const val HZ = 48_000
private const val PACKET = 1024 // AAC 한 토막의 길이(샘플)

// 내 우주 영상의 배경 음악 — 악보(src/recap/score.ts)대로 소리 조각을 모두 섞고 AAC 로 압축해 둔다. 영상을 쓰는 동안 시각에 맞춰 넣는다.
// 섞는 방법과 값은 iOS(Sound.swift)와 같다.
internal class Sound(file: File, notes: List<NoteItem>, hall: List<Double>, private val seconds: Double) {
  private val bytes: ByteArray
  private val ends: IntArray // 토막마다 bytes 에서 끝나는 자리
  val format: MediaFormat

  init {
    val count = (seconds * HZ).roundToInt()
    require(seconds <= 600 && count > 0 && hall.size == 2 && (hall + notes.flatMap { it.all }).all { abs(it) < 1e6 }) { "bad notes" }
    val tape = Tape.read(file)
    val start = (hall[0] * HZ).roundToInt()
    val tail = (hall[1] * HZ).roundToInt()
    require(start >= 0 && tail > 0 && start + tail <= tape.size / 2) { "no hall" }
    val fft = Fft(19)
    val crew = Executors.newFixedThreadPool(2) // 왼쪽과 오른쪽은 서로 상관없이 섞을 수 있다
    val sides = try { (0..1).map { side -> crew.submit(Callable { lay(notes, tape, side, count, start, tail, fft) }) }.map { it.get() } } finally { crew.shutdownNow() }
    val made = encode(master(sides[0], sides[1], seconds))
    bytes = made.first
    ends = made.second
    format = made.third
  }

  // 영상에 넣기 — from 번째 토막부터 time(µs)까지 울릴 것을 넣고, 다음에 넣을 차례를 돌려준다
  fun feed(muxer: MediaMuxer, track: Int, from: Int, time: Long): Int {
    val info = MediaCodec.BufferInfo()
    val all = ByteBuffer.wrap(bytes)
    val last = (seconds * 1e6).toLong()
    var k = from
    while (k < ends.size) {
      val at = k.toLong() * PACKET * 1_000_000 / HZ
      if (at > time || at >= last) break
      val head = if (k == 0) 0 else ends[k - 1]
      info.set(head, ends[k] - head, at, MediaCodec.BUFFER_FLAG_KEY_FRAME)
      muxer.writeSampleData(track, all, info)
      k++
    }
    return k
  }

  // ── 섞기 ── 음을 제자리에 하나씩 놓는다. 홀로 보낼 소리는 따로 모아 마지막에 한꺼번에 울린다
  private fun lay(notes: List<NoteItem>, tape: ShortArray, side: Int, count: Int, hall: Int, tail: Int, fft: Fft): FloatArray {
    val dry = FloatArray(count)
    val wet = FloatArray(count)
    val last = tape.size / 2 - 3
    for (note in notes) {
      val start = (note.at * HZ).roundToInt()
      val from = note.from * HZ
      val long = min((note.long * HZ).roundToInt(), count - start)
      if (start < 0 || long <= 0 || from < 1 || note.rate <= 0) continue
      val angle = (note.pan + 1) * PI / 4
      val gain = (note.gain * sqrt(2.0) * (if (side == 0) cos(angle) else sin(angle)) / 32768).toFloat()
      val send = note.wet.toFloat()
      val attack = max(1.0, note.attack * HZ).toFloat()
      val release = max(1.0, note.release * HZ).toFloat()
      val high = if (note.high > 0) Filter(note.high, false) else null
      val low = if (note.low > 0) Filter(note.low, true) else null
      for (i in 0 until long) {
        val at = from + i * note.rate
        val k = at.toInt()
        if (k > last) break
        val f = (at - k).toFloat()
        val p = 2 * k + side
        val a = tape[p - 2].toFloat()
        val b = tape[p].toFloat()
        val c = tape[p + 2].toFloat()
        val d = tape[p + 4].toFloat()
        val cubic = 0.5f * (d - a) + 1.5f * (b - c)
        val square = a - 2.5f * b + 2 * c - 0.5f * d
        val slope = 0.5f * (c - a) // 샘플 사이를 매끄러운 곡선으로 잇는다
        var v = ((cubic * f + square) * f + slope) * f + b
        if (high != null) v = high.pass(v)
        if (low != null) v = low.pass(v)
        v *= gain * min(min(1f, (i + 1) / attack), (long - i) / release)
        dry[start + i] += v
        wet[start + i] += v * send
      }
    }
    echo(wet, dry, tape, side, hall, tail, fft)
    return dry
  }

  // 낮은 소리나 높은 소리를 덜어 낸다 (RBJ Audio EQ Cookbook)
  private class Filter(cut: Double, passHigh: Boolean) {
    private val b0: Float
    private val b1: Float
    private val a1: Float
    private val a2: Float
    private var z1 = 0f
    private var z2 = 0f
    init {
      val w = 2 * PI * min(cut, HZ * 0.49) / HZ
      val c = cos(w)
      val alpha = sin(w) / sqrt(2.0)
      val a0 = 1 + alpha
      val edge = (if (passHigh) 1 + c else 1 - c) / a0
      b0 = (edge / 2).toFloat()
      b1 = (if (passHigh) -edge else edge).toFloat()
      a1 = (-2 * c / a0).toFloat()
      a2 = ((1 - alpha) / a0).toFloat()
    }
    fun pass(x: Float): Float {
      val y = b0 * x + z1
      z1 = b1 * x - a1 * y + z2
      z2 = b0 * x - a2 * y
      return y
    }
  }

  // 소리를 홀에 울려 out 에 더한다 — 토막마다 주파수로 바꿔 홀의 울림을 곱하고, 길어진 꼬리를 겹쳐 더한다.
  // 홀의 울림은 실수라, 토막 둘을 실수부와 허수부에 하나씩 실으면 한 번에 둘을 울릴 수 있다
  private fun echo(x: FloatArray, out: FloatArray, tape: ShortArray, side: Int, hall: Int, tail: Int, fft: Fft) {
    val size = fft.size
    val block = size - tail
    require(block > 0) { "long hall" }
    val fr = FloatArray(size)
    val fi = FloatArray(size)
    for (i in 0 until tail) fr[i] = tape[2 * (hall + i) + side] / 32768f
    fft.turn(fr, fi)
    val re = FloatArray(size)
    val im = FloatArray(size)
    for (start in x.indices step 2 * block) {
      val next = start + block
      re.fill(0f)
      im.fill(0f)
      x.copyInto(re, 0, start, min(x.size, next))
      if (next < x.size) x.copyInto(im, 0, next, min(x.size, next + block))
      fft.turn(re, im)
      for (i in 0 until size) { // 되돌릴 때 실수부와 허수부를 바꿔 넣으면 같은 함수로 거꾸로 돌릴 수 있다
        val r = re[i] * fr[i] - im[i] * fi[i]
        im[i] = re[i] * fi[i] + im[i] * fr[i]
        re[i] = r
      }
      fft.turn(im, re)
      val scale = 1f / size
      for (i in 0 until min(size, x.size - start)) out[start + i] += re[i] * scale
      for (i in 0 until min(size, x.size - next)) out[next + i] += im[i] * scale
    }
  }

  // 길이가 2의 거듭제곱인 푸리에 변환. 표는 읽기만 하므로 두 줄에서 함께 써도 된다
  private class Fft(private val power: Int) {
    val size = 1 shl power
    private val c = FloatArray(size / 2) { cos(2 * PI * it / size).toFloat() }
    private val s = FloatArray(size / 2) { -sin(2 * PI * it / size).toFloat() }
    fun turn(re: FloatArray, im: FloatArray) {
      for (i in 0 until size) {
        val j = Integer.reverse(i) ushr (32 - power)
        if (j > i) { val a = re[i]; re[i] = re[j]; re[j] = a; val b = im[i]; im[i] = im[j]; im[j] = b }
      }
      var half = 1
      while (half < size) {
        val step = size / (2 * half)
        var base = 0
        while (base < size) {
          var w = 0
          for (i in base until base + half) {
            val j = i + half
            val r = re[j] * c[w] - im[j] * s[w]
            val m = re[j] * s[w] + im[j] * c[w]
            re[j] = re[i] - r
            im[j] = im[i] - m
            re[i] += r
            im[i] += m
            w += step
          }
          base += 2 * half
        }
        half *= 2
      }
    }
  }

  // ── 마무리 ── 처음과 끝을 여닫고, 큰 대목을 살짝 눌러 고르게 한 뒤, 늘 같은 크기로 키우고 넘치는 봉우리만 막는다
  private fun master(left: FloatArray, right: FloatArray, seconds: Double): ShortArray {
    val loud = 1.5f // 다 만든 영상이 -14.5 LUFS 안팎이 되는 값
    val n = left.size
    val top = 10f.pow(-1.6f / 20)
    val look = 192 // 봉우리의 한계 · 봉우리를 미리 알아채는 만큼(4ms)
    val up = (1 - exp(-1 / (0.03 * HZ))).toFloat() // 큰 소리를 알아채는 빠르기
    val down = (1 - exp(-1 / (0.3 * HZ))).toFloat() // 놓아주는 빠르기
    val peak = FloatArray(n)
    var level = 0f
    for (i in 0 until n) {
      val t = i.toDouble() / HZ
      val gate = (min(1.0, t / 0.02) * (if (seconds - t >= 0.7) 1.0 else max(0.0, (seconds - t) / 0.7).pow(1.5))).toFloat()
      val l = left[i] * gate
      val r = right[i] * gate
      val energy = (l * l + r * r) / 2
      level += (energy - level) * (if (energy > level) up else down)
      val gain = loud * (if (level > 0.01f) (level / 0.01f).pow(-0.1875f) else 1f) // -20dB 를 넘는 만큼을 1.6 분의 1로
      left[i] = l * gain
      right[i] = r * gain
      peak[i] = max(abs(left[i]), abs(right[i]))
    }
    val press = (1 - exp(-4.0 / look)).toFloat()
    val loosen = (1 - exp(-1 / (0.12 * HZ))).toFloat()
    val out = ShortArray(n * 2)
    val line = IntArray(look + 2) // 앞으로 look 샘플 안의 봉우리들. 큰 것부터 차례로 남는다
    var head = 0
    var size = 0
    var seen = 0
    var hold = 1f
    for (i in 0 until n) {
      while (seen < min(n, i + look + 1)) {
        while (size > 0 && peak[line[(head + size - 1) % line.size]] <= peak[seen]) size--
        line[(head + size++) % line.size] = seen++
      }
      val want = min(1f, top / max(peak[line[head]], 1e-9f))
      hold += (want - hold) * (if (want < hold) press else loosen)
      val gain = min(hold, top / max(peak[i], 1e-9f)) * 32767
      out[2 * i] = (left[i] * gain).roundToInt().toShort()
      out[2 * i + 1] = (right[i] * gain).roundToInt().toShort()
      if (line[head] == i) { head = (head + 1) % line.size; size-- }
    }
    return out
  }

  // ── 압축 ── 인코더는 소리를 조금 늦춰 내보낸다. 그만큼 앞을 덜어 내고 넣어, 소리가 화면과 같은 때에 울리게 한다
  private fun encode(samples: ShortArray): Triple<ByteArray, IntArray, MediaFormat> {
    val want = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, HZ, 2).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, 192_000)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 1 shl 15)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    val out = ByteArrayOutputStream(samples.size / 8)
    val ends = ArrayList<Int>()
    var made: MediaFormat? = null
    try {
      codec.configure(want, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      var sent = DELAY * 2
      Pump(codec).run({ room ->
        val n = min(room.remaining() / 4 * 2, samples.size - sent).coerceAtLeast(0)
        room.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(samples, min(sent, samples.size), n)
        val at = (sent / 2 - DELAY).toLong() * 1_000_000 / HZ
        sent += n
        Triple(n * 2, at, sent >= samples.size)
      }, { made = it }) { data, _ ->
        val part = ByteArray(data.remaining())
        data.get(part)
        out.write(part)
        ends.add(out.size())
      }
      codec.stop()
    } finally { codec.release() }
    return Triple(out.toByteArray(), ends.toIntArray(), made ?: throw IOException("no sound format"))
  }

  companion object {
    private const val DELAY = 2048 // Android 의 AAC 인코더가 늦추는 만큼(샘플)

    // ── 소리 빼기 ── 다 만든 영상에서 소리 없는 영상을 따로 쓴다. 장면은 다시 압축하지 않고 그대로 옮겨, 화질이 같고 금방 끝난다
    fun strip(from: File, to: File) {
      val film = MediaExtractor()
      var muxer: MediaMuxer? = null
      var whole = false
      to.delete()
      try {
        film.setDataSource(from.path)
        val picture = (0 until film.trackCount).firstOrNull { film.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true } ?: throw IOException("no picture")
        val format = film.getTrackFormat(picture)
        film.selectTrack(picture)
        muxer = MediaMuxer(to.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val track = muxer.addTrack(format)
        muxer.start()
        val room = ByteBuffer.allocateDirect(max(4 shl 20, if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else 0))
        val info = MediaCodec.BufferInfo()
        while (true) {
          room.clear()
          val size = film.readSampleData(room, 0)
          if (size < 0) break
          info.set(0, size, film.sampleTime, if (film.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
          muxer.writeSampleData(track, room, info)
          film.advance()
        }
        muxer.stop()
        whole = true
      } finally {
        film.release()
        runCatching { muxer?.release() }
        if (!whole) to.delete()
      }
    }
  }
}

// 소리 조각이 든 파일(48kHz 스테레오)을 통째로 푼다. 왼쪽과 오른쪽이 번갈아 놓인다
private object Tape {
  fun read(file: File): ShortArray {
    // 압축할 때 붙은 앞뒤의 빈 소리. 기기마다 덜어 내는 것이 달라, 파일에 적힌 값(iTunSMPB)으로 직접 덜어 낸다
    val head = file.inputStream().use { s -> val b = ByteArray(1 shl 17); var n = 0; while (n < b.size) { val k = s.read(b, n, b.size - n); if (k < 0) break; n += k }; String(b, 0, n, Charsets.ISO_8859_1) }
    val told = Regex("iTunSMPB.{0,40}? 00000000 ([0-9A-F]{8}) ([0-9A-F]{8}) ([0-9A-F]{16})", RegexOption.DOT_MATCHES_ALL).find(head)?.groupValues ?: throw IOException("no length")
    val skip = told[1].toInt(16)
    val count = told[3].toLong(16)
    require(count in 1..HZ * 600L) { "bad length" }
    val out = ShortArray(count.toInt() * 2)
    val source = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      source.setDataSource(file.path)
      val format = source.getTrackFormat(0)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: ""
      require(mime.startsWith("audio/") && format.getInteger(MediaFormat.KEY_SAMPLE_RATE) == HZ && format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) == 2) { "bad sound" }
      format.setInteger("encoder-delay", 0)
      format.setInteger("encoder-padding", 0)
      source.selectTrack(0)
      codec = MediaCodec.createDecoderByType(mime)
      codec.configure(format, null, null, 0)
      codec.start()
      var at = -skip * 2
      Pump(codec).run({ room ->
        val size = source.readSampleData(room, 0)
        if (size < 0) Triple(0, 0L, true) else Triple(size, source.sampleTime, false).also { source.advance() }
      }, { now ->
        require(now.getInteger(MediaFormat.KEY_SAMPLE_RATE) == HZ && now.getInteger(MediaFormat.KEY_CHANNEL_COUNT) == 2) { "bad sound" }
        if (now.containsKey(MediaFormat.KEY_PCM_ENCODING)) require(now.getInteger(MediaFormat.KEY_PCM_ENCODING) == 2) { "bad sound" } // 16비트
      }) { data, _ ->
        val part = data.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val n = part.remaining()
        val drop = min(n, max(0, -at))
        part.position(drop)
        val take = min(n - drop, out.size - (at + drop)).coerceAtLeast(0)
        if (take > 0) part.get(out, at + drop, take)
        at += n
      }
      if (at < out.size - HZ) throw IOException("short sound") // 끝이 조금 모자란 것은 빈 소리로 둔다
      codec.stop()
    } finally {
      codec?.release()
      source.release()
    }
    return out
  }
}

// 코덱 하나에 넣고 빼기를 끝날 때까지 되풀이한다
private class Pump(private val codec: MediaCodec) {
  // more: 빈 자리에 담고 [담은 바이트, 시각(µs), 마지막인지]를 준다 · format: 나올 것의 모양 · take: 나온 것
  fun run(more: (ByteBuffer) -> Triple<Int, Long, Boolean>, format: (MediaFormat) -> Unit, take: (ByteBuffer, Long) -> Unit) {
    val info = MediaCodec.BufferInfo()
    var given = false
    var quiet = System.nanoTime()
    while (true) {
      if (!given) {
        val i = codec.dequeueInputBuffer(0)
        if (i >= 0) {
          val room = codec.getInputBuffer(i)!!
          room.clear()
          val (size, at, last) = more(room)
          codec.queueInputBuffer(i, 0, size, at, if (last) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
          given = last
          quiet = System.nanoTime()
        }
      }
      val o = codec.dequeueOutputBuffer(info, 2_000)
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) format(codec.outputFormat)
      if (o >= 0) {
        quiet = System.nanoTime()
        if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
          val data = codec.getOutputBuffer(o)!!
          data.position(info.offset)
          data.limit(info.offset + info.size)
          take(data, info.presentationTimeUs)
        }
        codec.releaseOutputBuffer(o, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
      }
      if (Thread.interrupted()) throw InterruptedException()
      if (System.nanoTime() - quiet > 20_000_000_000) throw IOException("codec stalled")
    }
  }
}

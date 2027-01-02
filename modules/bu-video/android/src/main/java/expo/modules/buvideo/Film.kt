package expo.modules.buvideo

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES30.*
import android.os.Build
import android.view.Surface
import expo.modules.gl.GLContext
import expo.modules.gl.cpp.EXGL
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// 영상 한 편 — expo-gl 이 그린 장면을 GPU 안에서 곧바로 인코더로 옮긴다. 픽셀을 읽어 오지 않아, 인코더가 받아 주는 만큼 빠르게 만든다.
// 두 줄이 함께 일한다: expo-gl 의 줄은 장면을 인코더의 그림판에 그리고, 파일의 줄은 압축된 장면을 소리와 함께 쓴다.
internal class Film(
  private val file: File,
  private val context: GLContext, // 장면을 그리는 expo-gl 컨텍스트
  private val canvas: Int, // 다 그린 장면이 놓이는 프레임버퍼의 번호
  private val width: Int,
  private val height: Int,
  private val fps: Int,
  bitrate: Int,
  private val sound: Sound?
) {
  private val codec: MediaCodec
  private val surface: Surface // 인코더의 그림판
  private val muxer: MediaMuxer
  private val writer: Thread
  private val stills = Executors.newSingleThreadExecutor()
  private val over = CountDownLatch(1) // 파일의 줄이 끝났다
  @Volatile private var ended = false // 그만두었다
  @Volatile private var closing = false // 마지막 장면까지 넣었다
  @Volatile private var broken: Throwable? = null
  private var brush: Brush? = null // expo-gl 의 줄에서만 만진다

  init {
    file.delete()
    codec = encoder(bitrate)
    try {
      surface = codec.createInputSurface()
      codec.start()
      muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    } catch (e: Throwable) { codec.release(); throw e }
    writer = thread(name = "bu.video.desk") { write() }
  }

  private fun encoder(bitrate: Int): MediaCodec {
    fun format(high: Boolean) = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
      setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
      setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709)
      setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
      setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
      setInteger(MediaFormat.KEY_PRIORITY, 1) // 실시간이 아니어도 된다
      if (high) {
        setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileHigh)
        setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel4)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
      }
    }
    for (high in listOf(true, false)) { // High 를 받지 않는 기기에서는 인코더가 고르게 둔다
      val made = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
      try {
        made.configure(format(high), null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        return made
      } catch (e: Exception) { made.release(); if (!high) throw e }
    }
    throw IOException("no encoder")
  }

  // ── GPU ── expo-gl 의 줄에서 하나씩 한다. 여기서 새어 나간 오류는 앱을 끝내므로 모두 잡는다
  private fun onGPU(work: () -> Unit, failed: (Throwable) -> Unit) = context.runAsync { try { work() } catch (e: Throwable) { failed(e) } }

  // 지금까지 시킨 그림을 frame 번째 장면으로 찍는다. 인코더가 밀려 있으면 자리가 날 때까지 기다리므로 장면이 쌓이지 않는다
  fun shoot(frame: Int, still: File?, done: (Throwable?) -> Unit) = onGPU({
    check()
    EXGL.EXGLContextFlush(context.contextId)
    val before = IntArray(2)
    glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, before, 0)
    glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, before, 1)
    val texture = IntArray(1)
    try {
      glBindFramebuffer(GL_FRAMEBUFFER, EXGL.EXGLContextGetObject(context.contextId, canvas))
      glGetFramebufferAttachmentParameteriv(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_FRAMEBUFFER_ATTACHMENT_OBJECT_NAME, texture, 0)
      if (still != null) develop(still)
    } finally {
      glBindFramebuffer(GL_READ_FRAMEBUFFER, before[0])
      glBindFramebuffer(GL_DRAW_FRAMEBUFFER, before[1])
    }
    (brush ?: Brush(surface, width, height).also { brush = it }).paint(texture[0], frame * 1_000_000_000L / fps)
    check()
    done(null)
  }, { done(broken ?: it) })
  private fun check() {
    broken?.let { throw it }
    if (ended) throw IOException("cancelled")
  }

  // 지금 묶여 있는 장면을 이미지로도 남긴다. 압축하는 일은 다른 줄에서 한다
  private fun develop(to: File) {
    val pixels = ByteBuffer.allocateDirect(width * height * 4).order(ByteOrder.nativeOrder())
    glReadPixels(0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE, pixels)
    stills.execute {
      try {
        val row = width * 4
        val turned = ByteBuffer.allocateDirect(row * height) // 아래쪽 행부터 온 것을 뒤집는다
        for (y in height - 1 downTo 0) { pixels.limit((y + 1) * row); pixels.position(y * row); turned.put(pixels) }
        turned.rewind()
        val image = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        image.setHasAlpha(false)
        image.copyPixelsFromBuffer(turned)
        val made = to.outputStream().use { image.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        image.recycle()
        if (!made) throw IOException("no image")
      } catch (e: Throwable) { broken = broken ?: e }
    }
  }

  // ── 파일 ── 장면이 나오는 대로 쓴다. 소리는 같은 때의 장면보다 조금 먼저 넣는다
  private fun write() {
    val info = MediaCodec.BufferInfo()
    var picture = -1
    var voice = -1
    var fed = 0
    var started = false
    var whole = false
    try {
      var quiet = System.nanoTime()
      while (!ended) {
        val i = codec.dequeueOutputBuffer(info, 10_000)
        if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          picture = muxer.addTrack(codec.outputFormat)
          if (sound != null) voice = muxer.addTrack(sound.format)
          muxer.start()
          started = true
        }
        if (i < 0) {
          if (!closing) quiet = System.nanoTime() else if (System.nanoTime() - quiet > 20_000_000_000) throw IOException("encoder stalled")
          continue
        }
        quiet = System.nanoTime()
        if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
          if (!started) throw IOException("no video format")
          if (sound != null) fed = sound.feed(muxer, voice, fed, info.presentationTimeUs)
          muxer.writeSampleData(picture, codec.getOutputBuffer(i)!!, info)
        }
        codec.releaseOutputBuffer(i, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
          if (sound != null) sound.feed(muxer, voice, fed, Long.MAX_VALUE)
          muxer.stop()
          whole = true
          break
        }
      }
    } catch (e: Throwable) { broken = broken ?: e } finally {
      runCatching { codec.stop() } // 그림판에 자리가 나기를 기다리던 expo-gl 의 줄도 여기서 풀려난다
      runCatching { codec.release() }
      runCatching { muxer.release() }
      if (!whole) file.delete()
      over.countDown()
    }
  }

  fun finish(done: (Throwable?) -> Unit) = onGPU({
    check()
    closing = true
    codec.signalEndOfInputStream()
    thread(name = "bu.video.end") {
      over.await()
      stills.shutdown()
      if (!stills.awaitTermination(20, TimeUnit.SECONDS)) broken = broken ?: IOException("image stalled")
      onGPU({ close() }, {})
      done(broken ?: if (ended) IOException("cancelled") else null)
    }
  }, { ended = true; onGPU({ close() }, {}); done(broken ?: it) })

  // 다 지운 다음에 돌아가야 같은 자리에 다시 쓸 수 있다
  fun cancel() {
    ended = true
    over.await(5, TimeUnit.SECONDS)
    val closed = CountDownLatch(1)
    onGPU({ try { close() } finally { closed.countDown() } }, {})
    closed.await(1, TimeUnit.SECONDS)
    stills.shutdown()
    stills.awaitTermination(2, TimeUnit.SECONDS)
  }
  private fun close() {
    brush?.release()
    brush = null
    surface.release()
  }
}

// 인코더의 그림판에 장면을 옮겨 그린다. 화면에 쓰는 설정과 인코더가 받는 설정이 다를 수 있어, expo-gl 과 그림을 나누어 쓰는 컨텍스트를 따로 둔다
private class Brush(surface: Surface, private val width: Int, private val height: Int) {
  private val display: EGLDisplay = EGL14.eglGetCurrentDisplay()
  private val context: EGLContext
  private var board: EGLSurface = EGL14.EGL_NO_SURFACE
  private var program = 0

  init {
    val config = arrayOfNulls<EGLConfig>(1)
    val want = intArrayOf(EGL14.EGL_RENDERABLE_TYPE, 0x40, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, 0x3142, 1, EGL14.EGL_NONE) // ES3 · EGL_RECORDABLE_ANDROID
    if (!EGL14.eglChooseConfig(display, want, 0, config, 0, 1, IntArray(1), 0) || config[0] == null) throw IOException("no EGL config")
    context = EGL14.eglCreateContext(display, config[0], EGL14.eglGetCurrentContext(), intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0)
    if (context == EGL14.EGL_NO_CONTEXT) throw IOException("no EGL context ${EGL14.eglGetError()}")
    try {
      board = EGL14.eglCreateWindowSurface(display, config[0], surface, intArrayOf(EGL14.EGL_NONE), 0)
      if (board == EGL14.EGL_NO_SURFACE) throw IOException("no EGL surface ${EGL14.eglGetError()}")
      here { program = build() }
    } catch (e: Throwable) { release(); throw e }
  }

  // 우리 컨텍스트에서 그리고, expo-gl 이 쓰던 것을 그대로 돌려놓는다
  private fun here(work: () -> Unit) {
    val own = EGL14.eglGetCurrentContext()
    val draw = EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW)
    val read = EGL14.eglGetCurrentSurface(EGL14.EGL_READ)
    if (!EGL14.eglMakeCurrent(display, board, board, context)) throw IOException("no EGL ${EGL14.eglGetError()}")
    try { work() } finally { EGL14.eglMakeCurrent(display, draw, read, own) }
  }

  fun paint(texture: Int, time: Long) {
    val drawn = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0) // 장면을 다 그린 다음에 옮기게 한다
    glFlush()
    try {
      here {
        glWaitSync(drawn, 0, GL_TIMEOUT_IGNORED)
        glViewport(0, 0, width, height)
        glUseProgram(program)
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, texture)
        glDrawArrays(GL_TRIANGLES, 0, 3)
        glBindTexture(GL_TEXTURE_2D, 0)
        val wrong = glGetError()
        if (wrong != GL_NO_ERROR) throw IOException("GL $wrong")
        EGLExt.eglPresentationTimeANDROID(display, board, time)
        if (!EGL14.eglSwapBuffers(display, board)) throw IOException("no frame ${EGL14.eglGetError()}")
      }
    } finally { glDeleteSync(drawn) }
  }

  private fun build(): Int {
    val made = glCreateProgram()
    for ((kind, source) in listOf(
      GL_VERTEX_SHADER to "#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }",
      GL_FRAGMENT_SHADER to "#version 300 es\nprecision highp float; uniform highp sampler2D s; out vec4 o; void main() { o = vec4(texelFetch(s, ivec2(gl_FragCoord.xy), 0).rgb, 1.); }"
    )) {
      val part = glCreateShader(kind)
      glShaderSource(part, source)
      glCompileShader(part)
      glAttachShader(made, part)
      glDeleteShader(part)
    }
    glLinkProgram(made)
    val ok = IntArray(1)
    glGetProgramiv(made, GL_LINK_STATUS, ok, 0)
    if (ok[0] == 0) throw IOException("GL program ${glGetProgramInfoLog(made)}")
    return made
  }

  fun release() {
    if (program != 0) glDeleteProgram(program)
    if (board != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, board)
    EGL14.eglDestroyContext(display, context)
  }
}

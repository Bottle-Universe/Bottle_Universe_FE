package expo.modules.buvideo

import android.Manifest
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import expo.modules.gl.GLContext
import expo.modules.gl.GLModule
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.typedarray.Uint8Array
import java.io.File
import kotlin.concurrent.thread

// 뜻은 index.ts 의 Txt 에 적어 두었다
internal class TextItem : Record {
  @Field val text: String = ""
  @Field val x: Double = 0.0
  @Field val y: Double = 0.0
  @Field val size: Double = 40.0
  @Field val font: String = ""
  @Field val color: String = "ffffff"
}

// 뜻은 index.ts 의 Note 에 적어 두었다
internal class NoteItem : Record {
  @Field val at: Double = 0.0
  @Field val from: Double = 0.0
  @Field val long: Double = 0.0
  @Field val rate: Double = 1.0
  @Field val gain: Double = 1.0
  @Field val wet: Double = 0.0
  @Field val pan: Double = 0.0
  @Field val low: Double = 0.0
  @Field val high: Double = 0.0
  @Field val attack: Double = 0.0
  @Field val release: Double = 0.0
  val all get() = listOf(at, from, long, rate, gain, wet, pan, low, high, attack, release)
}

// 코드를 직접 적는다 — 릴리스 빌드는 클래스 이름을 줄여, 이름에서 코드를 얻을 수 없다
private fun fault(code: String, what: String, e: Throwable? = null) = CodedException(code, listOfNotNull(what, e?.toString()).joinToString(": "), e)

// 내 우주 영상 — 모든 처리는 기기 안에서 끝난다. 네트워크를 쓰지 않는다.
class BuVideoModule : Module() {
  @Volatile private var film: Film? = null
  @Volatile private var sound: Sound? = null
  @Volatile private var round = 0 // cancel 할 때마다 는다. 그만둔 뒤에 다 섞인 소리를 남기지 않는다
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val words by lazy { Words(context) }

  override fun definition() = ModuleDefinition {
    Name("BuVideo")

    OnDestroy { discard() }

    // 배경 음악을 섞어 둔다. 다음 영상부터 cancel 할 때까지 쓴다 — 영상을 처음부터 다시 쓸 때도 다시 섞지 않는다
    AsyncFunction("mix") { uri: String, notes: List<NoteItem>, hall: List<Double>, seconds: Double, promise: Promise ->
      val mine = round
      aside(promise, "ERR_SOUND_MIX", "Could not mix the sound") { val made = Sound(file(uri), notes, hall, seconds); if (mine == round) sound = made }
    }

    Function("start") { uri: String, context: Int, canvas: Int, width: Int, height: Int, fps: Int, bitrate: Int ->
      film?.cancel()
      film = null
      film = try { Film(file(uri), stage(context), canvas, width, height, fps, bitrate, sound) } catch (e: Throwable) { throw fault(WRITE, FAILED, e) }
      keepAwake(true)
    }

    AsyncFunction("shoot") { frame: Int, still: String?, promise: Promise ->
      val now = film ?: throw fault(WRITE, FAILED)
      now.shoot(frame, still?.let(::file)) { e -> settle(promise, e) }
    }

    AsyncFunction("finish") { promise: Promise ->
      val now = film ?: throw fault(WRITE, FAILED)
      film = null
      now.finish { e -> settle(promise, e) }
    }

    Function("cancel") { discard() }

    AsyncFunction("strip") { from: String, to: String, promise: Promise -> aside(promise, WRITE, FAILED) { Sound.strip(file(from), file(to)) } }

    Function("measure") { texts: List<String>, font: String -> texts.map { words.measure(it, font) } }

    Function("glyph") { text: String, font: String, size: Double, tracking: Double, stroke: Double, pixels: Uint8Array -> words.glyph(text, font, size, tracking, stroke, pixels) }

    Function("picture") { uri: String, texts: List<TextItem>, pixels: Uint8Array, limit: Int -> words.picture(file(uri), texts, pixels, limit) }

    AsyncFunction("save") { uri: String, promise: Promise ->
      val put = { aside(promise, "ERR_PHOTOS_SAVE", "Could not save") { Gallery.save(context, file(uri)) } }
      val asks = appContext.permissions
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q || asks == null) put()
      else asks.askForPermissions({ got -> if (got.values.all { it.status == PermissionsStatus.GRANTED }) put() else promise.reject(fault("ERR_PHOTOS_DENIED", "Adding to Photos was not allowed")) }, Manifest.permission.WRITE_EXTERNAL_STORAGE)
    }

    AsyncFunction("share") { uri: String ->
      val intent = Gallery.chooser(context, file(uri))
      (appContext.currentActivity ?: throw Exceptions.MissingActivity()).startActivity(intent)
    }
  }

  private fun file(uri: String) = File(Uri.parse(uri).path ?: uri)

  // 번호로 컨텍스트를 찾아 주는 함수는 공개되어 있지 않아 이름으로 부른다
  private fun stage(id: Int): GLContext {
    val find = GLModule::class.java.getDeclaredMethod("getContextWithId", Int::class.javaPrimitiveType).apply { isAccessible = true }
    return find.invoke(appContext.registry.getModule("ExpoGL"), id) as? GLContext ?: throw IllegalStateException("no GL context")
  }

  private fun settle(promise: Promise, e: Throwable?) = if (e == null) promise.resolve() else promise.reject(fault(WRITE, FAILED, e))

  // 오래 걸리는 일은 따로 해, 그동안 다른 모듈의 일을 막지 않는다
  private fun aside(promise: Promise, code: String, what: String, work: () -> Unit) {
    thread(name = "bu.video.work") {
      try { work() } catch (e: Throwable) { promise.reject(fault(code, what, e)); return@thread } // 메모리가 모자란 것도 오류로 알린다
      promise.resolve()
    }
  }

  private fun discard() {
    round++
    film?.cancel()
    film = null
    sound = null
    keepAwake(false)
  }

  // 만드는 동안 화면이 꺼지면 앱이 배경으로 가 처음부터 다시 만들게 된다. cancel 할 때까지 켜 둔다
  private fun keepAwake(on: Boolean) {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread { if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
  }

  private companion object {
    const val WRITE = "ERR_VIDEO_WRITE"
    const val FAILED = "Could not write the video"
  }
}

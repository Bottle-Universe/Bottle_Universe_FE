package expo.modules.buvideo

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException

// 다른 모듈의 FileProvider 와 겹치지 않게 이름을 따로 둔다
class FilmProvider : FileProvider()

// 만든 파일을 앱 밖으로 — 갤러리에 넣고, 공유 창을 연다
internal object Gallery {
  private const val ALBUM = "Bottle Universe"
  private fun isFilm(file: File) = file.extension == "mp4"
  private fun type(file: File) = if (isFilm(file)) "video/mp4" else "image/jpeg"

  fun save(context: Context, file: File) {
    if (!file.exists()) throw IOException("no file")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) insert(context, file) else copy(context, file)
  }

  // Android 10 부터는 권한 없이 넣을 수 있다. 다 쓸 때까지는 갤러리에 보이지 않는다
  @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
  private fun insert(context: Context, file: File) {
    val film = isFilm(file)
    val resolver = context.contentResolver
    val shelf = if (film) MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) else MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
      put(MediaStore.MediaColumns.MIME_TYPE, type(file))
      put(MediaStore.MediaColumns.RELATIVE_PATH, "${if (film) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES}/$ALBUM")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val item = resolver.insert(shelf, values) ?: throw IOException("no place")
    try {
      (resolver.openOutputStream(item) ?: throw IOException("no stream")).use { out -> file.inputStream().use { it.copyTo(out) } }
      resolver.update(item, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
    } catch (e: Throwable) {
      runCatching { resolver.delete(item, null, null) }
      throw e
    }
  }

  @Suppress("DEPRECATION")
  private fun copy(context: Context, file: File) {
    val folder = File(Environment.getExternalStoragePublicDirectory(if (isFilm(file)) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES), ALBUM)
    folder.mkdirs()
    var to = File(folder, file.name)
    var n = 1
    while (to.exists()) to = File(folder, "${file.nameWithoutExtension} (${n++}).${file.extension}")
    try { file.copyTo(to) } catch (e: Throwable) { to.delete(); throw e }
    MediaScannerConnection.scanFile(context, arrayOf(to.path), arrayOf(type(file)), null)
  }

  // 받는 앱은 이 파일 하나만, 읽기만 할 수 있다
  fun chooser(context: Context, file: File): Intent {
    if (!file.exists()) throw IOException("no file")
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.buvideo.files", file)
    val send = Intent(Intent.ACTION_SEND).apply {
      type = type(file)
      putExtra(Intent.EXTRA_STREAM, uri)
      clipData = ClipData.newUri(context.contentResolver, file.name, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    return Intent.createChooser(send, null)
  }
}

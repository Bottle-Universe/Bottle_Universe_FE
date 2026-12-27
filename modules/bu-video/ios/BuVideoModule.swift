import Accelerate
import AVFoundation
import ExpoModulesCore
import ImageIO
import Photos
import UIKit

struct TextItem: Record {
  @Field var text: String = ""
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var size: Double = 40
  @Field var font: String = ""
  @Field var color: String = "ffffff"
  @Field var alpha: Double = 1
  @Field var align: String = "center"
  @Field var tracking: Double = 0
  @Field var maxWidth: Double = 0
  @Field var shadow: Double = 1
  @Field var glow: Double = 0
  @Field var flat: Double = 0
  @Field var lean: Double = 0
}

struct PicItem: Record {
  @Field var uri: URL?
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var w: Double = 0
  @Field var h: Double = 0
  @Field var alpha: Double = 1
}

internal final class VideoWriteException: GenericException<String> {
  override var reason: String { "Could not write the video: \(param)" }
}

internal final class ImageWriteException: Exception {
  override var reason: String { "Could not write the image" }
}

internal final class PhotosDeniedException: Exception {
  override var reason: String { "Adding to Photos was not allowed" }
}

private struct Movie {
  let writer: AVAssetWriter
  let input: AVAssetWriterInput
  let adaptor: AVAssetWriterInputPixelBufferAdaptor
  let audio: AVAssetWriterInput?
  let width: Int
  let height: Int
  let fps: Int32
}

// 내 우주 영상 — 모든 처리는 기기 안에서 끝난다. 네트워크를 쓰지 않는다.
public final class BuVideoModule: Module {
  private var movie: Movie?
  private var sound: Sound?
  private var images: [URL: UIImage] = [:]
  private let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
  private let bgra = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue

  public func definition() -> ModuleDefinition {
    Name("BuVideo")

    OnDestroy { self.discard() }

    // 배경 음악을 섞어 둔다. 다음 영상부터 cancel 할 때까지 쓴다 — 영상을 처음부터 다시 쓸 때도 다시 섞지 않는다
    AsyncFunction("mix") { (url: URL, notes: [NoteItem], hall: [Double], seconds: Double) in
      guard hall.count == 2 else { throw SoundMixException() }
      self.sound = try Sound(url, notes, hall: (hall[0], hall[1]), seconds: seconds)
    }

    Function("start") { (url: URL, width: Int, height: Int, fps: Int, bitrate: Int) in
      self.stop()
      try? FileManager.default.removeItem(at: url)
      let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
      let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: width,
        AVVideoHeightKey: height,
        AVVideoColorPropertiesKey: [
          AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
          AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
          AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
        ],
        AVVideoCompressionPropertiesKey: [
          AVVideoAverageBitRateKey: bitrate,
          AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
          AVVideoMaxKeyFrameIntervalKey: fps * 2
        ]
      ])
      input.expectsMediaDataInRealTime = false
      let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: width,
        kCVPixelBufferHeightKey as String: height,
        kCVPixelBufferIOSurfacePropertiesKey as String: [:]
      ])
      writer.shouldOptimizeForNetworkUse = true
      writer.add(input)
      let audio = self.sound.map { _ in AVAssetWriterInput(mediaType: .audio, outputSettings: Sound.settings) }
      if let audio {
        audio.expectsMediaDataInRealTime = false
        writer.add(audio)
      }
      self.sound?.rewind()
      guard writer.startWriting() else { throw self.failure(writer) }
      writer.startSession(atSourceTime: .zero)
      self.movie = Movie(writer: writer, input: input, adaptor: adaptor, audio: audio, width: width, height: height, fps: Int32(fps))
      self.keepAwake(true)
    }

    Function("append") { (pixels: Uint8Array, frame: Int, texts: [TextItem], pics: [PicItem]) in
      guard let movie = self.movie else { throw VideoWriteException("not started") }
      try self.wait(movie) { // 소리가 뒤처지면 그림도 받아 주지 않으므로, 소리를 먼저 받아 주는 만큼 넣는다
        if let audio = movie.audio { _ = try self.sound?.feed(audio) }
        return movie.input.isReadyForMoreMediaData
      }
      try autoreleasepool {
        var made: CVPixelBuffer?
        if let pool = movie.adaptor.pixelBufferPool { CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) }
        guard let buffer = made else { throw self.failure(movie.writer) }
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let ctx = CGContext(
          data: CVPixelBufferGetBaseAddress(buffer), width: movie.width, height: movie.height, bitsPerComponent: 8,
          bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: self.rgb, bitmapInfo: self.bgra
        ) else { throw self.failure(movie.writer) }
        self.compose(pixels, texts, pics, in: ctx)
        guard movie.adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: movie.fps)) else {
          throw self.failure(movie.writer)
        }
      }
    }

    AsyncFunction("finish") { (promise: Promise) in
      guard let movie = self.movie else { promise.reject(VideoWriteException("not started")); return }
      self.movie = nil
      self.keepAwake(false)
      movie.input.markAsFinished()
      if let audio = movie.audio, let sound = self.sound {
        do { try self.wait(movie) { try sound.feed(audio) } } catch {
          movie.writer.cancelWriting()
          promise.reject(error)
          return
        }
      }
      movie.writer.finishWriting {
        if movie.writer.status == .completed { promise.resolve() } else { promise.reject(self.failure(movie.writer)) }
      }
    }

    Function("cancel") { self.discard() }

    AsyncFunction("strip") { (from: URL, to: URL) async throws in try await Sound.strip(from, to: to) }

    Function("still") { (url: URL, pixels: Uint8Array, width: Int, height: Int, texts: [TextItem], pics: [PicItem]) in
      guard let ctx = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: self.rgb, bitmapInfo: self.bgra
      ) else { throw ImageWriteException() }
      self.compose(pixels, texts, pics, in: ctx)
      guard let image = ctx.makeImage(), let png = UIImage(cgImage: image).pngData() else { throw ImageWriteException() }
      try png.write(to: url)
    }

    // 이름표가 서로 겹치지 않게 자리를 고르려면 실제 글자 폭이 필요하다
    Function("measure") { (texts: [String], font: String) -> [Double] in
      let attributes = [NSAttributedString.Key.font: self.font(font, 100)]
      return texts.map { Double(($0 as NSString).size(withAttributes: attributes).width) }
    }

    // 상품 사진을 카드에 쓸 픽셀로 읽는다. 큰 사진은 읽을 때부터 줄여 메모리를 아낀다. 읽지 못하면 빈 배열을 돌려주고, 쓰는 쪽이 다른 그림을 고른다
    Function("picture") { (url: URL, texts: [TextItem], pixels: Uint8Array, limit: Int) -> [Int] in
      autoreleasepool {
        let options: [CFString: Any] = [
          kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: limit
        ]
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return [] }
        let w = image.width, h = image.height
        guard pixels.byteLength >= w * h * 4, let ctx = CGContext(
          data: pixels.rawPointer, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: self.rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return [] }
        ctx.clear(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        ctx.translateBy(x: 0, y: CGFloat(h))
        ctx.scaleBy(x: 1, y: -1)
        UIGraphicsPushContext(ctx)
        for t in texts { self.draw(t) }
        UIGraphicsPopContext()
        return [w, h]
      }
    }

    AsyncFunction("save") { (url: URL, video: Bool) async throws in
      let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
      guard status == .authorized || status == .limited else { throw PhotosDeniedException() }
      try await PHPhotoLibrary.shared().performChanges {
        PHAssetCreationRequest.forAsset().addResource(with: video ? .video : .photo, fileURL: url, options: nil)
      }
    }
  }

  private func discard() {
    stop()
    sound = nil
  }

  private func stop() {
    guard let movie else { return }
    self.movie = nil
    keepAwake(false)
    movie.writer.cancelWriting()
  }

  // 인코더가 앞의 것을 소화할 때까지 기다린다. 앱이 배경으로 가 인코더가 멈추면 끝없이 기다리지 않고 알린다.
  private func wait(_ movie: Movie, until ready: () throws -> Bool) throws {
    let limit = CACurrentMediaTime() + 20
    while try !ready() {
      guard movie.writer.status == .writing, CACurrentMediaTime() < limit else { throw failure(movie.writer) }
      usleep(500)
    }
  }

  private func failure(_ writer: AVAssetWriter) -> VideoWriteException {
    VideoWriteException(writer.error?.localizedDescription ?? "status \(writer.status.rawValue)")
  }

  // 만드는 동안 화면이 꺼지면 GPU 를 쓸 수 없다
  private func keepAwake(_ on: Bool) {
    DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on }
  }

  // WebGL 에서 읽은 RGBA(아래쪽 행부터)를 위아래로 뒤집어 BGRA 로 옮기고, 그 위에 그림과 글자를 얹는다.
  private func compose(_ pixels: Uint8Array, _ texts: [TextItem], _ pics: [PicItem], in ctx: CGContext) {
    guard let base = ctx.data, pixels.byteLength >= ctx.width * ctx.height * 4 else { return }
    let w = ctx.width, h = ctx.height, stride = ctx.bytesPerRow
    let source = pixels.rawPointer
    let order: [UInt8] = [2, 1, 0, 3]
    DispatchQueue.concurrentPerform(iterations: 4) { part in
      for y in (h * part / 4)..<(h * (part + 1) / 4) {
        var src = vImage_Buffer(data: source + (h - 1 - y) * w * 4, height: 1, width: vImagePixelCount(w), rowBytes: w * 4)
        var dst = vImage_Buffer(data: base + y * stride, height: 1, width: vImagePixelCount(w), rowBytes: stride)
        vImagePermuteChannels_ARGB8888(&src, &dst, order, vImage_Flags(kvImageDoNotTile))
      }
    }
    ctx.translateBy(x: 0, y: CGFloat(h))
    ctx.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(ctx)
    for p in pics { draw(p) }
    for t in texts { draw(t) }
    UIGraphicsPopContext()
  }

  private func draw(_ p: PicItem) {
    guard let url = p.uri else { return }
    if images[url] == nil { images[url] = UIImage(contentsOfFile: url.path) }
    images[url]?.draw(in: CGRect(x: p.x, y: p.y, width: p.w, height: p.h), blendMode: .normal, alpha: p.alpha)
  }

  // 글꼴을 쉼표로 여럿 적으면 앞에서부터 그 글자가 있는 것을 쓴다
  private func font(_ name: String, _ size: Double) -> UIFont {
    let names = name.split(separator: ",").map(String.init)
    guard let first = names.first, let base = UIFont(name: first, size: size) else { return .systemFont(ofSize: size, weight: .semibold) }
    if names.count == 1 { return base }
    let rest = names.dropFirst().map { UIFontDescriptor(name: $0, size: size) }
    return UIFont(descriptor: base.fontDescriptor.addingAttributes([.cascadeList: rest]), size: size)
  }

  private func draw(_ t: TextItem) {
    let hex = UInt32(t.color, radix: 16) ?? 0xffffff
    let color = UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: t.alpha)
    let shadow = NSShadow()
    shadow.shadowColor = t.glow > 0 ? color.withAlphaComponent(t.glow) : UIColor(white: 0, alpha: 0.6 * t.alpha * t.shadow)
    shadow.shadowBlurRadius = t.glow > 0 ? 14 : t.size * 0.35
    shadow.shadowOffset = .zero
    func line(_ size: Double) -> NSAttributedString {
      var attributes: [NSAttributedString.Key: Any] = [.font: font(t.font, size), .foregroundColor: color, .kern: t.tracking]
      if t.shadow > 0 || t.glow > 0 { attributes[.shadow] = shadow }
      if t.flat > 0 { attributes[.strokeWidth] = -2.6 * t.alpha; attributes[.strokeColor] = color } // 눌리며 가늘어진 획을 조금 보탠다(글자 크기의 %). 흐린 글자는 획이 겹친 테두리가 비치므로 덜 보탠다
      return NSAttributedString(string: t.text, attributes: attributes)
    }
    var used = t.size, text = line(used)
    if t.maxWidth > 0, text.size().width > t.maxWidth { used *= t.maxWidth / text.size().width; text = line(used) }
    let size = text.size(), width = size.width - t.tracking
    let x = t.align == "left" ? t.x : t.align == "right" ? t.x - width : t.x - width / 2
    if t.flat > 0, let ctx = UIGraphicsGetCurrentContext() {
      ctx.saveGState()
      ctx.concatenate(CGAffineTransform(a: 1, b: 0, c: t.lean, d: t.flat, tx: x, ty: t.y))
      text.draw(with: .zero, options: [], context: nil)
      ctx.restoreGState()
    } else if t.font.contains(",") {
      // 글꼴이 섞이면 줄 높이가 글마다 다르다 — 첫 글꼴의 높이로 밑줄을 맞춰, 한 줄에 놓인 한글과 영문이 나란하게 한다
      let first = font(t.font, used)
      text.draw(with: CGRect(x: x, y: t.y + (first.ascender + first.descender) / 2, width: 0, height: 0), options: [], context: nil)
    } else {
      text.draw(at: CGPoint(x: x, y: t.y - size.height / 2))
    }
  }
}

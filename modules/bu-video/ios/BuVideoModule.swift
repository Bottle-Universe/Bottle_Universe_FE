import CoreText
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

// 내 우주 영상 — 모든 처리는 기기 안에서 끝난다. 네트워크를 쓰지 않는다.
public final class BuVideoModule: Module {
  private var film: Film?
  private var sound: Sound?
  private let rgb = CGColorSpace(name: CGColorSpace.sRGB)!

  public func definition() -> ModuleDefinition {
    Name("BuVideo")

    OnDestroy { self.discard() }

    // 배경 음악을 섞어 둔다. 다음 영상부터 cancel 할 때까지 쓴다 — 영상을 처음부터 다시 쓸 때도 다시 섞지 않는다
    AsyncFunction("mix") { (url: URL, notes: [NoteItem], hall: [Double], seconds: Double) in
      guard hall.count == 2 else { throw SoundMixException() }
      self.sound = try Sound(url, notes, hall: (hall[0], hall[1]), seconds: seconds)
    }
    .runOnQueue(.global(qos: .userInitiated)) // 섞는 동안 다른 모듈의 일을 막지 않는다

    // context, canvas: 장면을 그리는 expo-gl 컨텍스트와, 다 그린 장면이 놓이는 프레임버퍼의 번호
    Function("start") { (url: URL, context: Int, canvas: Int, width: Int, height: Int, fps: Int, bitrate: Int) in
      self.film?.cancel()
      self.film = nil
      self.film = try Film(url, context, canvas, width, height, fps, bitrate, self.sound)
      self.keepAwake(true)
    }

    // 지금까지 그린 것을 frame 번째 장면으로 찍는다. still 이 있으면 이미지 한 장으로도 남긴다
    AsyncFunction("shoot") { (frame: Int, still: URL?, promise: Promise) in
      guard let film = self.film else { promise.reject(VideoWriteException("not started")); return }
      film.shoot(frame, still) { error in if let error { promise.reject(error) } else { promise.resolve() } }
    }

    AsyncFunction("finish") { (promise: Promise) in
      guard let film = self.film else { promise.reject(VideoWriteException("not started")); return }
      self.film = nil
      film.finish { error in if let error { promise.reject(error) } else { promise.resolve() } }
    }

    Function("cancel") { self.discard() }

    AsyncFunction("strip") { (from: URL, to: URL) async throws in try await Sound.strip(from, to: to) }

    // 이름표가 서로 겹치지 않게 자리를 고르려면 실제 글자 폭이 필요하다
    Function("measure") { (texts: [String], font: String) -> [Double] in
      let attributes = [NSAttributedString.Key.font: self.font(font, 100)]
      return texts.map { Double(($0 as NSString).size(withAttributes: attributes).width) }
    }

    // 영상에 쓸 글자 한 줄을 그림으로 — 한 점에 두 바이트씩, 첫째는 글자, 둘째는 그 윤곽을 따라 두른 테두리(stroke: 굵기). 위쪽 행부터 pixels 에 담는다.
    // [폭, 높이, 왼쪽, 밑줄] — 뒤의 둘은 그림의 왼쪽 위에서 첫 글자가 놓이는 점까지. 그릴 것이 없거나 자리가 모자라면 빈 배열
    Function("glyph") { (text: String, font: String, size: Double, tracking: Double, stroke: Double, pixels: Uint8Array) -> [Int] in
      let path = self.outline(text, self.font(font, size), tracking), box = path.boundingBoxOfPath, pad = Int((stroke / 2).rounded(.up)) + 3
      guard !box.isNull else { return [] }
      let left = pad + Int((-box.minX).rounded(.up)), base = pad + Int(box.maxY.rounded(.up))
      let w = left + Int(box.maxX.rounded(.up)) + pad, h = base + Int((-box.minY).rounded(.up)) + pad
      guard w > 0, h > 0, pixels.byteLength >= w * h * 2 else { return [] }
      let out = pixels.rawPointer.assumingMemoryBound(to: UInt8.self)
      for part in 0..<2 {
        guard let ctx = CGContext(
          data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
        ), let ink = ctx.data?.assumingMemoryBound(to: UInt8.self) else { return [] }
        ctx.setFillColor(gray: 0, alpha: 1)
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.translateBy(x: CGFloat(left), y: CGFloat(h - base))
        ctx.addPath(path)
        ctx.setFillColor(gray: 1, alpha: 1)
        ctx.setStrokeColor(gray: 1, alpha: 1)
        ctx.setLineWidth(stroke)
        ctx.setLineJoin(.round)
        if part == 0 { ctx.fillPath() } else if stroke > 0 { ctx.strokePath() }
        withExtendedLifetime(ctx) { // 그린 그림은 ctx 가 쥐고 있다
          for i in 0..<w * h { out[2 * i + part] = ink[i] }
        }
      }
      return [w, h, left, base]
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

    AsyncFunction("save") { (url: URL) async throws in
      let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
      guard status == .authorized || status == .limited else { throw PhotosDeniedException() }
      try await PHPhotoLibrary.shared().performChanges {
        PHAssetCreationRequest.forAsset().addResource(with: url.pathExtension == "mp4" ? .video : .photo, fileURL: url, options: nil)
      }
    }
  }

  private func discard() {
    film?.cancel()
    film = nil
    sound = nil
    keepAwake(false)
  }

  // 만드는 동안 화면이 꺼지면 GPU 를 쓸 수 없다. cancel 할 때까지 켜 둔다
  private func keepAwake(_ on: Bool) {
    DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on }
  }

  // 글꼴을 쉼표로 여럿 적으면 앞에서부터 그 글자가 있는 것을 쓴다
  private func font(_ name: String, _ size: Double) -> UIFont {
    let names = name.split(separator: ",").map(String.init)
    guard let first = names.first, let base = UIFont(name: first, size: size) else { return .systemFont(ofSize: size, weight: .semibold) }
    if names.count == 1 { return base }
    let rest = names.dropFirst().map { UIFontDescriptor(name: $0, size: size) }
    return UIFont(descriptor: base.fontDescriptor.addingAttributes([.cascadeList: rest]), size: size)
  }

  // 글자 한 줄의 윤곽. 첫 글자가 놓이는 점이 0이고 위가 +다. 글꼴이 섞인 줄은 글자마다 제 글꼴에서 윤곽을 꺼낸다
  private func outline(_ text: String, _ font: UIFont, _ tracking: Double) -> CGPath {
    let path = CGMutablePath(), line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font, .tracking: tracking]))
    for run in CTLineGetGlyphRuns(line) as NSArray as! [CTRun] {
      let face = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont, count = CTRunGetGlyphCount(run)
      var glyphs = [CGGlyph](repeating: 0, count: count), spots = [CGPoint](repeating: .zero, count: count)
      CTRunGetGlyphs(run, CFRange(), &glyphs)
      CTRunGetPositions(run, CFRange(), &spots)
      for (glyph, spot) in zip(glyphs, spots) {
        if let shape = CTFontCreatePathForGlyph(face, glyph, nil) { path.addPath(shape, transform: CGAffineTransform(translationX: spot.x, y: spot.y)) }
      }
    }
    return path
  }

  // 글자 한 줄. x, y 는 글자의 한가운데
  private func draw(_ t: TextItem) {
    let hex = UInt32(t.color, radix: 16) ?? 0xffffff
    let color = UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
    let text = NSAttributedString(string: t.text, attributes: [.font: font(t.font, t.size), .foregroundColor: color]), size = text.size()
    text.draw(at: CGPoint(x: t.x - size.width / 2, y: t.y - size.height / 2))
  }
}

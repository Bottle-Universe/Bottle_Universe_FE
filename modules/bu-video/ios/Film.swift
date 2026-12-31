import Accelerate
import AVFoundation
import ExpoGL
import ExpoModulesCore
import OpenGLES
import UIKit

// 영상 한 편 — expo-gl 이 그린 장면을 GPU 안에서 곧바로 영상 버퍼로 옮긴다. 픽셀을 JS 로 읽어 오고 다시 건네지 않아, 인코더가 받아 주는 만큼 빠르게 만든다.
// 장면은 한 장씩 어긋나게 흐른다: JS 가 다음 장면을 시키는 동안 GPU 는 지금 장면을 그리고, 인코더는 앞의 장면을 압축한다.
final class Film {
  private struct Shot { // 찍었지만 GPU 가 아직 그리는 중일 수 있는 장면
    let picture: CVPixelBuffer, frame: Int, still: URL?
    var sheet: CVOpenGLESTexture?, drawn: GLsync? // picture 를 GL 에서 부르는 이름. 다 그릴 때까지 놓지 않는다 · 다 그렸는지 알려 주는 표시
  }

  private let context: EXGLContext, canvas: EXGLObjectId, width: Int, height: Int, fps: Int32
  private let writer: AVAssetWriter, input: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor, audio: AVAssetWriterInput?, sound: Sound?
  private let desk = DispatchQueue(label: "bu.video.desk", qos: .userInitiated, autoreleaseFrequency: .workItem), stills = DispatchGroup() // desk: 파일에 차례대로 쓰는 곳
  private let lock = NSLock()
  private var hidden = true, waiting: [() -> Void] = [], ended = false, broken: Error?, watch: [NSObjectProtocol] = [] // 여기까지는 lock 을 잡고 만진다. hidden: 앱이 앞에 있다고 확인될 때까지는 가려진 것으로 본다
  private var last: Shot?, cache: CVOpenGLESTextureCache?, board: GLuint = 0, sure = false, slow = false, pixels: UnsafeMutableRawPointer? // 여기는 expo-gl 의 줄에서만 만진다. sure: 제대로 옮겨지는 것을 보았다 · slow: 옮길 수 없어 픽셀을 읽는다

  // context, canvas: 장면을 그리는 expo-gl 컨텍스트와, 다 그린 장면이 놓이는 프레임버퍼의 번호
  init(_ url: URL, _ id: Int, _ canvas: Int, _ width: Int, _ height: Int, _ fps: Int, _ bitrate: Int, _ sound: Sound?) throws {
    // 번호로 컨텍스트를 찾아 주는 함수는 expo-gl 의 헤더에 없어 이름으로 부른다
    let find = NSSelectorFromString("getContextWithId:"), all = EXGLObjectManager.shared
    guard all.responds(to: find), let context = all.perform(find, with: NSNumber(value: id))?.takeUnretainedValue() as? EXGLContext else { throw VideoWriteException("no GL context") }
    try? FileManager.default.removeItem(at: url)
    writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    input = AVAssetWriterInput(mediaType: .video, outputSettings: [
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
    adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: width,
      kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferOpenGLESCompatibilityKey as String: true,
      kCVPixelBufferIOSurfacePropertiesKey as String: [kCVPixelBufferIOSurfaceOpenGLESFBOCompatibilityKey as String: true] // GL 이 여기에 바로 그린다
    ])
    writer.shouldOptimizeForNetworkUse = true
    writer.add(input)
    audio = sound.map { _ in AVAssetWriterInput(mediaType: .audio, outputSettings: Sound.settings) }
    if let audio {
      audio.expectsMediaDataInRealTime = false
      writer.add(audio)
    }
    sound?.rewind()
    (self.context, self.canvas, self.width, self.height, self.fps, self.sound) = (context, EXGLObjectId(canvas), width, height, Int32(fps), sound)
    guard writer.startWriting() else { throw failure }
    writer.startSession(atSourceTime: .zero)
    watch = [
      (UIApplication.willResignActiveNotification, Film.hide), (UIApplication.didEnterBackgroundNotification, Film.hide), (UIApplication.didBecomeActiveNotification, Film.show)
    ].map { [weak self] name, act in NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { _ in self.map { act($0)() } } }
    DispatchQueue.main.async { [weak self] in if UIApplication.shared.applicationState == .active { self?.show() } } // 가려지는 알림도 메인에서 오므로 어긋나지 않는다
  }
  deinit { watch.forEach(NotificationCenter.default.removeObserver) }

  // ── GPU ── 앱이 앞에 있을 때만 쓴다. iOS 는 배경에서 그리는 앱을 끝내 버리므로, 가려진 동안 할 일은 모아 두었다가 돌아오면 이어서 한다
  private func onGPU(_ work: @escaping () -> Void) {
    lock.withLock { if hidden { waiting.append(work) } else { context.runAsync(work) } }
  }
  private func hide() {
    guard lock.withLock({ defer { hidden = true }; return !hidden }) else { return }
    let over = DispatchSemaphore(value: 0) // 이미 시킨 그림은 가려지기 전에 끝낸다
    context.runAsync { glFinish(); over.signal() }
    over.wait()
  }
  private func show() {
    lock.withLock { hidden = false; waiting.forEach(context.runAsync); waiting = [] }
  }

  // 지금까지 시킨 그림을 frame 번째 장면으로 찍는다. 앞의 장면이 영상에 담기면 done 을 부른다 — 부르는 쪽이 그때마다 다음 장면을 시키면 장면이 쌓이지 않는다
  func shoot(_ frame: Int, _ still: URL?, _ done: @escaping (Error?) -> Void) {
    onGPU { [self] in
      EXGLContextFlush(context.contextId) // 앱이 잠깐 가려진 사이에 시킨 그림은 expo-gl 이 붙들고 있다. 찍기 전에 마저 그리게 한다
      do {
        let before = last
        last = try take(frame, still)
        glFlush()
        settle(before)
        put(before, then: done)
      } catch { done(error) }
    }
  }
  private func put(_ shot: Shot?, then done: @escaping (Error?) -> Void) {
    let ready = shot.map { ($0.picture, $0.frame, $0.still) }
    desk.async { [self] in
      do {
        if let (picture, frame, still) = ready { try write(picture, frame, still) }
        done(nil)
      } catch { done(error) }
    }
  }
  private func settle(_ shot: Shot?) { // GPU 가 다 그릴 때까지 기다린다
    guard let drawn = shot?.drawn else { return }
    let end = glClientWaitSync(drawn, GLbitfield(GL_SYNC_FLUSH_COMMANDS_BIT), 1_000_000_000)
    if end != GLenum(GL_ALREADY_SIGNALED) && end != GLenum(GL_CONDITION_SATISFIED) { glFinish() }
    glDeleteSync(drawn)
  }

  private func take(_ frame: Int, _ still: URL?) throws -> Shot {
    var made: CVPixelBuffer?
    if let pool = adaptor.pixelBufferPool { CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) }
    guard let picture = made else { throw failure }
    var from: GLint = 0, to: GLint = 0, texture: GLint = 0 // expo-gl 이 쓰던 것을 그대로 돌려놓는다
    glGetIntegerv(GLenum(GL_READ_FRAMEBUFFER_BINDING), &from)
    glGetIntegerv(GLenum(GL_DRAW_FRAMEBUFFER_BINDING), &to)
    glGetIntegerv(GLenum(GL_TEXTURE_BINDING_2D), &texture)
    defer {
      glBindFramebuffer(GLenum(GL_READ_FRAMEBUFFER), GLuint(from))
      glBindFramebuffer(GLenum(GL_DRAW_FRAMEBUFFER), GLuint(to))
      glBindTexture(GLenum(GL_TEXTURE_2D), GLuint(texture))
    }
    glBindFramebuffer(GLenum(GL_READ_FRAMEBUFFER), EXGLContextGetObject(context.contextId, canvas))
    if let sheet = copy(to: picture) { return Shot(picture: picture, frame: frame, still: still, sheet: sheet, drawn: glFenceSync(GLenum(GL_SYNC_GPU_COMMANDS_COMPLETE), 0)) }
    read(to: picture)
    return Shot(picture: picture, frame: frame, still: still)
  }

  // 영상 버퍼를 GL 의 그림판으로 삼아 위아래만 뒤집어 옮긴다. 그럴 수 없으면 nil — 시뮬레이터의 GL 은 IOSurface 를 받지 않아 늘 그렇다
  private func copy(to picture: CVPixelBuffer) -> CVOpenGLESTexture? {
    if slow { return nil }
    let (w, h) = (GLint(width), GLint(height))
    var sheet: CVOpenGLESTexture?
    if cache == nil {
      CVOpenGLESTextureCacheCreate(nil, nil, context.eaglCtx, nil, &cache)
      glGenFramebuffers(1, &board)
    }
    if let cache {
      CVOpenGLESTextureCacheFlush(cache, 0) // 다 쓴 버퍼를 놓아준다. 그러지 않으면 1초 동안 붙들고 있어 메모리가 불어난다
      CVOpenGLESTextureCacheCreateTextureFromImage(nil, cache, picture, nil, GLenum(GL_TEXTURE_2D), GL_RGBA, w, h, GLenum(GL_BGRA), GLenum(GL_UNSIGNED_BYTE), 0, &sheet)
    }
    if let sheet {
      glBindFramebuffer(GLenum(GL_DRAW_FRAMEBUFFER), board)
      glFramebufferTexture2D(GLenum(GL_DRAW_FRAMEBUFFER), GLenum(GL_COLOR_ATTACHMENT0), CVOpenGLESTextureGetTarget(sheet), CVOpenGLESTextureGetName(sheet), 0)
      glBlitFramebuffer(0, 0, w, h, 0, h, w, 0, GLbitfield(GL_COLOR_BUFFER_BIT), GLenum(GL_NEAREST))
    }
    if sheet == nil || !sure && !same(picture) { slow = true }
    return slow ? nil : sheet
  }
  // 옮긴 것이 그린 것과 같은지 한 줄만 견주어 본다. 온통 어두운 장면으로는 알 수 없어, 밝은 줄이 나올 때까지 장면마다 본다
  private func same(_ picture: CVPixelBuffer) -> Bool {
    let y = height / 2
    var line = [UInt8](repeating: 0, count: width * 4)
    glReadPixels(0, GLint(height - 1 - y), GLsizei(width), 1, GLenum(GL_RGBA), GLenum(GL_UNSIGNED_BYTE), &line)
    glFinish()
    CVPixelBufferLockBaseAddress(picture, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(picture, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(picture) else { return false }
    let copied = base.advanced(by: y * CVPixelBufferGetBytesPerRow(picture)).assumingMemoryBound(to: UInt8.self)
    for x in 0..<width {
      for (c, d) in [2, 1, 0].enumerated() { // RGBA → BGRA
        if abs(Int(line[x * 4 + c]) - Int(copied[x * 4 + d])) > 3 { return false }
        if line[x * 4 + c] > 96 { sure = true }
      }
    }
    return true
  }

  // 픽셀을 읽어(RGBA, 아래쪽 행부터) 위아래로 뒤집고 BGRA 로 옮긴다
  private func read(to picture: CVPixelBuffer) {
    let row = width * 4, h = height, source = pixels ?? .allocate(byteCount: row * h, alignment: 16), order: [UInt8] = [2, 1, 0, 3]
    pixels = source
    glReadPixels(0, 0, GLsizei(width), GLsizei(h), GLenum(GL_RGBA), GLenum(GL_UNSIGNED_BYTE), source)
    CVPixelBufferLockBaseAddress(picture, [])
    defer { CVPixelBufferUnlockBaseAddress(picture, []) }
    guard let base = CVPixelBufferGetBaseAddress(picture) else { return }
    let stride = CVPixelBufferGetBytesPerRow(picture)
    DispatchQueue.concurrentPerform(iterations: 4) { part in
      for y in (h * part / 4)..<(h * (part + 1) / 4) {
        var src = vImage_Buffer(data: source + (h - 1 - y) * row, height: 1, width: vImagePixelCount(width), rowBytes: row)
        var dst = vImage_Buffer(data: base + y * stride, height: 1, width: vImagePixelCount(width), rowBytes: stride)
        vImagePermuteChannels_ARGB8888(&src, &dst, order, vImage_Flags(kvImageDoNotTile))
      }
    }
  }
  private func close() {
    if let drawn = last?.drawn { glDeleteSync(drawn) }
    if board != 0 { glDeleteFramebuffers(1, &board) }
    pixels?.deallocate()
    (last, cache, board, pixels) = (nil, nil, 0, nil)
  }

  // ── 파일 ──
  private func write(_ picture: CVPixelBuffer, _ frame: Int, _ still: URL?) throws {
    // 소리가 뒤처지면 그림도 받아 주지 않는다. 소리를 먼저, 받아 주는 만큼 넣는다
    try wait {
      if let audio { _ = try sound?.feed(audio) }
      return input.isReadyForMoreMediaData
    }
    guard adaptor.append(picture, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: fps)) else { throw failure }
    guard let still else { return }
    DispatchQueue.global(qos: .userInitiated).async(group: stills) { [self] in
      do { try Film.develop(picture, still) } catch { lock.withLock { broken = error } }
    }
  }
  private static func develop(_ picture: CVPixelBuffer, _ url: URL) throws {
    CVPixelBufferLockBaseAddress(picture, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(picture, .readOnly) }
    guard let ctx = CGContext(
      data: CVPixelBufferGetBaseAddress(picture), width: CVPixelBufferGetWidth(picture), height: CVPixelBufferGetHeight(picture), bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(picture),
      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ), let jpeg = ctx.makeImage().flatMap({ UIImage(cgImage: $0).jpegData(compressionQuality: 0.95) }) else { throw ImageWriteException() }
    try jpeg.write(to: url)
  }

  func finish(_ done: @escaping (Error?) -> Void) {
    onGPU { [self] in
      let shot = last
      settle(shot)
      last = nil
      close()
      put(shot) { [self] error in // desk 위에서 이어진다
        do {
          if let error { throw error }
          input.markAsFinished()
          if let audio, let sound { try wait { try sound.feed(audio) } }
          stills.wait()
          if let broken = lock.withLock({ broken }) { throw broken }
        } catch {
          writer.cancelWriting()
          done(error)
          return
        }
        writer.finishWriting { [self] in done(writer.status == .completed ? nil : failure) }
      }
    }
  }
  func cancel() {
    lock.withLock { ended = true }
    onGPU { [self] in close() }
    desk.sync { if writer.status == .writing { writer.cancelWriting() } } // 다 지운 다음에 돌아가야 같은 자리에 다시 쓸 수 있다
  }

  // 인코더가 앞의 것을 소화할 때까지 기다린다. 앱이 배경으로 가 인코더가 멈추면 끝없이 기다리지 않고 알린다
  private func wait(until ready: () throws -> Bool) throws {
    let limit = CACurrentMediaTime() + 20
    while try !ready() {
      guard writer.status == .writing, CACurrentMediaTime() < limit, !lock.withLock({ ended }) else { throw failure }
      usleep(200)
    }
  }
  private var failure: VideoWriteException { VideoWriteException(writer.error?.localizedDescription ?? "status \(writer.status.rawValue)") }
}

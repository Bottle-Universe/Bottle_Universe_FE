import Accelerate
import AVFoundation
import ExpoModulesCore

// 음 하나 — 소리 파일의 한 대목을 언제, 어떤 높이로, 얼마나 크게 낼지. 뜻은 index.ts 의 Note 에 적어 두었다
struct NoteItem: Record {
  @Field var at: Double = 0
  @Field var from: Double = 0
  @Field var long: Double = 0
  @Field var rate: Double = 1
  @Field var gain: Double = 1
  @Field var wet: Double = 0
  @Field var pan: Double = 0
  @Field var low: Double = 0
  @Field var high: Double = 0
  @Field var attack: Double = 0
  @Field var release: Double = 0
  var all: [Double] { [at, from, long, rate, gain, wet, pan, low, high, attack, release] }
}

internal final class SoundMixException: Exception {
  override var reason: String { "Could not mix the sound" }
}

// 내 우주 영상의 배경 음악 — 악보(src/recap/score.ts)대로 소리 조각을 모두 섞어 두었다가, 영상을 쓰는 동안 조금씩 내준다.
final class Sound {
  static let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: hz, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000]
  private static let hz = 48_000.0
  private let format: CMAudioFormatDescription
  private(set) var samples: [Float] // 왼쪽과 오른쪽이 번갈아 놓인다
  private var sent = 0 // 영상에 넣은 만큼(스테레오 샘플)
  private var count: Int { samples.count / 2 }

  init(_ file: URL, _ notes: [NoteItem], hall: (from: Double, long: Double), seconds: Double) throws {
    // NaN 이나 무한대를 정수로 바꾸면 앱이 꺼진다. 섞기 전에 걸러 오류로 알린다
    guard seconds <= 600, ([seconds, hall.from, hall.long] + notes.flatMap(\.all)).allSatisfy({ abs($0) < 1e6 }) else { throw SoundMixException() }
    var layout = AudioStreamBasicDescription(
      mSampleRate: Sound.hz, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked,
      mBytesPerPacket: 8, mFramesPerPacket: 1, mBytesPerFrame: 8, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0
    )
    var made: CMAudioFormatDescription?
    CMAudioFormatDescriptionCreate(allocator: nil, asbd: &layout, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &made)
    let tape = try AVAudioFile(forReading: file), count = Int((seconds * Sound.hz).rounded())
    let start = Int((hall.from * Sound.hz).rounded()), tail = Int((hall.long * Sound.hz).rounded())
    guard let made, count > 0, start >= 0, tail > 0, tape.processingFormat.sampleRate == Sound.hz, tape.processingFormat.channelCount == 2,
          let part = AVAudioPCMBuffer(pcmFormat: tape.processingFormat, frameCapacity: 1 << 17) else { throw SoundMixException() }
    let source = try Sound.read(tape, part)
    guard start + tail <= source[0].count else { throw SoundMixException() }
    var sides = [[Float]](repeating: [], count: 2)
    sides.withUnsafeMutableBufferPointer { sides in
      let out = sides.baseAddress!
      DispatchQueue.concurrentPerform(iterations: 2) { side in // 왼쪽과 오른쪽은 서로 상관없이 섞을 수 있다
        out[side] = source[side].withUnsafeBufferPointer { Sound.lay(notes, $0, side, count, hall: UnsafeBufferPointer(rebasing: $0[start..<start + tail])) }
      }
    }
    format = made
    samples = Sound.master(sides[0], sides[1], seconds)
  }

  // 압축된 파일은 한 번에 달라는 만큼 다 읽히지 않을 수 있어, 끝날 때까지 나누어 읽는다
  private static func read(_ tape: AVAudioFile, _ part: AVAudioPCMBuffer) throws -> [[Float]] {
    var sides = [[Float]](repeating: [], count: 2)
    for side in 0..<2 { sides[side].reserveCapacity(Int(tape.length)) }
    while tape.framePosition < tape.length {
      try tape.read(into: part)
      guard part.frameLength > 0, let now = part.floatChannelData else { break }
      for side in 0..<2 { sides[side].append(contentsOf: UnsafeBufferPointer(start: now[side], count: Int(part.frameLength))) }
    }
    return sides
  }

  // ── 섞기 ── 음을 제자리에 하나씩 놓는다. 홀로 보낼 소리는 따로 모아 마지막에 한꺼번에 울린다
  private static func lay(_ notes: [NoteItem], _ tape: UnsafeBufferPointer<Float>, _ side: Int, _ count: Int, hall: UnsafeBufferPointer<Float>) -> [Float] {
    var dry = [Float](repeating: 0, count: count), wet = dry
    for note in notes {
      let start = Int((note.at * hz).rounded()), from = note.from * hz, rate = note.rate, last = tape.count - 3
      let long = min(Int((note.long * hz).rounded()), count - start), angle = (note.pan + 1) * .pi / 4
      guard start >= 0, long > 0, from >= 1, rate > 0 else { continue }
      let gain = Float(note.gain * 2.squareRoot() * (side == 0 ? cos(angle) : sin(angle))), send = Float(note.wet)
      let attack = Float(max(1, note.attack * hz)), release = Float(max(1, note.release * hz))
      var high = note.high > 0 ? Filter(note.high, passHigh: false) : nil, low = note.low > 0 ? Filter(note.low, passHigh: true) : nil
      for i in 0..<long {
        let at = from + Double(i) * rate, k = Int(at)
        if k > last { break }
        let f = Float(at - Double(k)), a = tape[k - 1], b = tape[k], c = tape[k + 1], d = tape[k + 2]
        let cubic = 0.5 * (d - a) + 1.5 * (b - c), square = a - 2.5 * b + 2 * c - 0.5 * d, slope = 0.5 * (c - a) // 샘플 사이를 매끄러운 곡선으로 잇는다
        var v = ((cubic * f + square) * f + slope) * f + b
        if high != nil { v = high!.pass(v) }
        if low != nil { v = low!.pass(v) }
        v *= gain * min(min(1, Float(i + 1) / attack), Float(long - i) / release)
        dry[start + i] += v
        wet[start + i] += v * send
      }
    }
    echo(&wet, in: hall)
    vDSP.add(dry, wet, result: &dry)
    return dry
  }

  // 낮은 소리나 높은 소리를 덜어 낸다 (RBJ Audio EQ Cookbook)
  private struct Filter {
    private let b0: Float, b1: Float, b2: Float, a1: Float, a2: Float
    private var z1: Float = 0, z2: Float = 0
    init(_ cut: Double, passHigh: Bool) {
      let w = 2 * .pi * min(cut, hz * 0.49) / hz, c = cos(w), alpha = sin(w) / 2.squareRoot(), a0 = 1 + alpha, edge = (passHigh ? 1 + c : 1 - c) / a0
      b0 = Float(edge / 2); b1 = Float(passHigh ? -edge : edge); b2 = b0
      a1 = Float(-2 * c / a0); a2 = Float((1 - alpha) / a0)
    }
    mutating func pass(_ x: Float) -> Float {
      let y = b0 * x + z1
      z1 = b1 * x - a1 * y + z2
      z2 = b2 * x - a2 * y
      return y
    }
  }

  // 소리를 홀에 울린다 — 토막마다 주파수로 바꿔 홀의 울림을 곱하고, 길어진 꼬리를 겹쳐 더한다
  private static func echo(_ x: inout [Float], in hall: UnsafeBufferPointer<Float>) {
    let power = vDSP_Length(19), size = 1 << 19, half = size / 2, block = size - hall.count
    guard block > 0, let fft = vDSP_create_fftsetup(power, FFTRadix(kFFTRadix2)) else { return }
    defer { vDSP_destroy_fftsetup(fft) }
    let room = UnsafeMutablePointer<Float>.allocate(capacity: size * 3) // 홀 · 토막 · 되돌린 소리
    defer { room.deallocate() }
    var far = DSPSplitComplex(realp: room, imagp: room + half), now = DSPSplitComplex(realp: room + size, imagp: room + size + half)
    let line = room + 2 * size
    let turn = { (from: UnsafePointer<Float>, n: Int, to: inout DSPSplitComplex) in
      line.update(repeating: 0, count: size)
      line.update(from: from, count: n)
      line.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ctoz($0, 2, &to, 1, vDSP_Length(half)) }
      vDSP_fft_zrip(fft, &to, 1, power, FFTDirection(kFFTDirection_Forward))
    }
    turn(hall.baseAddress!, hall.count, &far)
    let source = x
    vDSP.fill(&x, with: 0)
    for start in stride(from: 0, to: source.count, by: block) {
      source.withUnsafeBufferPointer { turn($0.baseAddress! + start, min(block, source.count - start), &now) }
      let flat = now.realp[0] * far.realp[0], top = now.imagp[0] * far.imagp[0] // 첫 칸에는 가장 낮은 주파수와 가장 높은 주파수가 함께 들어 있다
      vDSP_zvmul(&now, 1, &far, 1, &now, 1, vDSP_Length(half), 1)
      now.realp[0] = flat; now.imagp[0] = top
      vDSP_fft_zrip(fft, &now, 1, power, FFTDirection(kFFTDirection_Inverse))
      line.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ztoc(&now, 1, $0, 2, vDSP_Length(half)) }
      var scale = 1 / Float(4 * size)
      x.withUnsafeMutableBufferPointer { vDSP_vsma(line, 1, &scale, $0.baseAddress! + start, 1, $0.baseAddress! + start, 1, vDSP_Length(min(size, source.count - start))) }
    }
  }

  // ── 마무리 ── 처음과 끝을 여닫고, 큰 대목을 살짝 눌러 고르게 한 뒤, 늘 같은 크기로 키우고 넘치는 봉우리만 막는다
  private static let loud: Float = 1.5 // 다 만든 영상이 -14.5 LUFS 안팎이 되는 값. 기록이 달라져도 1 LU 안에서 고르다
  private static func master(_ left: [Float], _ right: [Float], _ seconds: Double) -> [Float] {
    let n = left.count, top = pow(10, Float(-1.6) / 20), look = 192 // 봉우리의 한계 · 봉우리를 미리 알아채는 만큼(4ms)
    let up = Float(1 - exp(-1 / (0.03 * hz))), down = Float(1 - exp(-1 / (0.3 * hz))) // 큰 소리를 알아채는 빠르기 · 놓아주는 빠르기
    // vDSP_vswmax 는 답을 n 개만 내주지만, 읽을 자리와 쓸 자리 모두 뒤에 look 칸이 더 있어야 한다
    var out = [Float](repeating: 0, count: n * 2), peak = [Float](repeating: 0, count: n + look), ahead = [Float](repeating: 0, count: n + look), level: Float = 0
    for i in 0..<n {
      let t = Double(i) / hz, gate = Float(min(1, t / 0.02) * pow(min(1, max(0, (seconds - t) / 0.7)), 1.5)), l = left[i] * gate, r = right[i] * gate, energy = (l * l + r * r) / 2
      level += (energy - level) * (energy > level ? up : down)
      let gain = loud * (level > 0.01 ? pow(level / 0.01, -0.1875) : 1) // -20dB 를 넘는 만큼을 1.6 분의 1로
      out[2 * i] = l * gain; out[2 * i + 1] = r * gain
      peak[i] = max(abs(out[2 * i]), abs(out[2 * i + 1]))
    }
    vDSP_vswmax(peak, 1, &ahead, 1, vDSP_Length(n), vDSP_Length(look + 1))
    let press = 1 - exp(Float(-4) / Float(look)), loosen = Float(1 - exp(-1 / (0.12 * hz)))
    var hold: Float = 1
    for i in 0..<n {
      let want = min(1, top / max(ahead[i], 1e-9))
      hold += (want - hold) * (want < hold ? press : loosen)
      let gain = min(hold, top / max(peak[i], 1e-9))
      out[2 * i] *= gain; out[2 * i + 1] *= gain
    }
    return out
  }

  // ── 영상에 넣기 ── 처음부터 다시 쓸 때는 rewind
  func rewind() { sent = 0 }

  // 지금 받아 주는 만큼 넣는다. 다 넣었으면 true. 메모리가 모자라 넣을 것을 만들지 못하면, 인코더가 바쁜 줄 알고 기다리지 않게 바로 알린다
  func feed(_ input: AVAssetWriterInput) throws -> Bool {
    while sent < count, input.isReadyForMoreMediaData {
      let n = min(9600, count - sent), bytes = n * 8
      var block: CMBlockBuffer?, packet: CMSampleBuffer?
      CMBlockBufferCreateWithMemoryBlock(
        allocator: nil, memoryBlock: nil, blockLength: bytes, blockAllocator: nil, customBlockSource: nil, offsetToData: 0, dataLength: bytes,
        flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block
      )
      guard let block else { throw SoundMixException() }
      let copied = samples.withUnsafeBufferPointer { CMBlockBufferReplaceDataBytes(with: $0.baseAddress! + sent * 2, blockBuffer: block, offsetIntoDestination: 0, dataLength: bytes) }
      CMAudioSampleBufferCreateReadyWithPacketDescriptions(
        allocator: nil, dataBuffer: block, formatDescription: format, sampleCount: n, presentationTimeStamp: CMTime(value: CMTimeValue(sent), timescale: CMTimeScale(Sound.hz)),
        packetDescriptions: nil, sampleBufferOut: &packet
      )
      guard copied == kCMBlockBufferNoErr, let packet else { throw SoundMixException() }
      guard input.append(packet) else { return false } // 영상 쓰기가 실패한 것이다. 기다리는 쪽(wait)이 까닭을 읽어 알린다
      sent += n
      if sent == count { input.markAsFinished() } // 끝났다고 바로 알려야 한다. 그러지 않으면 마지막 그림들이 오지 않을 소리를 기다리다 멈춘다
    }
    return sent == count
  }

  // ── 소리 빼기 ── 다 만든 영상에서 소리 없는 영상을 따로 쓴다. 장면은 다시 압축하지 않고 그대로 옮겨, 화질이 같고 금방 끝난다
  static func strip(_ from: URL, to: URL) async throws {
    let film = AVURLAsset(url: from), silent = AVMutableComposition()
    guard let picture = try await film.loadTracks(withMediaType: .video).first,
          let track = silent.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw VideoWriteException("no picture") }
    let all = try await picture.load(.timeRange)
    try withExtendedLifetime(film) { try track.insertTimeRange(all, of: picture, at: .zero) }
    guard let export = AVAssetExportSession(asset: silent, presetName: AVAssetExportPresetPassthrough) else { throw VideoWriteException("no export") }
    try? FileManager.default.removeItem(at: to)
    export.outputURL = to
    export.outputFileType = .mp4
    export.shouldOptimizeForNetworkUse = true
    await export.export()
    guard export.status == .completed else { throw VideoWriteException(export.error?.localizedDescription ?? "status \(export.status.rawValue)") }
  }
}

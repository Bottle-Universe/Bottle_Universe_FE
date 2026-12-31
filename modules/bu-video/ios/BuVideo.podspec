Pod::Spec.new do |s|
  s.name           = 'BuVideo'
  s.version        = '1.0.0'
  s.summary        = '내 우주 영상 — 화면 밖에서 그린 장면을 MP4 로 저장'
  s.author         = 'Bottle Universe'
  s.homepage       = 'https://github.com/Bottle-Universe/Bottle_Universe_FE'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoGL' # expo-gl 이 그린 장면을 GPU 안에서 옮겨 온다

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'OTHER_SWIFT_FLAGS' => '$(inherited) -Xcc -DGLES_SILENCE_DEPRECATION=1 -Xcc -DCOREVIDEO_SILENCE_GL_DEPRECATION=1' # expo-gl 이 OpenGL ES 를 쓰는 동안은 함께 쓴다
  }
end

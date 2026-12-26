Pod::Spec.new do |s|
  s.name           = 'BuVideo'
  s.version        = '1.0.0'
  s.summary        = '내 우주 영상 — 화면 밖에서 그린 장면을 MP4·PNG 로 저장'
  s.author         = 'Bottle Universe'
  s.homepage       = 'https://github.com/Bottle-Universe/Bottle_Universe_FE'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

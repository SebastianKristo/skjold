Pod::Spec.new do |s|
  s.name           = 'KlangAirplay'
  s.version        = '1.0.0'
  s.summary        = 'AirPlay-knapp (AVRoutePickerView) for Skjold Klang'
  s.description    = 'Systemets AirPlay-velger som en React Native-visning.'
  s.author         = 'Skjold Lab'
  s.homepage       = 'https://github.com/SebastianKristo/skjold-klang'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end

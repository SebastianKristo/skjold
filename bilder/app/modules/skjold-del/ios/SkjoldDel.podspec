Pod::Spec.new do |s|
  s.name           = 'SkjoldDel'
  s.version        = '1.0.0'
  s.summary        = 'Del flere filer med systemets delingsark (Skjold Bilder)'
  s.description    = 'UIActivityViewController med alle filene, så AirPlay, Arkiver bilde og AirDrop virker.'
  s.author         = 'Skjold Lab'
  s.homepage       = 'https://github.com/SebastianKristo/skjold'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end

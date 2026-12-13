Pod::Spec.new do |s|
  s.name           = 'KlangLan'
  s.version        = '1.0.0'
  s.summary        = 'Finn Skjold-enheter og Lyrion på nettet appen er på (Bonjour)'
  s.description    = 'Søker etter _kipultamp._tcp (Skjold-enhetene) og _slimhttp._tcp (Lyrion) med NWBrowser.'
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

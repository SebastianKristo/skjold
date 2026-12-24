Pod::Spec.new do |s|
  s.name = 'PakkerTabs'
  s.version = '1.0.0'
  s.summary = 'Native tab bar for Skjold Pakker'
  s.description = s.summary
  s.author = 'Skjold'
  s.homepage = 'https://github.com/SebastianKristo/skjold'
  s.license = 'Proprietary'
  s.platforms = { :ios => '15.1' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.source_files = '**/*.swift'
  s.dependency 'ExpoModulesCore'
  s.swift_version = '5.9'
end

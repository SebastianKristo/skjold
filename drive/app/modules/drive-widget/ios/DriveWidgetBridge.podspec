Pod::Spec.new do |s|
  s.name = 'DriveWidgetBridge'
  s.version = '1.0.0'
  s.summary = 'Skjold Drive WidgetKit'
  s.author = 'Skjold'
  s.license = 'Proprietary'
  s.homepage = 'https://github.com/SebastianKristo/skjold'
  s.source = { :git => s.homepage + '.git' }
  s.platform = :ios, '16.4'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.swift_version = '5.9'
end

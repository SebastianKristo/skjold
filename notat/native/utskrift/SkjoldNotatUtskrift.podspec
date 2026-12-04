Pod::Spec.new do |s|
  s.name = 'SkjoldNotatUtskrift'
  s.version = '1.0.0'
  s.summary = 'Utskrift og PDF fra appvisningen i Skjold Notat'
  s.license = 'MIT'
  s.homepage = 'https://github.com/SebastianKristo/notat-program'
  s.author = 'Skjold Lab'
  s.source = { :git => 'https://github.com/SebastianKristo/notat-program.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.swift'
  s.ios.deployment_target = '14.0'
  s.frameworks = 'AuthenticationServices'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end

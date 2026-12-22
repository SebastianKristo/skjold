# Capacitor regenererer prosjektet. Legg til en egen utvidelse uten å endre appens Pods.
require 'xcodeproj'
require 'fileutils'
require 'json'
root = File.expand_path('..', __dir__)
Dir.chdir(File.join(root,'ios/App'))
project = Xcodeproj::Project.open('App.xcodeproj')
app = project.targets.find { |t| t.name == 'App' }
id = app.build_configurations.first.build_settings.fetch('PRODUCT_BUNDLE_IDENTIFIER')
folder = 'NotaterWidget'
FileUtils.mkdir_p(folder)
FileUtils.cp(File.join(root,'native/widgets/Notater.swift'),folder)
FileUtils.cp(File.join(root,'assets/brand/skjold-notat-ikon-128.png'),folder+'/NotatMerke.png')
FileUtils.cp(File.join(root,'native/utskrift/ios/Sources/UtskriftPlugin/WidgetLager.swift'),folder)
# Usignerte CI-arkiv mangler AppIdentifierPrefix frem til eksport.
prefix = ENV['TEAM_ID'].to_s.empty? ? '$(AppIdentifierPrefix)' : ENV.fetch('TEAM_ID')+'.'
widget_group = prefix+id+'.widgets'
info = Xcodeproj::Plist.read_from_path('App/Info.plist')
info['NotatWidgetGruppe'] = widget_group
Xcodeproj::Plist.write_to_path(info,'App/Info.plist')
group_key = 'keychain-access-groups'
[folder, 'App'].each do |name|
  path = name == 'App' ? 'App/App.entitlements' : folder+'/Widget.entitlements'
  ent = File.exist?(path) ? Xcodeproj::Plist.read_from_path(path) : {}
  ent[group_key] = [prefix+(name == 'App' ? id : id+'.widgets')] | Array(ent[group_key]) | [widget_group]
  Xcodeproj::Plist.write_to_path(ent,path)
end
Xcodeproj::Plist.write_to_path({
  'NotatWidgetGruppe'=>widget_group,'CFBundleDisplayName'=>'Notater','CFBundlePackageType'=>'XPC!',
  'CFBundleIdentifier'=>'$(PRODUCT_BUNDLE_IDENTIFIER)','CFBundleExecutable'=>'$(EXECUTABLE_NAME)',
  'CFBundleName'=>'$(PRODUCT_NAME)','CFBundleVersion'=>'$(CURRENT_PROJECT_VERSION)',
  'CFBundleShortVersionString'=>'$(MARKETING_VERSION)','CFBundleInfoDictionaryVersion'=>'6.0',
  'NSExtension'=>{'NSExtensionPointIdentifier'=>'com.apple.widgetkit-extension'}
},folder+'/Info.plist')
target = project.targets.find { |t| t.name == folder }
unless target
  target = project.new_target(:app_extension,folder,:ios,'17.0')
  group = project.main_group.new_group(folder,folder)
  target.source_build_phase.add_file_reference(group.new_file('Notater.swift'))
  target.resources_build_phase.add_file_reference(group.new_file('NotatMerke.png'))
  app.add_dependency(target)
  phase = app.new_copy_files_build_phase('Embed Widget')
  phase.dst_subfolder_spec = '13'
  phase.add_file_reference(target.product_reference)
  app.build_phases.move(phase,app.build_phases.index(app.source_build_phase))
end
unless target.source_build_phase.files_references.any? { |f| f.path == 'WidgetLager.swift' }
  files = project.main_group.groups.find { |g| g.path == folder }
  target.source_build_phase.add_file_reference(files.new_file('WidgetLager.swift'))
end
app.build_configurations.each do |config|
  config.build_settings['CODE_SIGN_ENTITLEMENTS']='App/App.entitlements'
  x = target.build_configurations.find { |b| b.name == config.name }.build_settings
  x.merge!({'PRODUCT_NAME'=>folder,'PRODUCT_BUNDLE_IDENTIFIER'=>id+'.widgets','CODE_SIGN_STYLE'=>'Automatic',
    'INFOPLIST_FILE'=>folder+'/Info.plist','CODE_SIGN_ENTITLEMENTS'=>folder+'/Widget.entitlements',
    'TARGETED_DEVICE_FAMILY'=>'1,2','SKIP_INSTALL'=>'YES','SWIFT_VERSION'=>'5.0',
    'APPLICATION_EXTENSION_API_ONLY'=>'YES','IPHONEOS_DEPLOYMENT_TARGET'=>'17.0',
    'LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'})
  %w[MARKETING_VERSION CURRENT_PROJECT_VERSION DEVELOPMENT_TEAM].each do |key|
    x[key]=config.build_settings[key] if config.build_settings[key]
  end
end
project.save

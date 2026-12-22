# Expo regenererer prosjektet. Legg til en egen utvidelse uten å endre appens Pods.
require 'xcodeproj'
require 'fileutils'
root = File.expand_path('..', __dir__)
Dir.chdir(File.join(root,'ios')) do
project = Xcodeproj::Project.open(Dir['*.xcodeproj'].first)
app = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' }
id = app.build_configurations.first.build_settings.fetch('PRODUCT_BUNDLE_IDENTIFIER')
folder = 'DriveWidget'
FileUtils.mkdir_p(folder)
FileUtils.cp(File.join(root,'widgets/DriveWidget.swift'),folder)
FileUtils.cp(File.join(root,'assets/merke.png'),folder+'/DriveMark.png')
group_key = 'com.apple.security.application-groups'
Xcodeproj::Plist.write_to_path({group_key => ["group.#{id}.widgets"]}, folder+'/Widget.entitlements')
Xcodeproj::Plist.write_to_path({
  'CFBundleDisplayName'=>'Drive','CFBundlePackageType'=>'XPC!',
  'CFBundleIdentifier'=>'$(PRODUCT_BUNDLE_IDENTIFIER)','CFBundleExecutable'=>'$(EXECUTABLE_NAME)',
  'CFBundleName'=>'$(PRODUCT_NAME)','CFBundleVersion'=>'$(CURRENT_PROJECT_VERSION)',
  'CFBundleShortVersionString'=>'$(MARKETING_VERSION)','CFBundleInfoDictionaryVersion'=>'6.0',
  'NSExtension'=>{'NSExtensionPointIdentifier'=>'com.apple.widgetkit-extension'}
},folder+'/Info.plist')
target = project.targets.find { |t| t.name == folder }
unless target
  target = project.new_target(:app_extension,folder,:ios,'17.0')
  group = project.main_group.new_group(folder,folder)
  target.source_build_phase.add_file_reference(group.new_file('DriveWidget.swift'))
  target.resources_build_phase.add_file_reference(group.new_file('DriveMark.png'))
  app.add_dependency(target)
  phase = app.new_copy_files_build_phase('Embed Widget')
  phase.dst_subfolder_spec = '13'
  phase.add_file_reference(target.product_reference)
  app.build_phases.move(phase,app.build_phases.index(app.source_build_phase))
end
app.build_configurations.each do |config|
  info = Xcodeproj::Plist.read_from_path(config.build_settings.fetch('INFOPLIST_FILE'))
  x = target.build_configurations.find { |b| b.name == config.name }.build_settings
  x.merge!({'PRODUCT_NAME'=>folder,'PRODUCT_BUNDLE_IDENTIFIER'=>id+'.widgets','CODE_SIGN_STYLE'=>'Automatic',
    'INFOPLIST_FILE'=>folder+'/Info.plist','CODE_SIGN_ENTITLEMENTS'=>folder+'/Widget.entitlements',
    'TARGETED_DEVICE_FAMILY'=>'1,2','SKIP_INSTALL'=>'YES','SWIFT_VERSION'=>'5.0',
    'APPLICATION_EXTENSION_API_ONLY'=>'YES','IPHONEOS_DEPLOYMENT_TARGET'=>'17.0',
    'LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'})
  x['MARKETING_VERSION'] = info['CFBundleShortVersionString']
  x['CURRENT_PROJECT_VERSION'] = info['CFBundleVersion']
  %w[DEVELOPMENT_TEAM].each do |key|
    x[key]=config.build_settings[key] if config.build_settings[key]
  end
end
project.save

end

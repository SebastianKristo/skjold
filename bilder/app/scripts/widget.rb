require 'xcodeproj'
require 'fileutils'
project = Xcodeproj::Project.open('SkjoldBilder.xcodeproj')
app = project.targets.find { |t| t.name == 'SkjoldBilder' }
name = 'BilderWidget'
FileUtils.mkdir_p(name)
FileUtils.cp('../widgets/ios/BilderWidget.swift',name)
Xcodeproj::Plist.write_to_path({'com.apple.security.application-groups'=>['group.no.kristo.skjold.bilder']},name+'/Widget.entitlements')
Xcodeproj::Plist.write_to_path({
 'CFBundleDisplayName'=>'Bilder','CFBundleIdentifier'=>'$(PRODUCT_BUNDLE_IDENTIFIER)',
 'CFBundleExecutable'=>'$(EXECUTABLE_NAME)','CFBundlePackageType'=>'XPC!',
 'CFBundleName'=>'$(PRODUCT_NAME)','CFBundleVersion'=>'$(CURRENT_PROJECT_VERSION)',
 'CFBundleShortVersionString'=>'$(MARKETING_VERSION)',
 'NSExtension'=>{'NSExtensionPointIdentifier'=>'com.apple.widgetkit-extension'}
},name+'/Info.plist')
target = project.targets.find { |t| t.name==name }
unless target
  target=project.new_target(:app_extension,name,:ios,'17.0')
  group=project.main_group.new_group(name,name)
  target.add_file_references([group.new_file('BilderWidget.swift')])
  app.add_dependency(target)
  phase=app.new_copy_files_build_phase('Embed BilderWidget')
  phase.symbol_dst_subfolder_spec=:plug_ins
  phase.add_file_reference(target.product_reference)
  app.build_phases.move(phase,0)
end
target.build_configurations.each do |c|
  c.build_settings.merge!({
   'PRODUCT_NAME'=>name,'SWIFT_VERSION'=>'5.0','PRODUCT_BUNDLE_IDENTIFIER'=>'no.kristo.skjold.bilder.widget',
   'INFOPLIST_FILE'=>name+'/Info.plist','CODE_SIGN_ENTITLEMENTS'=>name+'/Widget.entitlements',
   'TARGETED_DEVICE_FAMILY'=>'1,2','APPLICATION_EXTENSION_API_ONLY'=>'YES','SKIP_INSTALL'=>'YES',
   'MARKETING_VERSION'=>ARGV[0],'CURRENT_PROJECT_VERSION'=>ARGV[1],
   'LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'
  })
  team=ENV['APPLE_TEAM_ID']||ENV['TEAM_ID']
  c.build_settings['DEVELOPMENT_TEAM']=team if team
end
project.save

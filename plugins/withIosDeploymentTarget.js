const { withPodfile } = require('@expo/config-plugins');

const MINIMUM = '15.1';
const MARKER = `config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MINIMUM}'`;

const SNIPPET = `
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        deployment_target = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        next if deployment_target.nil? || deployment_target.to_s.start_with?('$')
        if deployment_target.to_f < ${MINIMUM}
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MINIMUM}'
        end
      end
    end`;

/** Xcode 26 rejects pod targets below 15.0. RNSVG's filters bundle still declares 12.4. */
function withIosDeploymentTarget(config) {
  return withPodfile(config, (mod) => {
    if (mod.modResults.contents.includes(MARKER)) {
      return mod;
    }

    const updated = mod.modResults.contents.replace(
      /react_native_post_install\([\s\S]*?\)\n/,
      (match) => `${match}${SNIPPET}\n`,
    );

    if (updated === mod.modResults.contents) {
      throw new Error('Podfile is missing react_native_post_install, so the iOS deployment target could not be raised.');
    }

    mod.modResults.contents = updated;
    return mod;
  });
}

module.exports = withIosDeploymentTarget;

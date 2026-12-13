const { withAppDelegate } = require('@expo/config-plugins');

const MARKER = 'NSStringFromClass(ExpoModulesProvider.self)';
const ANCHOR = 'let delegate = ReactNativeDelegate()';

/**
 * Precompiled ExpoModulesCore leaves the generated provider as an ObjC class
 * stub. NSClassFromString misses it, so requireNativeModule throws for every
 * Expo module. Touching the class realizes the stub before that lookup.
 */
function withExpoModulesProvider(config) {
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.contents.includes(MARKER)) {
      return mod;
    }
    if (!mod.modResults.contents.includes(ANCHOR)) {
      throw new Error('AppDelegate is missing the React Native startup, so Expo modules cannot be registered.');
    }
    mod.modResults.contents = mod.modResults.contents.replace(
      ANCHOR,
      `_ = ${MARKER}\n    ${ANCHOR}`,
    );
    return mod;
  });
}

module.exports = withExpoModulesProvider;

const { withPodfileProperties } = require('@expo/config-plugins');

/** Precompiled ExpoModulesCore leaves ExpoModulesProvider unregistered, so the app dies or misses every native module. */
function withSourceExpoModules(config) {
  return withPodfileProperties(config, (mod) => {
    mod.modResults.EXPO_USE_PRECOMPILED_MODULES = 'false';
    return mod;
  });
}

module.exports = withSourceExpoModules;

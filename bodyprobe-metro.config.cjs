const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// One-shot CLI builds have no watcher, so lazy SHA-1 never resolves.
config.watcher.unstable_lazySha1 = false;

module.exports = config;

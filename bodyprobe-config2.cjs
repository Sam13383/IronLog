const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
console.log('watcher:', JSON.stringify(config.watcher));
console.log('haste:', JSON.stringify(config.haste));
console.log('resolver.getModulesRunBeforeMainModule?');
console.log('server:', JSON.stringify(config.server));

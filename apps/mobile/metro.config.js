const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Resolve the monorepo workspace packages (api-client, design-system)
// which live outside apps/mobile.
config.watchFolders = [require("path").resolve(__dirname, "../..")];
config.resolver.nodeModulesPaths = [
  require("path").resolve(__dirname, "node_modules"),
  require("path").resolve(__dirname, "../../node_modules"),
];

module.exports = config;

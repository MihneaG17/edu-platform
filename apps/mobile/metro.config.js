const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// Watch the monorepo root so pnpm symlinks resolve cleanly
config.watchFolders = [monorepoRoot];

// Resolve packages from apps/mobile/node_modules first, then monorepo root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Enable symlink resolution for pnpm workspaces
config.resolver.unstable_enableSymlinks = true;

module.exports = config;

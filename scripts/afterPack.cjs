const fs = require('fs');
const path = require('path');

/**
 * electron-builder afterPack hook
 * Ensures bundled ffmpeg-static and ffprobe-static binaries unpacked from app.asar
 * maintain executable permissions (0o755) across Linux and macOS targets.
 */
exports.default = async function afterPack(context) {
  const { appOutDir, electronPlatformName } = context;
  if (electronPlatformName === 'win32') {
    return;
  }

  const resourcesDir =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
      : path.join(appOutDir, 'resources');

  const unpackedNodeModules = path.join(resourcesDir, 'app.asar.unpacked', 'node_modules');
  if (!fs.existsSync(unpackedNodeModules)) {
    return;
  }

  const chmodRecursive = (dirPath) => {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        chmodRecursive(fullPath);
      } else if (entry.name.startsWith('ffmpeg') || entry.name.startsWith('ffprobe')) {
        try {
          fs.chmodSync(fullPath, 0o755);
          console.log(`[afterPack] Set 0755 executable permission on: ${fullPath}`);
        } catch (err) {
          console.warn(`[afterPack] Failed to chmod ${fullPath}:`, err);
        }
      }
    }
  };

  chmodRecursive(path.join(unpackedNodeModules, 'ffmpeg-static'));
  chmodRecursive(path.join(unpackedNodeModules, 'ffprobe-static'));
};

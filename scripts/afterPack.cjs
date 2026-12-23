const fs = require('fs');
const path = require('path');
const { detectBinaryTarget } = require('./prepare-ffmpeg.cjs');

const ARCH_ENUM_MAP = {
  0: 'ia32',
  1: 'x64',
  2: 'armv7l',
  3: 'arm64',
  4: 'universal',
};

/**
 * electron-builder afterPack hook:
 * 1. Prunes foreign OS/architecture binaries from unpacked `ffprobe-static/bin`
 *    (shrinks installers by ~170-275 MB and prevents macOS codesign issues on ELF/PE files).
 * 2. Verifies bundled `ffmpeg-static` binary exists and matches the target platform/arch.
 * 3. Ensures exact `ffmpeg` / `ffprobe` binaries maintain 0o755 executable permissions on Linux & macOS
 *    (without marking text files like ffmpeg.LICENSE / ffmpeg.README as executable).
 */
exports.default = async function afterPack(context) {
  const { appOutDir, electronPlatformName, arch } = context;
  const targetArch = typeof arch === 'number' ? ARCH_ENUM_MAP[arch] || 'x64' : String(arch || 'x64');

  const resourcesDir =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
      : path.join(appOutDir, 'resources');

  const unpackedNodeModules = path.join(resourcesDir, 'app.asar.unpacked', 'node_modules');
  if (!fs.existsSync(unpackedNodeModules)) {
    return;
  }

  // 1. Prune unused ffprobe-static binaries for other platforms & architectures
  const ffprobeBinRoot = path.join(unpackedNodeModules, 'ffprobe-static', 'bin');
  if (fs.existsSync(ffprobeBinRoot)) {
    for (const platformDir of fs.readdirSync(ffprobeBinRoot)) {
      const fullPlatformDir = path.join(ffprobeBinRoot, platformDir);
      if (platformDir !== electronPlatformName) {
        fs.rmSync(fullPlatformDir, { recursive: true, force: true });
        console.log(`[afterPack] Pruned foreign ffprobe-static platform dir: ${platformDir}`);
        continue;
      }

      if (fs.statSync(fullPlatformDir).isDirectory()) {
        for (const archDir of fs.readdirSync(fullPlatformDir)) {
          const keep =
            targetArch === 'universal'
              ? archDir === 'x64' || archDir === 'arm64'
              : archDir === targetArch;
          if (!keep) {
            fs.rmSync(path.join(fullPlatformDir, archDir), { recursive: true, force: true });
            console.log(`[afterPack] Pruned unused ffprobe-static arch dir: ${platformDir}/${archDir}`);
          }
        }
      }
    }
  }

  // 2. Verify bundled ffmpeg-static binary matches the target platform & architecture
  const ffmpegExeName = electronPlatformName === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const unpackedFfmpeg = path.join(unpackedNodeModules, 'ffmpeg-static', ffmpegExeName);
  const detected = detectBinaryTarget(unpackedFfmpeg);
  if (!detected) {
    throw new Error(`[afterPack] Bundled ffmpeg binary missing or unreadable at ${unpackedFfmpeg}`);
  }
  const archMatches =
    targetArch === 'universal'
      ? detected.arch === 'x64' || detected.arch === 'arm64' || detected.arch === 'universal'
      : detected.arch === targetArch;
  if (detected.platform !== electronPlatformName || !archMatches) {
    throw new Error(
      `[afterPack] Bundled ffmpeg binary mismatch! Expected ${electronPlatformName}/${targetArch}, found ${detected.platform}/${detected.arch} at ${unpackedFfmpeg}`
    );
  }
  console.log(
    `[afterPack] Verified bundled ffmpeg binary: ${detected.platform}/${detected.arch} (${unpackedFfmpeg})`
  );

  // 3. Ensure executable permissions on exact binary files for Linux & macOS
  if (electronPlatformName === 'win32') {
    return;
  }

  const chmodBinariesRecursive = (dirPath) => {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        chmodBinariesRecursive(fullPath);
      } else if (entry.name === 'ffmpeg' || entry.name === 'ffprobe') {
        try {
          fs.chmodSync(fullPath, 0o755);
          console.log(`[afterPack] Set 0755 executable permission on: ${fullPath}`);
        } catch (err) {
          console.warn(`[afterPack] Failed to chmod ${fullPath}:`, err);
        }
      }
    }
  };

  chmodBinariesRecursive(path.join(unpackedNodeModules, 'ffmpeg-static'));
  chmodBinariesRecursive(path.join(unpackedNodeModules, 'ffprobe-static'));
};

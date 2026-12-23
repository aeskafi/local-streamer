#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

/**
 * Inspects ELF / Mach-O / PE binary header to detect target platform and arch.
 * Returns { platform, arch } or null if unknown/unreadable.
 */
function detectBinaryTarget(filePath) {
  if (!fs.existsSync(filePath)) return null;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    if (bytesRead < 20) return null;

    // ELF (Linux): 0x7f 'E' 'L' 'F'
    if (header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46) {
      const isLE = header[5] === 1;
      const eMachine = isLE ? header.readUInt16LE(18) : header.readUInt16BE(18);
      const archMap = { 0x3e: 'x64', 0xb7: 'arm64', 0x03: 'ia32', 0x28: 'arm' };
      return { platform: 'linux', arch: archMap[eMachine] || `elf-0x${eMachine.toString(16)}` };
    }

    // Mach-O 64-bit little-endian (macOS): 0xcf 0xfa 0xed 0xfe
    if (header[0] === 0xcf && header[1] === 0xfa && header[2] === 0xed && header[3] === 0xfe) {
      const cpuType = header.readUInt32LE(4);
      const archMap = { 0x01000007: 'x64', 0x0100000c: 'arm64' };
      return { platform: 'darwin', arch: archMap[cpuType] || `macho-0x${cpuType.toString(16)}` };
    }

    // Mach-O universal fat binary: 0xca 0xfe 0xba 0xbe
    if (header[0] === 0xca && header[1] === 0xfe && header[2] === 0xba && header[3] === 0xbe) {
      return { platform: 'darwin', arch: 'universal' };
    }

    // PE / MZ (Windows): 'M' 'Z'
    if (header[0] === 0x4d && header[1] === 0x5a && bytesRead >= 64) {
      const peOffset = header.readUInt32LE(0x3c);
      if (peOffset + 6 <= bytesRead) {
        if (
          header[peOffset] === 0x50 &&
          header[peOffset + 1] === 0x45 &&
          header[peOffset + 2] === 0x00 &&
          header[peOffset + 3] === 0x00
        ) {
          const machine = header.readUInt16LE(peOffset + 4);
          const archMap = { 0x8664: 'x64', 0x014c: 'ia32', 0xaa64: 'arm64' };
          return { platform: 'win32', arch: archMap[machine] || `pe-0x${machine.toString(16)}` };
        }
      }
    }
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function normalizePlatform(input) {
  const val = (input || process.platform).toLowerCase();
  if (val === 'mac' || val === 'macos' || val === 'osx' || val === 'darwin') return 'darwin';
  if (val === 'win' || val === 'windows' || val === 'win32') return 'win32';
  if (val === 'linux') return 'linux';
  throw new Error(`Unsupported platform: ${input}`);
}

function normalizeArch(input) {
  const val = (input || process.arch).toLowerCase();
  if (val === 'x64' || val === 'amd64' || val === 'x86_64') return 'x64';
  if (val === 'arm64' || val === 'aarch64') return 'arm64';
  if (val === 'ia32' || val === 'x86') return 'ia32';
  throw new Error(`Unsupported arch: ${input}`);
}

function parseCliArgs(argv) {
  let platform = process.platform;
  let arch = process.arch;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--platform' && argv[i + 1]) {
      platform = argv[++i];
    } else if (arg.startsWith('--platform=')) {
      platform = arg.slice('--platform='.length);
    } else if (arg === '--arch' && argv[i + 1]) {
      arch = argv[++i];
    } else if (arg.startsWith('--arch=')) {
      arch = arg.slice('--arch='.length);
    }
  }
  return {
    platform: normalizePlatform(platform),
    arch: normalizeArch(arch),
  };
}

function main() {
  const { platform, arch } = parseCliArgs(process.argv.slice(2));
  const ffmpegPkgDir = path.resolve(__dirname, '..', 'node_modules', 'ffmpeg-static');
  const installScript = path.join(ffmpegPkgDir, 'install.js');

  if (!fs.existsSync(installScript)) {
    console.error(`[prepare-ffmpeg] ERROR: ffmpeg-static not found at ${ffmpegPkgDir}`);
    process.exit(1);
  }

  const exeName = platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const otherExeName = platform === 'win32' ? 'ffmpeg' : 'ffmpeg.exe';
  const targetBinPath = path.join(ffmpegPkgDir, exeName);
  const otherBinPath = path.join(ffmpegPkgDir, otherExeName);

  // Remove opposite-OS binary name if present (e.g. leftover ffmpeg.exe when switching to linux)
  if (fs.existsSync(otherBinPath)) {
    fs.unlinkSync(otherBinPath);
  }

  const existing = detectBinaryTarget(targetBinPath);
  if (existing && existing.platform === platform && existing.arch === arch) {
    console.log(`[prepare-ffmpeg] Verified existing ffmpeg-static binary: ${platform}/${arch} (${targetBinPath})`);
    return;
  }

  console.log(
    `[prepare-ffmpeg] Swapping ffmpeg-static binary (${existing ? `${existing.platform}/${existing.arch}` : 'missing'} -> ${platform}/${arch})...`
  );

  for (const stale of [targetBinPath, `${targetBinPath}.LICENSE`, `${targetBinPath}.README`]) {
    if (fs.existsSync(stale)) {
      fs.unlinkSync(stale);
    }
  }

  const res = spawnSync(process.execPath, [installScript], {
    stdio: 'inherit',
    env: {
      ...process.env,
      npm_config_platform: platform,
      npm_config_arch: arch,
    },
  });

  if (res.status !== 0) {
    console.error(`[prepare-ffmpeg] ERROR: ffmpeg-static/install.js exited with code ${res.status}`);
    process.exit(res.status || 1);
  }

  const verified = detectBinaryTarget(targetBinPath);
  if (!verified || verified.platform !== platform || verified.arch !== arch) {
    console.error(
      `[prepare-ffmpeg] ERROR: Binary verification failed! Expected ${platform}/${arch}, got ${
        verified ? `${verified.platform}/${verified.arch}` : 'unreadable/missing'
      }`
    );
    process.exit(1);
  }

  if (platform !== 'win32') {
    fs.chmodSync(targetBinPath, 0o755);
  }
  console.log(`[prepare-ffmpeg] Ready: ${verified.platform}/${verified.arch} (${targetBinPath})`);
}

if (require.main === module) {
  main();
}

module.exports = { detectBinaryTarget };

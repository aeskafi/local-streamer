const { spawn } = require('child_process');
const path = require('path');

const electronBin = require('electron');
const projectRoot = path.resolve(__dirname, '..');

const proc = spawn(electronBin, [projectRoot, '--no-sandbox'], {
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env },
});

const IGNORE_PATTERN =
  /Fontconfig warning:|GetVSyncParametersIfAvailable\(\) failed|atom_cache\.cc|dbus\/bus\.cc/i;

proc.stdout.on('data', (chunk) => {
  const lines = chunk.toString('utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line) continue;
    if (!IGNORE_PATTERN.test(line)) {
      process.stdout.write(line + '\n');
    }
  }
});

proc.stderr.on('data', (chunk) => {
  const lines = chunk.toString('utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line) continue;
    if (!IGNORE_PATTERN.test(line)) {
      process.stderr.write(line + '\n');
    }
  }
});

proc.on('close', (code) => {
  process.exit(code ?? 0);
});

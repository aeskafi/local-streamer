import { describe, expect, it, vi } from 'vitest';
import {
  executeSystemPowerAction,
  getPowerCommandCandidates,
} from '../../electron/powerManager';

describe('Cross-Platform Post-Stream Power Manager (electron/powerManager.ts)', () => {
  it('returns empty candidates for none and quit-app', () => {
    expect(getPowerCommandCandidates('none', 'linux')).toEqual([]);
    expect(getPowerCommandCandidates('quit-app', 'win32')).toEqual([]);
  });

  it('returns systemd, logind D-Bus, and KDE fallback chain for Linux sleep & shutdown', () => {
    const sleepCmds = getPowerCommandCandidates('sleep', 'linux');
    expect(sleepCmds.length).toBeGreaterThanOrEqual(4);
    expect(sleepCmds[0]).toEqual({
      command: 'systemctl',
      args: ['suspend', '-i'],
      label: 'systemctl suspend -i',
    });
    expect(sleepCmds.some((c) => c.command === 'busctl')).toBe(true);
    expect(sleepCmds.some((c) => c.command === 'dbus-send')).toBe(true);

    const shutdownCmds = getPowerCommandCandidates('shutdown', 'linux');
    expect(shutdownCmds.length).toBeGreaterThanOrEqual(5);
    expect(shutdownCmds[0]).toEqual({
      command: 'systemctl',
      args: ['poweroff', '-i'],
      label: 'systemctl poweroff -i',
    });
    expect(shutdownCmds.some((c) => c.command === 'busctl')).toBe(true);
    expect(shutdownCmds.some((c) => c.command === 'shutdown')).toBe(true);
  });

  it('returns PowerShell SetSuspendState and shutdown.exe for Windows (win32)', () => {
    const sleepCmds = getPowerCommandCandidates('sleep', 'win32');
    expect(sleepCmds[0].command).toBe('powershell.exe');
    expect(sleepCmds[0].args.join(' ')).toContain('SetSuspendState("Suspend"');
    expect(sleepCmds[1].command).toBe('rundll32.exe');

    const shutdownCmds = getPowerCommandCandidates('shutdown', 'win32');
    expect(shutdownCmds[0]).toEqual({
      command: 'shutdown.exe',
      args: ['/s', '/t', '0', '/f'],
      label: 'shutdown.exe /s /t 0 /f',
    });
  });

  it('returns pmset and osascript System Events for macOS (darwin)', () => {
    const sleepCmds = getPowerCommandCandidates('sleep', 'darwin');
    expect(sleepCmds[0]).toEqual({
      command: 'pmset',
      args: ['sleepnow'],
      label: 'pmset sleepnow',
    });
    expect(sleepCmds[1].command).toBe('osascript');

    const shutdownCmds = getPowerCommandCandidates('shutdown', 'darwin');
    expect(shutdownCmds[0].command).toBe('osascript');
    expect(shutdownCmds[1].command).toBe('shutdown');
  });

  it('returns generic POSIX / BSD fallbacks for other platforms (freebsd)', () => {
    const sleepCmds = getPowerCommandCandidates('sleep', 'freebsd');
    expect(sleepCmds[0].command).toBe('acpiconf');

    const shutdownCmds = getPowerCommandCandidates('shutdown', 'freebsd');
    expect(shutdownCmds[0].command).toBe('shutdown');
  });

  it('executes dryRun safely across all platforms without spawning real OS power commands', () => {
    const linuxSleep = executeSystemPowerAction('sleep', {
      platform: 'linux',
      dryRun: true,
    });
    expect(linuxSleep.ok).toBe(true);
    expect(linuxSleep.commandUsed).toBe('systemctl suspend -i');

    const winShutdown = executeSystemPowerAction('shutdown', {
      platform: 'win32',
      dryRun: true,
    });
    expect(winShutdown.ok).toBe(true);
    expect(winShutdown.commandUsed).toBe('shutdown.exe /s /t 0 /f');

    const macSleep = executeSystemPowerAction('sleep', {
      platform: 'darwin',
      dryRun: true,
    });
    expect(macSleep.ok).toBe(true);
    expect(macSleep.commandUsed).toBe('pmset sleepnow');

    const onQuit = vi.fn();
    const quitRes = executeSystemPowerAction('quit-app', {
      platform: 'linux',
      dryRun: false,
      onQuitApp: onQuit,
    });
    expect(quitRes.ok).toBe(true);
    expect(onQuit).toHaveBeenCalledTimes(1);
  });
});

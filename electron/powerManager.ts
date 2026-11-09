import { spawnSync } from 'child_process';
import { PostStreamPowerAction } from './types';

export interface PowerExecutionResult {
  ok: boolean;
  action: PostStreamPowerAction;
  platform: NodeJS.Platform;
  commandUsed?: string;
  error?: string;
}

export interface PowerCommandCandidate {
  command: string;
  args: string[];
  label: string;
}

/**
 * Returns the ordered fallback chain of OS power-management commands for
 * Sleep (Suspend) or Shut Down across Linux (systemd/logind/D-Bus/KDE/SteamOS),
 * Windows (Win32 powrprof / shutdown.exe), and macOS (pmset / AppleScript / shutdown).
 */
export function getPowerCommandCandidates(
  action: PostStreamPowerAction,
  platform: NodeJS.Platform = process.platform
): PowerCommandCandidate[] {
  if (action === 'none' || action === 'quit-app') {
    return [];
  }

  if (platform === 'linux') {
    if (action === 'sleep') {
      return [
        {
          command: 'systemctl',
          args: ['suspend', '-i'],
          label: 'systemctl suspend -i',
        },
        {
          command: 'busctl',
          args: [
            '--system',
            'call',
            'org.freedesktop.login1',
            '/org/freedesktop/login1',
            'org.freedesktop.login1.Manager',
            'Suspend',
            'b',
            'true',
          ],
          label: 'busctl org.freedesktop.login1.Manager.Suspend',
        },
        {
          command: 'dbus-send',
          args: [
            '--system',
            '--print-reply',
            '--dest=org.freedesktop.login1',
            '/org/freedesktop/login1',
            'org.freedesktop.login1.Manager.Suspend',
            'boolean:true',
          ],
          label: 'dbus-send org.freedesktop.login1.Manager.Suspend',
        },
        {
          command: 'loginctl',
          args: ['suspend'],
          label: 'loginctl suspend',
        },
        {
          command: 'qdbus',
          args: [
            'org.freedesktop.PowerManagement',
            '/org/freedesktop/PowerManagement',
            'Suspend',
          ],
          label: 'qdbus org.freedesktop.PowerManagement.Suspend',
        },
      ];
    }

    // Linux 'shutdown'
    return [
      {
        command: 'systemctl',
        args: ['poweroff', '-i'],
        label: 'systemctl poweroff -i',
      },
      {
        command: 'busctl',
        args: [
          '--system',
          'call',
          'org.freedesktop.login1',
          '/org/freedesktop/login1',
          'org.freedesktop.login1.Manager',
          'PowerOff',
          'b',
          'true',
        ],
        label: 'busctl org.freedesktop.login1.Manager.PowerOff',
      },
      {
        command: 'dbus-send',
        args: [
          '--system',
          '--print-reply',
          '--dest=org.freedesktop.login1',
          '/org/freedesktop/login1',
          'org.freedesktop.login1.Manager.PowerOff',
          'boolean:true',
        ],
        label: 'dbus-send org.freedesktop.login1.Manager.PowerOff',
      },
      {
        command: 'qdbus',
        args: ['org.kde.Shutdown', '/Shutdown', 'logoutAndShutdown'],
        label: 'qdbus org.kde.Shutdown.logoutAndShutdown',
      },
      {
        command: 'shutdown',
        args: ['-h', 'now'],
        label: 'shutdown -h now',
      },
      {
        command: 'poweroff',
        args: [],
        label: 'poweroff',
      },
    ];
  }

  if (platform === 'win32') {
    if (action === 'sleep') {
      return [
        {
          command: 'powershell.exe',
          args: [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)',
          ],
          label: 'PowerShell SetSuspendState(Suspend)',
        },
        {
          command: 'rundll32.exe',
          args: ['powrprof.dll,SetSuspendState', '0,1,0'],
          label: 'rundll32.exe powrprof.dll,SetSuspendState 0,1,0',
        },
      ];
    }

    // Windows 'shutdown'
    return [
      {
        command: 'shutdown.exe',
        args: ['/s', '/t', '0', '/f'],
        label: 'shutdown.exe /s /t 0 /f',
      },
      {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-Command', 'Stop-Computer -Force'],
        label: 'PowerShell Stop-Computer -Force',
      },
    ];
  }

  if (platform === 'darwin') {
    if (action === 'sleep') {
      return [
        {
          command: 'pmset',
          args: ['sleepnow'],
          label: 'pmset sleepnow',
        },
        {
          command: 'osascript',
          args: ['-e', 'tell application "System Events" to sleep'],
          label: 'osascript System Events sleep',
        },
      ];
    }

    // macOS 'shutdown'
    return [
      {
        command: 'osascript',
        args: ['-e', 'tell app "System Events" to shut down'],
        label: 'osascript System Events shut down',
      },
      {
        command: 'shutdown',
        args: ['-h', 'now'],
        label: 'shutdown -h now',
      },
    ];
  }

  // Generic POSIX / BSD fallback
  if (action === 'sleep') {
    return [
      {
        command: 'acpiconf',
        args: ['-s', '3'],
        label: 'acpiconf -s 3',
      },
    ];
  }

  return [
    {
      command: 'shutdown',
      args: ['-p', 'now'],
      label: 'shutdown -p now',
    },
    {
      command: 'poweroff',
      args: [],
      label: 'poweroff',
    },
  ];
}

/**
 * Executes the requested OS power action (sleep, shutdown, or quit-app)
 * using the platform-appropriate fallback chain.
 */
export function executeSystemPowerAction(
  action: PostStreamPowerAction,
  options?: {
    platform?: NodeJS.Platform;
    dryRun?: boolean;
    onQuitApp?: () => void;
    onLog?: (msg: string, level?: 'api' | 'warn' | 'error') => void;
  }
): PowerExecutionResult {
  const platform = options?.platform || process.platform;
  const log = options?.onLog;

  if (action === 'none') {
    return { ok: true, action, platform };
  }

  if (action === 'quit-app') {
    log?.('[Power Manager] Post-stream action: Closing LocalStreamer Studio cleanly.', 'api');
    if (!options?.dryRun) {
      options?.onQuitApp?.();
    }
    return {
      ok: true,
      action,
      platform,
      commandUsed: 'app.quit()',
    };
  }

  const candidates = getPowerCommandCandidates(action, platform);
  if (candidates.length === 0) {
    return {
      ok: false,
      action,
      platform,
      error: `No power command candidates available for action "${action}" on platform "${platform}".`,
    };
  }

  if (options?.dryRun) {
    return {
      ok: true,
      action,
      platform,
      commandUsed: candidates[0].label,
    };
  }

  const errors: string[] = [];

  for (const candidate of candidates) {
    try {
      log?.(
        `[Power Manager] Executing post-stream ${action.toUpperCase()} on ${platform} via: ${candidate.label}`,
        'api'
      );
      const res = spawnSync(candidate.command, candidate.args, {
        encoding: 'utf8',
        timeout: 8000,
        windowsHide: true,
      });

      if (res.status === 0 && !res.error) {
        return {
          ok: true,
          action,
          platform,
          commandUsed: candidate.label,
        };
      }

      const stderrMsg = (res.stderr || res.stdout || res.error?.message || `exit ${res.status}`).trim();
      errors.push(`${candidate.label}: ${stderrMsg}`);
    } catch (err: any) {
      errors.push(`${candidate.label}: ${err?.message || 'spawn error'}`);
    }
  }

  const combinedError = `All ${action} commands failed on ${platform}: ${errors.join(' | ')}`;
  log?.(`[Power Manager] ${combinedError}`, 'error');

  return {
    ok: false,
    action,
    platform,
    error: combinedError,
  };
}

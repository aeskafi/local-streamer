# Security Policy

## Supported Versions

Security updates are applied to the latest release on the `main` branch.

## Reporting a Vulnerability

If you discover a security vulnerability in LocalStreamer Studio (for example, in OAuth token handling, Electron IPC, FFmpeg command construction, or installer packaging), please **do not** open a public GitHub issue.

Instead, report it privately via **GitHub Security Advisories** ("Report a vulnerability" in the repository's **Security** tab).

Please include:
- A clear description of the vulnerability and its potential impact.
- Steps to reproduce or a proof of concept.
- Affected OS/platform and version.

We will acknowledge receipt promptly and work with you on a fix before any public disclosure.

## Credential & Token Handling

- Stream keys and OAuth tokens are stored strictly locally on your machine—never sent to any third-party telemetry or backend server.
- OAuth tokens are encrypted at rest via Electron's OS Keychain (`safeStorage`), falling back to AES-256-GCM with a per-installation random key (`0600`) when an OS keyring is unavailable.
- Never commit `.env` or Google Cloud `client_secret_*.json` files to version control.

# Contributing to LocalStreamer Studio

Thank you for your interest in contributing to LocalStreamer Studio!

## Development Setup

```bash
git clone https://github.com/aeskafi/local-streamer.git
cd local-streamer
npm install
npm run dev
```

## Before Opening a Pull Request

1. Run TypeScript checks and the unit test suite:
   ```bash
   npm run typecheck
   npm test
   ```
2. Verify the production bundle builds cleanly:
   ```bash
   npm run build
   ```
3. Never commit personal stream keys, `.env` files, OAuth tokens, or `client_secret_*.json` files.
4. Keep changes focused and include tests for new engine, scheduler, or IPC behavior.

## Release Process (Maintainers)

Multi-platform installers (Windows, macOS Apple Silicon & Intel, Linux x64/arm64, and the Steam Deck transfer bundle) are built automatically via GitHub Actions when a semver tag is pushed:

```bash
npm version patch   # or minor / major
git push origin main --follow-tags
```

You can also trigger a build manually via **Actions → Release Multi-Platform Builds → Run workflow**.

# Gelato Project Guidelines

## Release Packaging Rule

- Whenever application source code or build configuration (`src/`, `src-tauri/`, `index.html`, `package.json`, `vite.config.ts`) is modified:
  1. Run `bun run tauri:build` (which runs `tauri build --no-bundle && bun run package:zip`) to rebuild `src-tauri/target/release/gelato.exe` and update `gelato-x64.zip` at the repository root.
  2. If `rustc` or `cargo` is not found in the current PowerShell session, refresh `Path`, `CARGO_HOME`, and `RUSTUP_HOME` from the Windows `Machine`/`User` registry environment before running `bun run tauri:build`.
  3. Report the updated `gelato-x64.zip` SHA256 hash in the response when applicable.
- Keep `gelato-x64.zip` and `data/` gitignored in `.gitignore`.

## Portable Data & Testing Safety

- All runtime data (`settings.json`, `webview2/`, `cache/`, `logs/`) must stay inside `<app_dir>/data` (or `<workspace>/data` in debug builds), never under `%APPDATA%` or `%LOCALAPPDATA%`.
- Automated tests may inspect the local Scoop installation read-only, but any destructive tests (cache deletion, version cleanup, `config.json` writes) must only target temporary directories.

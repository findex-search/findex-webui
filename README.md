<p align="center"><img src="assets/banner.svg" alt="findex web UI" width="100%"></p>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a> <img src="https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white" alt="Language"> <img src="https://img.shields.io/badge/status-alpha-orange" alt="Status: alpha"> <a href="https://findex-search.github.io"><img src="https://img.shields.io/badge/docs-findex-search.github.io-2563eb" alt="Docs"></a> <img src="https://img.shields.io/badge/AI--assisted-yes-8b5cf6" alt="AI-assisted"></p>

# findex web UI

The findex web UI: a fast, keyboard-first search page for your findex Server, served by Caddy.

Part of **[findex](https://github.com/findex-search)**, a self-hosted, multi-device file search: Agents on Windows, Linux and Android report their files to one Server, which you search from a web UI, the CLI, AI assistants (MCP) or the Everything app (works with the Everything app by voidtools).

<details>
<summary><b>Screenshots</b> (demo data)</summary>
<br>

<table>
<tr><td align="center" valign="top"><a href="assets/screenshots/search-light.png"><img src="assets/screenshots/search-light.png" alt="Search" width="100%"></a><br><b>Search</b><br><sub>Instant results across all Devices (light theme)</sub></td><td align="center" valign="top"><a href="assets/screenshots/search-dark.png"><img src="assets/screenshots/search-dark.png" alt="Dark theme" width="100%"></a><br><b>Dark theme</b><br><sub>Follows the system colour scheme</sub></td><td align="center" valign="top"><a href="assets/screenshots/search-folders.png"><img src="assets/screenshots/search-folders.png" alt="Folders too" width="100%"></a><br><b>Folders too</b><br><sub>Folders and files in one list</sub></td></tr>
<tr><td align="center" valign="top"><a href="assets/screenshots/modules.png"><img src="assets/screenshots/modules.png" alt="Modules" width="100%"></a><br><b>Modules</b><br><sub>Admins approve each Module's permissions</sub></td><td align="center" valign="top"><a href="assets/screenshots/mobile.png"><img src="assets/screenshots/mobile.png" alt="Phone width" width="100%"></a><br><b>Phone width</b><br><sub>The same page on a phone</sub></td><td align="center" valign="top"><a href="assets/screenshots/login.png"><img src="assets/screenshots/login.png" alt="Login" width="100%"></a><br><b>Login</b><br><sub>Session cookie, HTTPS only</sub></td></tr>
</table>

</details>

## Run

The image serves the UI and forwards `/api` and `/mcp` to the core, so the browser sees one
origin:

```sh
docker build -t findex-web .
docker run -e FINDEX_CORE=findex-core:8480 -e FINDEX_WEB_ADDRESS=findex.example -p 443:443 findex-web
```

Browser logins need HTTPS (the session cookie is `Secure`). Keyboard: `/` focuses the search box.

## Develop

```sh
corepack pnpm install
corepack pnpm gate    # typecheck, lint, tests, build
```

## Docs

Architecture, glossary, threat model and operations: **https://findex-search.github.io**

> [!NOTE]
> **AI disclosure.** findex is written largely by AI coding agents (Claude, Codex) under the
> direction and review of a human maintainer. Every change goes through strict lints, tests and
> independent AI audits before release, but read the code and keep backups before you trust it
> with your data.

## License

MIT. See [LICENSE](LICENSE).

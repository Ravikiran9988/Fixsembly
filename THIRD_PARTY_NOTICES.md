# Third-party notices

The root [MIT License](LICENSE) applies to original Fixsembly code and documentation owned by the project copyright holder. It does not replace or override the licenses of third-party materials.

## Notable frontend runtime packages

| Package | Locked version | License |
|---|---:|---|
| React Router / React Router DOM | 7.18.7 | MIT |
| Monaco Editor | 0.58.0 | MIT |
| DOMPurify npm dependency | 3.5.1 | MPL-2.0 OR Apache-2.0 |
| Monaco's vendored DOMPurify copy | 3.4.17 | MPL-2.0 OR Apache-2.0 |
| @vscode/diff | 0.0.2-145 | MIT |
| Marked (Monaco dependency) | 14.0.0 | MIT |
| Archivo | bundled WOFF2 | SIL Open Font License 1.1 |
| JetBrains Mono | bundled WOFF2 | SIL Open Font License 1.1 |
| Schibsted Grotesk | bundled WOFF2 | SIL Open Font License 1.1 |

The root DOMPurify dependency is pinned to 3.5.1 and overridden in the npm dependency graph. Monaco Editor 0.58.0 also vendors a separate 3.4.17 sanitizer implementation in its editor distribution. The root npm override does **not** rewrite that vendored file. The app uses Monaco as a read-only code/diff viewer and does not enable DOMPurify's `SAFE_FOR_TEMPLATES` mode; review this limitation when changing the editor's Markdown/rendering behavior or upgrading Monaco. See [Deployment](docs/DEPLOYMENT.md).

## Font licences and attribution

The repository bundles the following font files:

- **Archivo** — Copyright 2020 The Archivo Project Authors. Source: [Omnibus-Type/Archivo](https://github.com/Omnibus-Type/Archivo). License: [SIL Open Font License 1.1](FONT-LICENSES/Archivo-OFL.txt).
- **JetBrains Mono** — Copyright 2020 The JetBrains Mono Project Authors. Source: [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono). License: [SIL Open Font License 1.1](FONT-LICENSES/JetBrains-Mono-OFL.txt).
- **Schibsted Grotesk** — Copyright 2023 The Schibsted-Grotesk Project Authors. Source: [Schibsted/Schibsted-Grotesk](https://github.com/schibsted/Schibsted-Grotesk). License: [SIL Open Font License 1.1](FONT-LICENSES/Schibsted-Grotesk-OFL.txt).

The exact upstream OFL 1.1 text for each bundled family is included in `FONT-LICENSES/`.

## Other dependencies and assets

Python packages are governed by the licenses published by their respective maintainers. npm packages not listed above, icons, design resources, and agent/developer workflow materials may have separate license and attribution requirements. Consult the exact package manifest/lockfile and upstream notices before redistributing a third-party component or asset separately.

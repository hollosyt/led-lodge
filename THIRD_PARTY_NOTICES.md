# LED Lodge and WLED

LED Lodge uses [WLED 16.0.1](https://github.com/wled/WLED/tree/v16.0.1), copyright 2016–present Christian Schwinne and individual WLED contributors. The [MeowScript WebAssembly engine adaptation](https://github.com/MeowScript-LLC/fx-eupl-src/tree/web-simulator-1.0.6/web-simulator/tools/sim-engine) is copyright 2026 MeowScript LLC. Both are available under the [EUPL 1.2](LICENSE). This independent prototype is unaffiliated with either project.

The local engine is built from that source with the changes in [firmware/build.py](firmware/build.py), dated 2026-12-14. This script retrieves the exact upstream sources, checks their SHA-256 hashes, increases the virtual framebuffer limit, exposes the input for Copy Segment, and extracts the catalog and palette names from the WLED source. The TypeScript host supplies a clock, maps colors to the sphere, and provides separate browser previews of Image and Scrolling Text.

[Engine credits and licenses](firmware/NOTICE) and [palette sources](firmware/palettes.tsv) include the WLED and FastLED credits. The relevant license texts are included under firmware. The standalone file embeds these credits and the engine rebuild script.

# Working on LED Lodge

LED Lodge is a browser-only Three.js design tool built with React, TypeScript and Vite. Start with [README.md](README.md) for the controls, physical assumptions and limits of the preview. There is no backend or database.

## Run and verify

- Use Node 22.19 or newer and npm. Run `npm ci` in a fresh checkout and `npm run dev` for the live app.
- Run `npm test` for the Node tests in `src/core.test.ts`. The test runner strips TypeScript directly. Use explicit `.ts` imports in modules it loads, and keep geometry and data code usable without a DOM.
- Run `npm run build` to type-check, build the site and generate the offline `dist/LED-Lodge.html`. The tests alone do not type-check the app. Use `npm run preview` to check the production site.
- For visual changes, check the result in a WebGL browser. Orbit and zoom, change a slider and switch layers. Check both the illuminated assembly and **Lights** off. Test the narrow layout if you change a toolbar or panel.
- For packaging changes, open `dist/LED-Lodge.html` directly from disk. Check that an animated effect runs and the console has no missing assets. The standalone packer in `standalone.mjs` expects a single JS entry, local fonts and embedded WASM. Keep dependency notices up to date.
- Keep generated builds, local designs, browser captures and dependencies out of Git. The checked-in WebAssembly engine and its registry are intentional exceptions.

## Find the relevant code

| Change | Start here |
| --- | --- |
| App state, tabs, toolbar, import/export | `src/App.tsx`, `src/ProjectPreview.tsx`, `src/styles.css` |
| Sliders, unit fields, saved variants | `src/Controls.tsx`, `src/SavedDesigns.tsx`, the corresponding panel |
| Startup design, reset, shared project files | `src/defaults.ts`, `src/project.ts`, `bridgeDefault` in `src/bridges.ts` |
| Fibonacci placement and physical LED routing | `src/core.ts`, `src/hardware.ts`, `src/PrintedShell.ts` |
| Petals, leaves and diffuser materials | `src/botanical.ts`, `src/BotanicalPanel.tsx`, `src/BotanicalLayer.ts` |
| Both lattice frames and pixel mounts | `src/lattice.ts`, `src/useFrame.ts`, `src/ShellPanel.tsx`, `src/OuterShell.ts` |
| Bridge placement, perforated walls, rib transitions, rendering | `src/bridges.ts`, `src/bridgeMesh.ts`, `src/bridgeJoints.ts`, `src/BridgeLayer.ts` |
| Bullet wiring, slack and cable rendering | `src/shellWiring.ts`, `src/ShellWiringPanel.tsx`, `src/ShellCables.ts` |
| Camera, scene updates, LED materials and WLED playback | `src/SphereScene.tsx`, `src/lighting.ts`, `src/catalog.ts`, `src/effects.ts` |

## Adding a control

1. Add the value to the model and its defaults. Use millimeters for physical lengths and convert only at input and display. Preserve the existing tuned design unless the change calls for a new default.
2. Connect the appropriate panel and renderer. Both frames share most code. Check the outer shell and the constrained inner lattice independently. Keep randomness seeded so a shared design regenerates consistently.
3. Update the Zod schema and bounds in `src/project.ts`. Check the snapshot in `exportProject` and the restore path in `applyProject` in `src/App.tsx`. Supply defaults or a migration for existing settings files and browser-saved designs when adding required fields.
4. Add a test for the changed behavior. For settings, export a non-default design, reset, import and re-export. Compare the parsed JSON. Check that invalid input leaves the current work intact.

## Preserve these distinctions

- **Project settings** is the editable exchange format. **Sphere layout** contains calculated coordinates and wiring. WLED presets store lighting. Browser libraries and user image files stay local.
- Sphere, lattice and shell have independent effect state. Hiding lights should leave pixel locations, wire routes and effect parameters intact.
- Keep expensive geometry and routing outside the animation loop. Dispose replaced Three.js resources. Compute bridge deformations from the original frame so repeated edits do not accumulate.
- Keep the two wiring models separate. The shell and lattice use adjustable WS2811 bullet leads. The Fibonacci sphere uses the string dimensions in `src/hardware.ts`. Bridge blending is a visual preview with overlapping meshes. It does not establish a printable solid or fitted glue joint.
- Normal builds use `src/firmware/effects.wasm` and `src/firmware/registry.json` as checked in. For engine updates, review `firmware/build.py` and `THIRD_PARTY_NOTICES.md`. Rebuild with Python, Node and Zig 0.14.1, preserve upstream IDs and verify the catalog tests.

## Publishing

Pull requests run tests and a production build in `.github/workflows/site.yml`. Pushing to `main` publishes the successful standalone build as `index.html` in the separate public [Pages repository](https://github.com/hollosyt/led-lodge-site). The publish job uses the repository-scoped deploy key stored as `LED_LODGE_SITE_KEY`. Only the bundled HTML and `.nojekyll` belong in that repository. Anything embedded in the HTML is public. Make changes in this source repository and verify [the live app](https://hollosyt.github.io/led-lodge-site/) after deployment.

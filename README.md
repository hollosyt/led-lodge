# LED Lodge

[Open the live app](https://hollosyt.github.io/led-lodge-site/) · [Build and deployment status](https://github.com/hollosyt/led-lodge/actions/workflows/site.yml)

A Three.js workbench for prototyping a botanical or Fibonacci LED sphere, two illuminated lattices and adjustable bridges between them. Everything runs in the browser.

See [AGENTS.md](AGENTS.md) for the code map, setup instructions and checks for contributing changes.

Open `dist/LED-Lodge.html` in a WebGL-capable browser for the self-contained prototype. To rebuild, run `npm ci` and `npm run dev` with Node 22.19 or newer. Run `npm test` for geometry, routing, presets and effect checks. Run `npm run build` to create a static site in `dist/`.

Use **Lights** in the viewport toolbar to hide LEDs, glow, cables and ties across all visible layers. The button leaves placement, wiring and WLED settings intact. Wiring temporarily shows the electronics. Return to a geometry tab to resume the shells-only view.

## Share an editable design

1. Choose **Export → Project settings**. Send the downloaded `led-lodge-settings-….json` to someone with LED Lodge. The standalone HTML works offline.
2. Open **Import** in the header, choose the JSON file, and review the layers. **Export current settings first** makes a backup before you switch designs.
3. Choose **Load settings**. Adjust the design and export another settings file to send it back.

The file includes both sphere configurations, the active sphere style, both frames, materials, bridges, pixel placement settings, wiring, all three lighting effects, visibility, lights, grid and playback controls. LED Lodge regenerates the geometry and wiring. The camera and temporary inspection views reset on load. Saved designs and preset libraries stay local. For image effects, share the image separately and reopen it on the appropriate layer.

Use **Sphere layout** for calculated coordinates and wiring data. Use the import button beside **Save preset** for WLED preset files.

## Botanical sphere

Open **Sphere → Botanical** and select **Isolate** to work on the diffuser alone. Switch to **Fibonacci** for the original exposed beads. The two configurations keep their own diameter, LED count and wiring order. Both use the Sphere WLED channel.

- **Shape** starts from Lotus, Dahlia, Agave, Ginkgo, Peony or Fern. Rings, Golden spiral and Rosettes arrange the same curved blades in different ways. In Rosettes, set flower count, petals per flower and opening.
- **Sculpt** changes the blade profile, overlap, cupping, center fold, curl, ruffles, serration and seeded variation. The sphere diameter bounds the outermost tips and sets the space reserved inside the middle lattice.
- **Finish** previews Opal, Veins, Pleats, Frost, Cells or Silk with adjustable texture, diffusion, transmission, iridescence, rim light and shading.
- **Lights** positions a smaller Fibonacci globe inside an opal liner. The saved 114.3 mm Peony has a 62.865 mm globe with 260 internal LEDs. This puts the nearest centers about 6.03 mm apart, below the modeled 11.5 mm minimum. Increase the globe size or reduce the count before fabrication. Surface lighting blends LED colors by direction and accounts for core depth. Turn off the sphere surface to see the internal LEDs, or use **Wiring → Sphere** for the enlarged wire view. Changes that exceed the modeled spacing or reach are flagged and remain available for exploration.
- **Saved** stores bloom variants in the browser. Export → Sphere layout includes the design parameters and internal LED coordinates. Petals are zero-thickness surfaces and may intersect. Light scattering and relief are visual approximations. Validate thickness, mounting and clearances separately.

## Inner lattice

- **Lattice → Pattern** edits the middle frame independently of the outer shell. The starting design is a rounded translucent Honeycomb with 136 cyan bullets. Use the focus icon to isolate it. Each frame has its own pattern, rotation, material, LED density and wiring.
- **Base diameter** sets the unshaped diameter including rib depth. **Form → Follow shell** adds a portion of the outer profile to the inner form. Fitted diameter is twice the largest radius of the resulting plastic frame. The nominal fit allows 4 mm above the sphere and 2 mm below the shell. With pixels enabled it reserves another 20 mm where possible. Tight areas can compress rib depth or skip pixel mounts.
- **Lattice → Bridges** opens **Structure**, showing both lattices and the eight bridges in a single matte finish. **Highlight** marks the bridges in amber. **Detail** enlarges the first bridge with adjoining ribs from both frames. **Assembly** returns to the chosen materials and lighting.
- **Solid ends** controls the percentage of each span with no openings at each end, limited by waist position. **Joint thickness** sets the target wall thickness at the joins. **Rib blend length** sets how far along each frame the ribs sweep into the joint. Set the blend to zero for the original rib contours.
- Choose Voronoi, Honeycomb, Diamond, Geodesic or Ribs for open bridges. **Rod** restores the original solid supports. On the Bridges page, **Shuffle** changes only the bridge style. Adjust the number of cells around and along the bridge, rib width and depth, rounding, distortion, twist and seed.
- **Shell flare** and **Inner flare** add to the waist diameter independently. The starting Voronoi profile is 78 mm across at the shell flare, 18 mm through the waist and 50 mm across at the inner flare. These are nominal dimensions before distortion and rib thickness. Short spans compress the profile. Waist position is measured from the inner side. More pinch concentrates the flares toward the ends.
- **Pixel clearance lift** arches the spaces between contacts over nearby pixels. The solid sections flow into nearby ribs, with the LED spill and opacity of their respective frames. **Contact points** ranges from 0 to 24 with globe, ring and twin-ring placement. Adjust rotation, vertical spread and side bend. A zero bend gives a straight centerline.
- Each lattice bridge spreads over multiple rib positions where space permits. The preview reshapes both frame surfaces and blends the shading through each joint. The parts remain separate, overlapping meshes. Fabrication will require mating faces and glue clearances. The solver skips occupied inner contacts, checks nearby bullet bodies and reports how many bridges fit. The lengths follow the curved centerlines between contacts. The fitted count covers contact placement. Check the full web for intersections with ribs, other flares, pixels, wires and ties. Strength and assembly access need separate checks.
- **Saved** keeps middle designs and bridge settings in this browser. **Export → Sphere layout** includes both frames, lighting, mounts, cable paths and the bridge centerlines under `innerLattice.bridges.contacts`. Each entry includes its centerline endpoints, quadratic Bézier control point, inner lift and length in millimeters. The `roots` and `shellRoots` arrays list the inner and outer rib positions before blending.

## Outer shell

- **Shell diameter** sets the diameter of the centered sphere enclosing the plastic frame, excluding pixels. Type millimeters or inches and press Enter, or drag the slider. Resizing adjusts the base gap and keeps the inner sphere unchanged. The preview automatically reframes the assembly. Changing a form, pattern, rib depth or inner diameter can change the resulting measurement. Set the diameter last for a specific size.
- **Lattice** offers Voronoi, Honeycomb, Geodesic, Kagome, Diamond and Ribs. Tune density, rib width and depth, corner rounding, distortion and seed. White and translucent finishes use different opacity and light spill. Isolate the outer shell with the square focus icon or hide it with the eye.
- **Form** provides seven starting shapes plus stretch, taper, waist, lobes, twist and ripple. **Drop** extends the upper surface from a rounded body to a pointed junction. Drop height is expressed as a percentage of the inner radius. Read the separate body width (twice the maximum distance from the vertical axis) and overall height below the diameter slider. The base gap is the radial allowance before shaping. A round shell with a 400 mm sphere, 45 mm gap and 8 mm ribs has a 506 mm frame diameter. Surface samples have a nominal minimum radial gap of 10 mm. Check clearances on a physical prototype.
- **Pixels** previews up to 1,000 WS2811-style bullets with illustrative zip ties. By count requests a fixed quantity. By spacing fills the available rib positions down to the chosen minimum center distance, adjusting the count as the design changes. The assumed barrel is 12 mm across and 14 mm high with a 6 mm lens. Mounts on rib crests stay at least 14 mm apart at their bases. The panel reports if fewer fit. Select Sphere, Lattice or Shell in the WLED library. Each layer has its own player, brightness, effect parameters, palette, media, direction and active preset. Pause and camera controls are shared. The initial shell uses Sweep Random with the Beach palette and 500 pixels. The inner sphere uses Rainbow.
- **Shuffle** generates a new pattern and form. **Saved** stores shell variants locally, independent of WLED presets. Export → Sphere layout includes shell parameters, frame dimensions, and bullet bases in mm with unit direction vectors. The layout also stores all three lighting presets, the shell wire order, tie points, planned cable paths and per-link slack. WLED preset downloads use the selected layer’s count and addresses starting at zero.

## Lattice and shell wiring

Choose **Wiring → Lattice** or **Wiring → Shell** to inspect the black three-conductor cable. The selected stock has **100 mm of exposed wire per connection**. Adjust Free lead if your reel differs. For comparison, [BF Light Shows](https://bflightshows.com/products/xconnect-pixels-12v) lists 100 mm base-to-base, while [EZRGB](https://ezrgb-pixels.com/products/xconnect-pixels-12v-100ct) lists other lengths for WS2811 bullets. The visualization assumes roughly 1.8 mm per insulated conductor and anchors the bundle 1.5 mm above each rib crest under the bullet tie.

- **Pixel ties** lets the cable drape across openings. **Follow ribs** finds paths along the lattice, with extra ties at junctions and at intervals of roughly 40 mm. The rib route can revisit a junction. Each bullet is addressed once.
- **Double back** reverses local runs to use more of each lead on dense shells. The solver also tries to bridge gaps with nearby bullets. It is a heuristic. Hover a bullet or expand All connections to inspect the proposed order.
- Slack is computed separately between each pair of bullets. The preview distributes extra length between supports, using gravity-biased bows for modest slack and alternating folds for long excess. It matches the sampled cable centerline to the available length. Short connections show two tails, with the missing section marked by pink dashes in Wiring. An effect can still play across a gap for design exploration.
- The model excludes leads to controllers, connectors, splices and the electrical layout. Path samples avoid the inner sphere but do not simulate cable stiffness, collisions with other wires or ribs, minimum bend radii, or tie tension. Check the actual string and a representative physical sample.

Both frames are visual design studies. Rib width varies as the openings deform. The simulator does not validate stiffness, self-intersections, printability, mount retention or electrical requirements for either layer.

## Fibonacci sphere

- **Sphere** sets inner diameter, LED count or target mean spacing. The model places 12–2,500 LEDs on an equal-area Fibonacci lattice. Minimum and mean spacing are straight center-to-center distances to each point's nearest neighbor. Changing sphere diameter rescales physical measurements while the view stays framed.
- **Wiring** compares routes using the same physical LED positions. Each route uses one open chain. The proposed route must fit the fixed length of every individual lead. Show slack folds that length inside the shell. Wiring mode shows the path, with green and pink markers for its first and last LEDs. Hover a lens to inspect its zero-based wire address and Fibonacci index.
- **Printed shell** switches between matte black and white. Inspect surface zooms into the lens and changes the layer height from 0.12 through 0.32 mm. The opaque FDM approximation uses a vertical print axis, fine ridges, and local light spill. It does not calculate transmission, wall thickness, heat or voltage drop.
- **Measurements** accept inches and millimeters side by side. Internal dimensions use millimeters. String length and loose wire are shown in meters and feet.
- **All 216** searches WLED 16.0.1 built-ins by name or number. It excludes reserved slots and optional usermods. 214 run in a local WebAssembly build of WLED. Strip effects play in wire order across one continuous chain. Matrix effects sample a virtual rectangular grid by longitude and latitude. Audio uses simulated sound. Particle effects warm up for 60 ticks. Copy Segment samples a virtual strip. The browser adapts Scrolling Text and Image with local text and still image rendering. The hardware font manager, animated GIF decoder and controller storage are absent.
- **Palettes** retain all 72 firmware IDs. The simulator substitutes Lava for Fire and Default for nine other omitted palettes, labeled in the inspector. See [engine credits and sources](THIRD_PARTY_NOTICES.md).
- **Presets** stores lighting settings locally. Import a WLED state or numbered presets.json. One enabled RGB segment is fitted to the selected layer. Unsupported entries are reported. The three layers are independent logical LED sequences. The preview does not configure controller outputs. Matrix geometry, source segments and media files need separate configuration on physical hardware.
- **Export** downloads WLED lighting presets or design JSON with the printed finish, layer height, positions, wiring order and matrix sampling when active. Original coordinates are in millimeters and the inches object carries converted values. The origin is the sphere center and Y is up. The order array maps wire addresses to point indices.

## String and mounting assumptions

The [linked BTF-LIGHTING 5 V WS2812B string](https://www.amazon.com/dp/B0BVZKGYHH) has a [dimension drawing](https://m.media-amazon.com/images/I/517z0JknOuL._AC_SL1100_.jpg) showing a 9.5 × 5.4 mm bead, 100 mm center pitch and 90 mm exposed lead. The simulator assumes continuous stock, regardless of pack count. Nominal first-to-last length is (count − 1) × pitch. Leads to a controller, extra wire at joins and power wiring are excluded.

The model assumes 1.5 mm of exposed lens in a recessed oval opening and a 2 mm design gap between bead footprints. Each bead aligns with the local path on the tangent plane. A conservative 80 mm center limit allows 10 mm for the two wire attachment offsets, together up to 9.5 mm. In Fibonacci mode the solver rejects excessive spans or spacing below 11.5 mm and keeps the previous valid layout. Short jumps sorts into latitude bands and reverses runs to shorten long hops. It is a heuristic and can reject some layouts that might admit a different route.

The export includes each mount axis, entry and exit in millimeters by point ID, and the per-connection straight span and slack in wiring order. Slack is 90 mm minus exit-to-entry distance. Show slack renders a length-matched illustrative curve for each lead. The simulation does not test cable collisions, bend radii, shell thickness, retention, assembly access, temperature, current or voltage drop. Verify the actual reel dimensions and a small printed sample before committing to an enclosure. The shell is a visual model without manufacturing cutouts.

The checked-in engine requires no compiler for normal use. To regenerate it and sync the catalog, install Zig 0.14.1 and run `python3 firmware/build.py` with Python 3.9+ and Zig on PATH (or set ZIG to the executable). Then run `npm test` and `npm run build`.

See the [WLED JSON API](https://kno.wled.ge/interfaces/json-api/) and [preset documentation](https://kno.wled.ge/features/presets/).

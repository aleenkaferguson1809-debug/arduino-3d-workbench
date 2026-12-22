# Arduino 3D workbench

Interactive 3D models of the **ELEGOO UNO R3** and the **830-point breadboard** from the Elegoo Most Complete Starter Kit, at true scale in millimetres. Everything sits in one folder, with no subfolders, so it uploads to GitHub in one go.

| Page | What it does |
|---|---|
| `index.html` | **Breadboard workbench.** Drag jumper wires between the UNO's header sockets and the breadboard holes. It checks what is connected and powered, shows rail voltages, and warns about short circuits. Includes X-ray, views, dimensions and an STL download. |
| `uno.html` | **UNO R3 on its own.** Top, bottom, side and end views, pin labels, dimensions, tap any part to identify it, and an STL download. |

Model files of both boards: **STL** (mm, Z up, for Tinkercad or Fusion), **GLB** (3D viewers) and **USDZ** (AR on iPhone).

## Live site (GitHub Pages)
- Workbench: `https://YOUR-USERNAME.github.io/REPO-NAME/`
- UNO viewer: `https://YOUR-USERNAME.github.io/REPO-NAME/uno.html`

## Run it on your computer
The pages use JavaScript modules, so double-clicking the HTML file won't work. Serve the folder instead:

```
python3 -m http.server
```

Then open http://localhost:8000. You need an internet connection, because the 3D engine ([three.js](https://threejs.org) r170) loads from cdn.jsdelivr.net.

## Code
| File | Purpose |
|---|---|
| `app.js` | Workbench scene, camera views, wire dragging, project checklist and panel |
| `uno-app.js` | Stand-alone UNO viewer |
| `uno-model.js` | UNO R3 geometry, pin positions and LEDs (used by both pages) |
| `breadboard-model.js` | Breadboard geometry, hole grid and how the holes are connected |
| `jumper.js` | Male-to-male jumper wire model |
| `circuit.js` | Works out which holes and pins are connected, and their voltages |

## Accuracy
- **UNO R3:** the outline, holes, headers and connectors follow the open UNO R3 reference layout. Small parts were placed from photos of the kit board.
- **Breadboard:** the hole grid follows the standard 830-point layout. Edge margins, rail spacing and the printed legend were measured from photos of the kit board, to within about 0.5 mm.

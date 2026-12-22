# Arduino 3D workbench

A 3D simulator of the **Elegoo Most Complete Starter Kit**: the **ELEGOO UNO R3**, the **830-point breadboard** and the kit's parts, at true scale in millimetres. Build a circuit, write an Arduino sketch, upload it and watch it run. Everything sits in one folder, with no subfolders, so it uploads to GitHub in one go.

| Page | What it does |
|---|---|
| `index.html` | **Starter kit simulator.** Drag LEDs, an RGB LED, resistors, push buttons and jumper wires from the parts tray onto the breadboard and the UNO's header sockets. Write a sketch in the code editor (or open a ready-made example), upload it and watch the LEDs respond. Includes a Serial Monitor, live voltages and currents, warnings for common mistakes, X-ray of the metal clips, views, dimensions and an STL download. |
| `uno.html` | **UNO R3 on its own.** Top, bottom, side and end views, pin labels, dimensions, tap any part to identify it, and an STL download. |

Model files of both boards: **STL** (mm, Z up, for Tinkercad or Fusion), **GLB** (3D viewers) and **USDZ** (AR on iPhone).

## Example projects
Each one can build its own circuit on the bench and upload its sketch:
Blink (built-in LED) · Light an LED (no code) · Blink an LED · Traffic lights · Button lights an LED · Button switches the LED on/off · Fade an LED (PWM) · RGB LED colours · Power the breadboard

## Live site (GitHub Pages)
- Simulator: `https://YOUR-USERNAME.github.io/REPO-NAME/`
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
| `app.js` | Simulator page: 3D scene, camera views, dragging wires and parts, panel, saving |
| `cinterp.js` | Runs Arduino sketches: a small C/C++ interpreter with the everyday Arduino functions, `Serial` and `String` |
| `sim.js` | Runs the uploaded sketch in simulated time against the circuit |
| `circuit.js` | Works out what is connected, then the voltages and currents (resistors, LEDs, pins, 5V and 3.3V) |
| `parts.js` | 3D models of the kit's LEDs, RGB LED, resistors (with real colour bands) and push buttons |
| `examples.js` | The example projects: circuits and sketches |
| `editor.js` | Code editor with Arduino syntax colouring |
| `uno-app.js` | Stand-alone UNO viewer |
| `uno-model.js` | UNO R3 geometry, pin positions and LEDs (used by both pages) |
| `breadboard-model.js` | Breadboard geometry, hole grid and how the holes are connected |
| `jumper.js` | Male-to-male jumper wire model |

## What the simulation covers
- **Code:** `pinMode`, `digitalWrite`/`digitalRead`, `analogWrite` (PWM pins 3, 5, 6, 9, 10, 11), `analogRead`, `delay`, `millis`, `micros`, `random`, `map`, `constrain`, `Serial` (print, println, read, available), `String`, `if`/`for`/`while`/`switch`, functions, arrays and `#define`. Numbers behave like the UNO's (`int` is 16-bit). Libraries such as Servo and LiquidCrystal aren't in it yet.
- **Circuit:** wires, resistors, LEDs (each colour with its own forward voltage), push buttons, the UNO's pins (including `INPUT_PULLUP`) and its 5V and 3.3V supplies.
- **Checks:** short circuits, LEDs without a resistor, LEDs in backwards, overloaded pins, parts with both legs in the same strip, and inputs left floating.

## Accuracy
- **UNO R3:** the outline, holes, headers and connectors follow the open UNO R3 reference layout. Small parts were placed from photos of the kit board.
- **Breadboard:** the hole grid follows the standard 830-point layout. Edge margins, rail spacing and the printed legend were measured from photos of the kit board, to within about 0.5 mm.
- **Parts:** 5 mm LEDs, a 5 mm common-cathode RGB LED, 1% metal-film resistors and 6 × 6 mm push buttons, modelled from their standard sizes.

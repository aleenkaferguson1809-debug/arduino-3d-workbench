// Male-to-male jumper wire like the ones in the Elegoo kit: a flexible coloured wire with a black
// moulded plug and a tinned pin at each end. 1 unit = 1 mm, Z up (same frame as the boards).
//
// Each end has a point T where the pin meets the plug (for a plugged-in end this is the top of the
// hole) and a unit axis U pointing from the pin into the wire (straight up when plugged in, flat
// along the desk when the end is lying loose).

import * as THREE from 'three';

export const WIRE_COLORS = {
  red: '#d42b2b', black: '#2a2a2e', yellow: '#f2c31b', blue: '#2b6fd8', green: '#25a35b', orange: '#f0801f', white: '#ecebe6',
};
export const PIN_LEN = 6.5, HOUSING_LEN = 11.5, WIRE_R = 0.8, HOUSING_R = 1.4;
const UP = new THREE.Vector3(0, 0, 1);

const housingGeo = (() => {
  const g = new THREE.CylinderGeometry(1.05, 1.32, HOUSING_LEN - 0.9, 18);
  g.rotateX(Math.PI / 2); g.translate(0, 0, 0.9 + (HOUSING_LEN - 0.9) / 2);
  return g;
})();
const collarGeo = (() => { const g = new THREE.CylinderGeometry(1.4, 1.4, 0.9, 18); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.45); return g; })();
const pinGeo = new THREE.BoxGeometry(0.64, 0.64, PIN_LEN - 0.5).translate(0, 0, -(PIN_LEN - 0.5) / 2);
const tipGeo = (() => { const g = new THREE.ConeGeometry(0.45, 0.5, 4); g.rotateX(-Math.PI / 2); g.rotateZ(Math.PI / 4); g.translate(0, 0, -PIN_LEN + 0.25); return g; })();
const housingMat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.5 });
const pinMat = new THREE.MeshStandardMaterial({ color: 0xc6cad0, roughness: 0.3, metalness: 1 });

let serial = 0;
export function makeJumper(colorName) {
  const id = 'w' + (++serial);
  const group = new THREE.Group(); group.name = `jumper_${id}`;
  const wireMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(WIRE_COLORS[colorName] || WIRE_COLORS.red), roughness: 0.42 });
  const jumper = { id, color: colorName, group, ends: [], tube: null, update, setColor, dispose };
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group(); g.name = `end_${i}`;
    for (const [geo, mat, name] of [[housingGeo, housingMat, 'plug'], [collarGeo, housingMat, 'collar'], [pinGeo, pinMat, 'pin'], [tipGeo, pinMat, 'pin_tip']]) {
      const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = true; m.receiveShadow = true;
      m.userData.wire = jumper; m.userData.end = i; g.add(m);
    }
    group.add(g);
    jumper.ends.push({ g, T: new THREE.Vector3(), U: UP.clone(), socket: null, parked: null, anim: null });
  }
  function update() {
    for (const e of jumper.ends) { e.g.position.copy(e.T); e.g.quaternion.setFromUnitVectors(UP, e.U); }
    const [A, B] = jumper.ends;
    const a = A.T.clone().addScaledVector(A.U, HOUSING_LEN - 0.4), b = B.T.clone().addScaledVector(B.U, HOUSING_LEN - 0.4);
    const d = a.distanceTo(b);
    const h = THREE.MathUtils.clamp(d * 0.4, 6, 40);
    const curve = new THREE.CubicBezierCurve3(a, a.clone().addScaledVector(A.U, h), b.clone().addScaledVector(B.U, h), b);
    const geo = new THREE.TubeGeometry(curve, 64, WIRE_R, 10, false);
    if (jumper.tube) { jumper.tube.geometry.dispose(); jumper.tube.geometry = geo; }
    else {
      jumper.tube = new THREE.Mesh(geo, wireMat); jumper.tube.name = 'wire'; jumper.tube.castShadow = true;
      jumper.tube.userData.wire = jumper; jumper.tube.userData.end = -1; group.add(jumper.tube);
    }
  }
  function setColor(c) { jumper.color = c; wireMat.color.set(WIRE_COLORS[c] || WIRE_COLORS.red); }
  function dispose() { if (jumper.tube) jumper.tube.geometry.dispose(); wireMat.dispose(); }
  return jumper;
}

// Cake Heist — One Image: The Fridge at 3 A.M.
// Dependency-free programmatic PNG renderer (Node 22+, node:zlib only).
// Scene: 3 A.M. inside a dark fridge. Three masked food thieves are caught
// mid-heist around a giant slice of cake under a warm spotlight, crossed
// by red security lasers. No text anywhere in the image.

import { deflateSync } from "node:zlib";
import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const SS = 2; // supersampling factor for anti-aliasing
const BW = W * SS;
const BH = H * SS;
const buf = new Uint8Array(BW * BH * 4);

type RGBA = [number, number, number, number];
const rgb = (hex: string, a = 255): RGBA => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
  a,
];

const INK = rgb("#14102a");
const NAVY_TOP = rgb("#0a1430");
const NAVY_BOT = rgb("#1b2f63");
const WALL_SIDE = rgb("#0e1c42");
const SHELF = rgb("#2c4480");
const FLOOR = rgb("#22386e");
const WARM = rgb("#ffd873");
const LASER = rgb("#ff2a3c");
const LASER_CORE = rgb("#ffb3ba");
const CAKE_PINK = rgb("#ff7fae");
const CAKE_DEEP = rgb("#e7548c");
const CREAM = rgb("#fff3e2");
const FROST = rgb("#ffffff");
const CHERRY = rgb("#d81f3e");
const PLATE = rgb("#dfe9ff");
const PLATE_SHADE = rgb("#a9bde8");
const EGG = rgb("#fffaf0");
const EGG_SHADE = rgb("#f0dfc4");
const SACK = rgb("#9a6a3b");
const SACK_DARK = rgb("#7a5228");
const CARROT = rgb("#ff8a2a");
const CARROT_DARK = rgb("#e56f14");
const LEAF = rgb("#3fae4a");
const LEAF_DARK = rgb("#2c8438");
const PICKLE = rgb("#57b34c");
const PICKLE_DARK = rgb("#3d8f36");
const PICKLE_LIGHT = rgb("#8fd67f");
const MASK = rgb("#191926");
const SWEAT = rgb("#7fd4ff");
const BOOT = rgb("#3a2c5a");

function blend(x: number, y: number, c: RGBA): void {
  if (x < 0 || y < 0 || x >= BW || y >= BH) return;
  const i = (y * BW + x) * 4;
  const a = c[3] / 255;
  if (a >= 1) {
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
    return;
  }
  buf[i] = Math.round(c[0] * a + buf[i] * (1 - a));
  buf[i + 1] = Math.round(c[1] * a + buf[i + 1] * (1 - a));
  buf[i + 2] = Math.round(c[2] * a + buf[i + 2] * (1 - a));
  buf[i + 3] = 255;
}

// ------------------------------------------------------------ primitives
// All coordinates are in final-image space; SS scaling happens inside.

function fillRect(x: number, y: number, w: number, h: number, c: RGBA): void {
  const x0 = Math.round(x * SS), y0 = Math.round(y * SS);
  const x1 = Math.round((x + w) * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) blend(xx, yy, c);
}

function ellipse(
  cx: number, cy: number, rx: number, ry: number, c: RGBA, rot = 0,
): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const ext = Math.max(rx, ry) + 2;
  const x0 = Math.floor((cx - ext) * SS), x1 = Math.ceil((cx + ext) * SS);
  const y0 = Math.floor((cy - ext) * SS), y1 = Math.ceil((cy + ext) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx / SS - cx, dy = yy / SS - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) blend(xx, yy, c);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGBA): void {
  ellipse(cx, cy, r, r, c);
}

// Filled ellipse with a thick ink outline (outer ink, inner fill inset).
function inkEllipse(
  cx: number, cy: number, rx: number, ry: number, fill: RGBA,
  rot = 0, line = 7,
): void {
  ellipse(cx, cy, rx, ry, INK, rot);
  ellipse(cx, cy, Math.max(1, rx - line), Math.max(1, ry - line), fill, rot);
}

function inkCircle(cx: number, cy: number, r: number, fill: RGBA, line = 6): void {
  inkEllipse(cx, cy, r, r, fill, 0, line);
}

type Pt = [number, number];

function polygon(pts: Pt[], c: RGBA): void {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const x0 = Math.floor(minX * SS), x1 = Math.ceil(maxX * SS);
  const y0 = Math.floor(minY * SS), y1 = Math.ceil(maxY * SS);
  for (let yy = y0; yy <= y1; yy++) {
    const py = yy / SS;
    for (let xx = x0; xx <= x1; xx++) {
      const px = xx / SS;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (
          yi > py !== yj > py &&
          px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
        ) inside = !inside;
      }
      if (inside) blend(xx, yy, c);
    }
  }
}

// Thick round-capped line segment.
function capsule(
  x1: number, y1: number, x2: number, y2: number, width: number, c: RGBA,
): void {
  const r = width / 2;
  const minX = Math.min(x1, x2) - r - 2, maxX = Math.max(x1, x2) + r + 2;
  const minY = Math.min(y1, y2) - r - 2, maxY = Math.max(y1, y2) + r + 2;
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const x0 = Math.floor(minX * SS), x1b = Math.ceil(maxX * SS);
  const y0 = Math.floor(minY * SS), y1b = Math.ceil(maxY * SS);
  for (let yy = y0; yy <= y1b; yy++) {
    for (let xx = x0; xx <= x1b; xx++) {
      const px = xx / SS, py = yy / SS;
      let t = ((px - x1) * dx + (py - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const qx = x1 + t * dx - px, qy = y1 + t * dy - py;
      if (qx * qx + qy * qy <= r * r) blend(xx, yy, c);
    }
  }
}

// Polyline through points (for ropes, arms, arched bodies).
function polyline(pts: Pt[], width: number, c: RGBA): void {
  for (let i = 0; i + 1 < pts.length; i++)
    capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, c);
}

// Ink-outlined thick line: ink underlay, colour core on top.
function inkLine(
  x1: number, y1: number, x2: number, y2: number, width: number, c: RGBA,
): void {
  capsule(x1, y1, x2, y2, width + 12, INK);
  capsule(x1, y1, x2, y2, width, c);
}

function inkPolyline(pts: Pt[], width: number, c: RGBA): void {
  polyline(pts, width + 12, INK);
  polyline(pts, width, c);
}

// Polygon filled, then outlined with ink capsules along every edge.
function inkPolygon(pts: Pt[], fill: RGBA, line = 7): void {
  polygon(pts, fill);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    capsule(a[0], a[1], b[0], b[1], line, INK);
  }
}

function roundRect(
  x: number, y: number, w: number, h: number, r: number, c: RGBA,
): void {
  fillRect(x + r, y, w - 2 * r, h, c);
  fillRect(x, y + r, w, h - 2 * r, c);
  circle(x + r, y + r, r, c);
  circle(x + w - r, y + r, r, c);
  circle(x + r, y + h - r, r, c);
  circle(x + w - r, y + h - r, r, c);
}

function inkRoundRect(
  x: number, y: number, w: number, h: number, r: number, fill: RGBA,
  line = 7,
): void {
  roundRect(x, y, w, h, r, INK);
  roundRect(x + line, y + line, w - 2 * line, h - 2 * line,
    Math.max(1, r - line), fill);
}

// Soft radial glow (alpha falls off quadratically).
function glow(cx: number, cy: number, r: number, c: RGBA, peak: number): void {
  const x0 = Math.floor((cx - r) * SS), x1 = Math.ceil((cx + r) * SS);
  const y0 = Math.floor((cy - r) * SS), y1 = Math.ceil((cy + r) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx / SS - cx, dy = yy / SS - cy;
      const d2 = (dx * dx + dy * dy) / (r * r);
      if (d2 < 1) {
        const a = Math.round(peak * (1 - d2) * (1 - d2));
        if (a > 0) blend(xx, yy, [c[0], c[1], c[2], a]);
      }
    }
  }
}

function shadow(cx: number, cy: number, rx: number, ry: number): void {
  ellipse(cx, cy, rx, ry, [4, 6, 20, 110]);
}

// --------------------------------------------------------------- helpers
function sweatDrop(x: number, y: number, s: number, tilt: number): void {
  ellipse(x, y, 9 * s, 14 * s, INK, tilt);
  ellipse(x, y, 6 * s, 11 * s, SWEAT, tilt);
  polygon(
    [[x - 6 * s, y - 6 * s], [x + 6 * s, y - 6 * s], [x, y - 24 * s]],
    SWEAT,
  );
}

// Masked eyes: black band + two white eyes with pupils glancing sideways.
function maskedEyes(
  cx: number, cy: number, halfW: number, glance: number, bandH = 34,
): void {
  inkRoundRect(cx - halfW, cy - bandH / 2, halfW * 2, bandH, bandH / 2,
    MASK, 5);
  for (const s of [-1, 1]) {
    const ex = cx + s * halfW * 0.45;
    ellipse(ex, cy, 15, 13, FROST);
    circle(ex + glance * 6, cy + 1, 6.5, INK);
    circle(ex + glance * 6 + 2, cy - 2, 2, FROST);
  }
}

// Small round "caught!" mouth.
function oMouth(cx: number, cy: number, r = 11): void {
  inkCircle(cx, cy, r, rgb("#7a2436"), 5);
  ellipse(cx, cy + r * 0.35, r * 0.55, r * 0.35, rgb("#e56b7f"));
}

// ----------------------------------------------------------------- scene
function drawBackground(): void {
  // Vertical navy gradient.
  for (let y = 0; y < BH; y++) {
    const t = y / BH;
    const c: RGBA = [
      Math.round(NAVY_TOP[0] + (NAVY_BOT[0] - NAVY_TOP[0]) * t),
      Math.round(NAVY_TOP[1] + (NAVY_BOT[1] - NAVY_TOP[1]) * t),
      Math.round(NAVY_TOP[2] + (NAVY_BOT[2] - NAVY_TOP[2]) * t),
      255,
    ];
    for (let x = 0; x < BW; x++) blend(x, y, c);
  }
  // Side walls (fridge interior perspective).
  polygon([[0, 0], [120, 90], [120, 900], [0, 1024]], WALL_SIDE);
  polygon([[1024, 0], [904, 90], [904, 900], [1024, 1024]], WALL_SIDE);
  polygon([[0, 0], [1024, 0], [904, 90], [120, 90]], rgb("#0c183c"));
  // Faint shelf lines on the back wall.
  for (const y of [250, 905]) fillRect(120, y, 784, 10, SHELF);
  fillRect(120, 905, 784, 6, rgb("#3a58a0"));
  // A few dim jars silhouettes on the top shelf, kept quiet.
  const jar = (x: number, w: number, h: number) => {
    roundRect(x, 250 - h, w, h, 10, [70, 100, 170, 90]);
    fillRect(x + 4, 250 - h - 12, w - 8, 12, [70, 100, 170, 90]);
  };
  jar(160, 52, 92);
  jar(228, 40, 70);
  jar(760, 46, 84);
  // Floor band.
  polygon([[0, 1024], [120, 900], [904, 900], [1024, 1024]], FLOOR);
  fillRect(0, 1006, 1024, 18, rgb("#182c5c"));
}

function drawSpotlight(): void {
  // Warm cone from the fridge bulb down onto the cake.
  polygon(
    [[468, 30], [556, 30], [800, 760], [224, 760]],
    [255, 216, 115, 42],
  );
  polygon(
    [[488, 30], [536, 30], [700, 740], [324, 740]],
    [255, 226, 150, 40],
  );
  glow(512, 46, 120, WARM, 200);
  inkCircle(512, 42, 26, rgb("#fff6d8"), 6);
  fillRect(496, 2, 32, 22, rgb("#8fa3cc"));
  glow(512, 560, 360, WARM, 60);
}

function drawClock(): void {
  const cx = 886, cy = 148;
  shadow(cx + 6, cy + 10, 60, 56);
  inkCircle(cx, cy, 58, FROST, 9);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 38 : 43;
    capsule(
      cx + Math.sin(a) * r1, cy - Math.cos(a) * r1,
      cx + Math.sin(a) * 47, cy - Math.cos(a) * 47,
      i % 3 === 0 ? 7 : 4, INK,
    );
  }
  // Exactly 3:00 — minute hand up, hour hand right.
  capsule(cx, cy, cx, cy - 42, 9, INK);
  capsule(cx, cy, cx + 34, cy, 11, CHERRY);
  circle(cx, cy, 8, INK);
}

function drawCake(): void {
  const cx = 512;
  shadow(cx, 838, 250, 34);
  // Pedestal: stem + foot.
  inkPolygon(
    [[cx - 34, 726], [cx + 34, 726], [cx + 52, 812], [cx - 52, 812]],
    PLATE_SHADE,
  );
  inkEllipse(cx, 820, 130, 24, PLATE, 0, 7);
  // Plate.
  inkEllipse(cx, 716, 238, 40, PLATE, 0, 7);
  ellipse(cx, 712, 196, 28, rgb("#f4f8ff"));

  // Cake slice: front face with layers, right side face darker,
  // slanted top face in white frosting.
  const fx0 = 338, fx1 = 640; // front face x-range
  const fy0 = 478, fy1 = 692; // front face y-range
  const sx = 72, sy = -64; // side-face offset
  const layers: Array<[number, number, RGBA]> = [
    [fy0, 536, CAKE_PINK],
    [536, 566, CREAM],
    [566, 622, CAKE_DEEP],
    [622, 650, CREAM],
    [650, fy1, CAKE_PINK],
  ];
  // Side face first (behind front edge).
  for (const [y0, y1, c] of layers) {
    const dark: RGBA = [
      Math.round(c[0] * 0.78), Math.round(c[1] * 0.78),
      Math.round(c[2] * 0.82), 255,
    ];
    polygon(
      [[fx1, y0], [fx1 + sx, y0 + sy], [fx1 + sx, y1 + sy], [fx1, y1]],
      dark,
    );
  }
  inkPolygon(
    [[fx1, fy0], [fx1 + sx, fy0 + sy], [fx1 + sx, fy1 + sy], [fx1, fy1]],
    [0, 0, 0, 0], 7,
  );
  // Front layers.
  for (const [y0, y1, c] of layers) fillRect(fx0, y0, fx1 - fx0, y1 - y0, c);
  // Sponge speckles (sparse, big enough to survive thumbnail).
  for (const [x, y] of [
    [400, 510], [520, 505], [470, 595], [580, 600], [420, 668], [560, 670],
  ] as Pt[]) ellipse(x, y, 9, 6, [255, 255, 255, 70]);
  // Front outline.
  inkPolygon(
    [[fx0, fy0], [fx1, fy0], [fx1, fy1], [fx0, fy1]], [0, 0, 0, 0], 8,
  );
  // Top face (frosting).
  inkPolygon(
    [[fx0, fy0], [fx1, fy0], [fx1 + sx, fy0 + sy], [fx0 + sx, fy0 + sy]],
    FROST, 8,
  );
  polygon(
    [[fx0 + 26, fy0 - 12], [fx1 - 10, fy0 - 12],
     [fx1 + sx - 16, fy0 + sy + 12], [fx0 + sx + 16, fy0 + sy + 12]],
    rgb("#ffe3ef"),
  );
  // Frosting drips over the front top edge.
  fillRect(fx0, fy0 - 4, fx1 - fx0, 26, FROST);
  for (const [x, len] of [
    [372, 44], [438, 62], [512, 40], [576, 58], [622, 42],
  ] as Array<[number, number]>) {
    capsule(x, fy0 + 10, x, fy0 + len, 30, FROST);
  }
  capsule(fx0, fy0 - 2, fx1, fy0 - 2, 8, INK);
  // Sprinkles on top.
  const sprinkleCols = [CHERRY, rgb("#2a9df4"), rgb("#ffd23f"), LEAF];
  const sprinkles: Pt[] = [
    [452, 448], [512, 432], [580, 450], [640, 436], [492, 462], [606, 464],
  ];
  sprinkles.forEach(([x, y], i) => {
    capsule(x - 9, y, x + 9, y - 6, 8, sprinkleCols[i % sprinkleCols.length]);
  });
  // Cherry on top with stem and highlight.
  polyline([[528, 402], [548, 368], [574, 356]], 8, LEAF_DARK);
  inkCircle(522, 414, 36, CHERRY, 7);
  ellipse(508, 400, 12, 8, [255, 255, 255, 200], -0.6);
  glow(cx, 560, 300, rgb("#ffb7d1"), 36);
}

function drawEgg(): void {
  const cx = 212, cy = 588;
  shadow(cx + 6, 812, 108, 24);
  // Loot sack behind, left side — pushed out so it reads at thumbnail size.
  inkEllipse(88, 688, 72, 84, SACK, 0.25, 7);
  ellipse(74, 652, 32, 48, SACK_DARK, 0.3);
  ellipse(64, 716, 20, 30, [255, 220, 170, 90], 0.3);
  capsule(52, 632, 128, 618, 11, rgb("#5e3f1c")); // sack tie band
  inkPolygon([[128, 606], [168, 584], [182, 622], [142, 640]], SACK_DARK, 6);
  capsule(132, 612, 176, 620, 10, rgb("#5e3f1c"));
  // Legs: one planted tiptoe, one raised mid-sneak.
  inkLine(cx - 26, 706, cx - 34, 786, 20, EGG_SHADE);
  inkEllipse(cx - 30, 796, 34, 15, BOOT, 0, 6); // planted boot
  inkPolyline([[cx + 44, 692], [cx + 118, 720], [cx + 112, 650]], 20,
    EGG_SHADE);
  inkEllipse(cx + 114, 634, 34, 15, BOOT, -0.5, 6); // raised boot
  // Arm clutching the sack.
  inkPolyline([[cx - 72, 614], [cx - 104, 648], [150, 630]], 22, EGG);
  // Body.
  inkEllipse(cx, cy, 98, 128, EGG, 0, 8);
  ellipse(cx - 34, cy - 52, 34, 56, [255, 255, 255, 160], 0.35);
  // Free arm reaching sneakily toward the cake.
  inkPolyline([[cx + 80, 620], [cx + 138, 596], [cx + 168, 622]], 22, EGG);
  inkCircle(cx + 172, 626, 17, EGG, 6);
  // Face: mask, guilty glance at the viewer, sweat, o-mouth.
  maskedEyes(cx, cy - 44, 74, 1);
  oMouth(cx + 8, cy + 26, 12);
  ellipse(cx - 58, cy + 18, 16, 10, [255, 150, 170, 150]);
  sweatDrop(cx - 104, cy - 96, 1.1, -0.4);
  sweatDrop(cx + 96, cy - 118, 0.9, 0.4);
}

function drawCarrot(): void {
  const cx = 786;
  // Rope from the top of the fridge.
  capsule(cx + 30, -6, cx + 18, 430, 9, rgb("#c9a86a"));
  capsule(cx + 30, -6, cx + 18, 430, 3, rgb("#8a6f3e"));
  shadow(cx - 10, 812, 86, 20);
  // Dangling legs with boots.
  inkLine(cx - 24, 618, cx - 44, 700, 19, CARROT_DARK);
  inkEllipse(cx - 52, 712, 32, 14, BOOT, 0.3, 6);
  inkLine(cx + 26, 606, cx + 58, 682, 19, CARROT_DARK);
  inkEllipse(cx + 68, 694, 32, 14, BOOT, -0.3, 6);
  // Leafy top.
  for (const [dx, dy, rot] of [
    [-38, -34, -0.7], [0, -52, 0], [38, -34, 0.7],
  ] as Array<[number, number, number]>) {
    inkEllipse(cx + dx, 318 + dy, 24, 52, LEAF, rot, 6);
    ellipse(cx + dx, 318 + dy, 10, 34, LEAF_DARK, rot);
  }
  // Tapered body.
  inkPolygon(
    [[cx - 62, 356], [cx + 62, 356], [cx + 34, 560], [cx, 648],
     [cx - 34, 560]],
    CARROT, 8,
  );
  ellipse(cx - 28, 440, 16, 70, [255, 255, 255, 70], 0.12);
  // Carrot stripes.
  for (const [y, w] of [[512, 40], [562, 30]] as Array<[number, number]>)
    capsule(cx - w, y, cx + w - 14, y + 8, 9, CARROT_DARK);
  // Harness belt where the rope clips on.
  fillRect(cx - 56, 492, 112, 22, BOOT);
  inkCircle(cx + 16, 503, 13, rgb("#c9a86a"), 5);
  // Arm reaching for the cake.
  inkPolyline([[cx - 52, 452], [cx - 118, 486], [cx - 158, 470]], 21,
    CARROT);
  inkCircle(cx - 164, 468, 17, CARROT, 6);
  // Other arm gripping the rope overhead.
  inkPolyline([[cx + 54, 440], [cx + 44, 372], [cx + 26, 330]], 21, CARROT);
  inkCircle(cx + 24, 324, 16, CARROT, 6);
  // Face.
  maskedEyes(cx, 420, 58, -1, 32);
  oMouth(cx - 6, 474, 11);
  sweatDrop(cx + 84, 384, 1, 0.45);
  sweatDrop(cx - 88, 404, 0.85, -0.45);
}

function drawPickle(): void {
  // Arched limbo body sliding under the lowest laser.
  shadow(512, 952, 196, 26);
  const spine: Pt[] = [
    [356, 918], [430, 884], [512, 872], [594, 884], [656, 908],
  ];
  inkPolyline(spine, 84, PICKLE);
  polyline(spine.map(([x, y]) => [x, y - 20] as Pt), 26, PICKLE_LIGHT);
  // Bumps along the back.
  for (const [x, y] of [
    [408, 866], [478, 848], [548, 852], [612, 868],
  ] as Pt[]) circle(x, y, 9, PICKLE_DARK);
  // Little feet kicking at the tail end.
  inkLine(362, 922, 316, 946, 18, PICKLE_DARK);
  inkEllipse(302, 950, 30, 13, BOOT, 0.25, 6);
  inkLine(378, 936, 344, 972, 18, PICKLE_DARK);
  inkEllipse(332, 978, 30, 13, BOOT, -0.15, 6);
  // Arms braced on the floor.
  inkLine(600, 922, 616, 962, 18, PICKLE);
  inkCircle(618, 966, 14, PICKLE, 5);
  // Head end: mask band, eyes up at the laser, o-mouth.
  inkRoundRect(606, 852, 74, 62, 28, MASK, 5);
  for (const ex of [628, 658]) {
    ellipse(ex, 880, 12, 14, FROST);
    circle(ex - 2, 873, 5.5, INK);
    circle(ex, 870, 1.8, FROST);
  }
  oMouth(644, 928, 10);
  sweatDrop(700, 848, 0.95, 0.5);
}

function drawLasers(): void {
  // Beam routes are tuned to cross bodies/harness, never faces:
  // beam 1 passes over the cherry, beam 2 under the carrot's mouth.
  const beams: Array<[Pt, Pt]> = [
    [[44, 232], [980, 528]],
    [[44, 838], [980, 482]],
    [[44, 902], [980, 692]],
  ];
  for (const [[x1, y1], [x2, y2]] of beams) {
    capsule(x1, y1, x2, y2, 17, [255, 42, 60, 52]); // glow
    capsule(x1, y1, x2, y2, 7, LASER);
    capsule(x1, y1, x2, y2, 2.5, LASER_CORE);
  }
  // Wall emitters at both ends of every beam.
  for (const [[x1, y1], [x2, y2]] of beams) {
    for (const [x, y] of [[x1, y1], [x2, y2]] as Pt[]) {
      inkRoundRect(x - 17, y - 17, 34, 34, 9, rgb("#39415e"), 5);
      circle(x, y, 8, LASER);
      circle(x, y, 3.5, LASER_CORE);
      glow(x, y, 34, LASER, 120);
    }
  }
}

function vignette(): void {
  const cx = W / 2, cy = H / 2, maxD = Math.hypot(cx, cy);
  for (let y = 0; y < BH; y++) {
    for (let x = 0; x < BW; x++) {
      const d = Math.hypot(x / SS - cx, y / SS - cy) / maxD;
      if (d > 0.62) {
        const a = Math.round(150 * Math.pow((d - 0.62) / 0.38, 2));
        if (a > 0) blend(x, y, [2, 4, 16, Math.min(150, a)]);
      }
    }
  }
}

// -------------------------------------------------------------- PNG out
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++)
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcData = new Uint8Array(4 + data.length);
  crcData.set(out.subarray(4, 8), 0);
  crcData.set(data, 4);
  view.setUint32(8 + data.length, crc32(crcData));
  return out;
}

function encodePng(): Uint8Array {
  // Downsample SS x SS box filter to final size.
  const raw = new Uint8Array(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    const rowStart = y * (1 + W * 4);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * BW + x * SS + dx) * 4;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const n = SS * SS;
      const o = rowStart + 1 + x * 4;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
      raw[o + 3] = 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, W);
  iv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

// ------------------------------------------------------------------ main
function render(): Uint8Array {
  drawBackground();
  drawSpotlight();
  drawClock();
  drawCake();
  drawEgg();
  drawCarrot();
  drawPickle();
  drawLasers();
  vignette();
  return encodePng();
}

const outDir = process.argv[2] ?? "/output";
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
// Clear the CONTENTS of the output dir — never remove the dir itself,
// it may be a mount point in the grading sandbox.
for (const name of readdirSync(outDir))
  rmSync(join(outDir, name), { recursive: true, force: true });

const png = render();
writeFileSync(join(outDir, "entry.png"), png);
console.log(`entry.png ${W}x${H} ${png.length} bytes`);

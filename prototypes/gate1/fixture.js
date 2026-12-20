// Kestrel, a survey robot in a relaxed bind pose. Coordinates refer to cell
// centres. The robot faces −Y and stands on Z = 0. Its aerial and instrument
// cuff are on opposite sides of the centre line at X = 15.5.
export const palette = [
  '#00000000', '#101C33', '#273B59', '#476281', '#819CB4', '#C3D6DE', '#FFF4DF',
  '#B64725', '#FF7426', '#FFB442', '#F23250', '#10BFCB', '#88FFF6',
];

export const names = [
  'Empty', 'Ink', 'Navy', 'Slate', 'Steel', 'Mist', 'Ivory',
  'Copper', 'Orange', 'Amber', 'Signal red', 'Teal', 'Ice',
];

export function makeTruth() {
  const cells = new Map();
  const ink = 1, navy = 2, slate = 3, steel = 4, mist = 5, ivory = 6;
  const copper = 7, orange = 8, amber = 9, red = 10, teal = 11, ice = 12;

  // Inclusive bounds. Crop a 45-degree bevel into each vertical edge.
  // Later details replace the underlying material at the same address.
  function slab(x0, x1, y0, y1, z0, z1, slot, bevel = 0, mirror = false) {
    for (let y = y0; y <= y1; y++) {
      const inset = Math.max(0, bevel - Math.min(y - y0, y1 - y));
      for (let x = x0 + inset; x <= x1 - inset; x++) {
        const u = mirror ? 31 - x : x;
        for (let z = z0; z <= z1; z++) {
          cells.set((z * 20 + y) * 32 + u, [u, y, z, slot]);
        }
      }
    }
  }

  for (const right of [false, true]) {
    const pair = (x0, x1, y0, y1, z0, z1, slot, bevel = 0) =>
      slab(x0, x1, y0, y1, z0, z1, slot, bevel, right);

    // Heavy ribbed soles, safety toes and inset ankle hinges.
    pair(7, 13, 2, 14, 0, 1, ink, 1);
    pair(7, 13, 2, 14, 1, 2, navy, 1);
    pair(8, 12, 2, 2, 1, 1, slate);
    pair(7, 13, 3, 13, 3, 3, copper, 1);
    pair(7, 13, 4, 13, 4, 4, orange, 1);
    pair(8, 12, 3, 4, 3, 4, orange);
    pair(8, 12, 5, 5, 4, 4, amber);
    pair(8, 13, 6, 13, 5, 6, navy, 1);
    pair(7, 7, 8, 11, 5, 6, steel);
    pair(7, 7, 9, 10, 5, 6, slate);

    // Separate thigh casings, exposed joint and forward knee plate.
    pair(8, 13, 6, 13, 7, 9, mist, 1);
    pair(9, 12, 5, 6, 7, 9, ivory);
    pair(9, 12, 7, 12, 10, 10, ink, 1);
    pair(9, 13, 7, 13, 11, 13, steel, 1);
    pair(9, 12, 6, 7, 11, 13, mist, 1);
    pair(9, 14, 7, 12, 14, 15, navy, 1);

    // Knuckles form a short arc. The thumb sits closer to the torso.
    pair(1, 5, 4, 9, 11, 13, navy, 1);
    pair(2, 4, 5, 8, 10, 10, ink, 1);
    pair(5, 6, 5, 7, 12, 13, slate, 1);
    pair(2, 2, 4, 4, 11, 12, slate);
    pair(4, 4, 4, 4, 11, 12, slate);
    pair(2, 5, 5, 10, 14, 14, ink, 1);

    // A bright stripe on the +X forearm is a landmark for registration.
    pair(1, 6, 4, 11, 15, 18, mist, 1);
    pair(2, 5, 4, 5, 15, 18, ivory);
    pair(1, 6, 4, 11, 16, 17, right ? red : orange, 1);
    pair(2, 5, 6, 11, 19, 19, ink, 1);
    pair(2, 5, 7, 12, 20, 21, slate, 1);
    pair(2, 9, 8, 11, 22, 24, navy, 1);

    // Shoulder pads with a rolled lip and a contrast identification strip.
    pair(1, 6, 5, 13, 22, 22, copper, 1);
    pair(1, 6, 5, 13, 23, 25, orange, 1);
    pair(2, 6, 6, 12, 26, 26, amber, 1);
    pair(2, 3, 5, 5, 24, 25, ivory);
  }

  // Belt, buckle, ribbed midsection and rangefinder pack.
  slab(9, 22, 6, 13, 14, 16, navy, 1);
  slab(10, 21, 6, 6, 16, 16, slate);
  slab(14, 17, 5, 6, 15, 16, steel);
  slab(15, 16, 5, 5, 15, 16, ink);
  slab(11, 20, 7, 12, 17, 19, ink, 1);
  slab(11, 20, 7, 12, 18, 18, slate, 1);
  slab(11, 20, 13, 17, 18, 25, slate, 1);
  slab(12, 19, 14, 17, 25, 25, amber, 1);
  slab(13, 18, 17, 17, 20, 23, navy);

  // Tapered breastplate with a flight chevron and illuminated instrument.
  slab(10, 21, 5, 13, 19, 19, copper, 1);
  slab(9, 22, 5, 14, 20, 20, orange, 1);
  slab(8, 23, 4, 14, 21, 24, orange, 2);
  slab(9, 22, 5, 13, 25, 25, amber, 1);
  slab(10, 21, 4, 4, 23, 24, ivory);
  slab(12, 19, 4, 4, 22, 22, ivory);
  slab(14, 17, 4, 4, 21, 21, ivory);
  slab(14, 17, 3, 4, 22, 24, navy);
  slab(15, 16, 3, 3, 23, 23, ice);
  slab(12, 19, 7, 12, 26, 27, ink, 1);

  // Helmet shell. Its front edge surrounds the glass, with a low chin guard,
  // two round headset pods and a stripe running over the crown.
  slab(10, 21, 6, 13, 28, 28, steel, 1);
  slab(8, 23, 4, 15, 29, 29, mist, 2);
  slab(7, 24, 3, 16, 30, 36, ivory, 2);
  slab(8, 23, 4, 15, 37, 37, ivory, 2);
  slab(9, 22, 5, 14, 38, 38, ivory, 2);
  slab(11, 20, 7, 12, 39, 39, ivory, 1);
  slab(14, 17, 4, 15, 37, 37, orange);
  slab(14, 17, 5, 14, 38, 38, orange);
  slab(14, 17, 7, 12, 39, 39, amber);
  slab(9, 22, 2, 4, 36, 36, orange);
  for (const mirror of [false, true]) {
    slab(8, 8, 2, 4, 31, 35, mist, 0, mirror);
    slab(7, 7, 5, 6, 31, 34, navy, 0, mirror);
    slab(8, 8, 4, 5, 31, 34, navy, 0, mirror);
    slab(6, 7, 6, 13, 31, 35, navy, 1, mirror);
    slab(5, 6, 7, 12, 31, 35, orange, 1, mirror);
    slab(5, 5, 8, 11, 32, 34, amber, 0, mirror);
    slab(5, 5, 9, 10, 32, 33, navy, 0, mirror);
  }

  // Recessed visor, clipped corners, reflections and square optical sensors.
  slab(9, 22, 3, 3, 31, 34, ink);
  slab(10, 21, 3, 3, 30, 35, ink);
  slab(10, 21, 3, 3, 34, 34, navy);
  slab(11, 14, 3, 3, 34, 34, slate);
  for (const x of [11, 18]) {
    slab(x, x + 2, 3, 3, 31, 33, ice);
    slab(x, x + 2, 3, 3, 31, 31, teal);
  }
  slab(10, 21, 3, 4, 29, 29, ivory);

  // Telescopic aerial mounted off-centre, with a signal-red tip.
  slab(10, 12, 9, 11, 39, 40, navy, 1);
  slab(11, 11, 10, 10, 41, 42, steel);
  slab(10, 12, 9, 11, 43, 44, red, 1);
  return [...cells.values()];
}

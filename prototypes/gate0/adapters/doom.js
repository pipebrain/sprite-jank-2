import { buildPwad, DoomPlaypal, encodeDoomPatch, inspectWad } from '../../../web/src/engine/browser-wad.js';
import { digest, validateWalkManifest } from '../core/manifest.js';

// Angle 1 faces the viewer. Each subsequent rotation turns the actor 45° toward screen left.
const angles = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
// Stock SKEL has six different walk pictures. Sample the nearest available eighth of the loop.
const walk = { A: 0, B: 1, C: 3, D: 4, E: 5, F: 7 };
const inherited = ['melee G–I', 'missile J–K', 'pain L', 'death L–Q', 'raise Q–L'];

export async function packDoom(manifest, read, options = {}) {
  if (options.strict) throw new Error('Strict Doom export requires authored attack, pain, death and raise frames');
  validateWalkManifest(manifest);
  if (!(options.palette instanceof Uint8Array) || options.palette.length !== 768) {
    throw new Error('Supply the 768 bytes of PLAYPAL palette 0');
  }
  const palette = new DoomPlaypal(options.palette);
  const frames = new Map();
  const ids = new Set();
  for (const frame of manifest.frames) {
    if (frame.projection !== 'level') continue;
    const key = [frame.direction, frame.sample].join('/');
    if (!frame.id || frames.has(key) || ids.has(frame.id)) throw new Error('Duplicate or invalid frame ' + key);
    if (!angles.includes(frame.direction)) throw new Error('Invalid direction ' + key);
    if (frame.source !== 'authored') throw new Error('Placeholder walk ' + key);
    if (frame.yawDeg !== angles.indexOf(frame.direction) * 45) throw new Error('Incorrect Doom yaw ' + key);
    if (frame.pitchDeg !== 0 || frame.width !== 80 || frame.height !== 80 ||
        JSON.stringify(frame.pivot) !== '[40,70]' || JSON.stringify(frame.crop) !== '[0,0,80,80]') {
      throw new Error('Invalid level dimensions or pivot ' + key);
    }
    const rgba = read(frame.id, 'flat');
    if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== 80 * 80 * 4 ||
        await digest(rgba) !== frame.passes?.flat?.sha256) {
      throw new Error('Missing or corrupt flat pass ' + key);
    }
    frames.set(key, { frame, rgba });
    ids.add(frame.id);
  }
  if (frames.size !== 64) throw new Error('Missing level frames. Expected eight directions × eight samples.');

  const lumps = [];
  const sprites = [];
  const preview = new Map();
  for (const [letter, sample] of Object.entries(walk)) {
    for (const [i, direction] of angles.entries()) {
      const { frame, rgba } = frames.get([direction, sample].join('/'));
      const name = 'SKEL' + letter + (i + 1);
      const { width, height, pivot } = frame;
      const { indices, opaqueMask } = palette.quantizeRgba(rgba, width, height, { alphaCutoff: 128, dither: false });
      if (!opaqueMask.includes(1)) throw new Error('No opaque pixels in ' + name);
      const patch = encodeDoomPatch(indices, opaqueMask, width, height, ...pivot);
      // Preview exactly the palette indices fed to the encoder, before in-game lighting.
      const pixels = new Uint8ClampedArray(rgba.length);
      for (let i=0; i<indices.length; i++) {
        if (!opaqueMask[i]) continue;
        const slot = indices[i] * 3;
        pixels.set(palette.rgb.subarray(slot, slot+3),i*4);
        pixels[i*4+3]=255;
      }
      preview.set(frame.id, pixels);
      lumps.push([name, patch]);
      sprites.push({
        name, sourceId: frame.id, sample, direction,
        indicesSha256: await digest(indices), maskSha256: await digest(opaqueMask),
      });
    }
  }
  const wad = buildPwad(lumps, { engineTarget: 'vanilla', includeTestMap: true, monsterDoomednum: 66 });
  // Bring the first actor closer to the player for the 320-pixel inspection run.
  const things = inspectWad(wad).find(entry => entry.name === 'THINGS');
  const placements = new DataView(wad.buffer, things.filepos, things.size);
  if (placements.getInt16(16, true) !== 66) throw new Error('Unexpected v1 arena spawn');
  placements.setInt16(10, -80, true);
  return {
    preview,
    files: { 'probe.wad': wad },
    report: {
      assetId: manifest.assetId, revision: manifest.revision, target: 'Freedoom Phase 2',
      clipRevision: manifest.clip.revision, profileRevision: manifest.profileRevision,
      slot: 'SKEL', thing: 66, map: 'MAP01', merge: true, dehacked: false, strict: false,
      paletteSha256: await digest(palette.rgb), alphaCutoff: 128, dither: false, mirrored: 0,
      authored: sprites.length, fallback: 0, inherited: [...inherited], inheritedViews: 53,
      reused: ['standing uses walk A/B'], walkSamples: { ...walk }, unusedSamples: [2, 6],
      ticsPerLetter: 4, ticsPerSecond: 35, sprites,
      warning: 'Stock G–Q artwork appears during other states. The engine retimes the walk to 24 tics.',
    },
  };
}

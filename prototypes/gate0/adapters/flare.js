import { checkOrder } from '../core/render.js';
import { digest, validateWalkManifest } from '../core/manifest.js';

// FLARE 1.15 names rows in map space. On Empyrean's isometric map,
// Left, Up, Right and Down select rows 0, 2, 4 and 6 (Avatar.cpp).
const worldRows = ['SW', 'W', 'NW', 'N', 'NE', 'E', 'SE', 'S'];
const directions = ['W', 'NW', 'N', 'NE', 'E', 'SE', 'S', 'SW'];
const states = [
  ['stance', 4, 800, 'back_forth'], ['run', 8, 533, 'looped'],
  ['swing', 4, 400], ['block', 2, 66], ['hit', 2, 133],
  ['die', 6, 800], ['cast', 4, 400], ['shoot', 4, 400],
];
const graphics = {
  cloth_shirt: 'body', dagger: 'gear', head_short: 'empty', buckler: 'empty',
  cloth_gloves: 'empty', cloth_pants: 'empty', cloth_sandals: 'empty',
};
const tile = 128, width = tile * 12, height = tile * 8;
const folder = 'mods/spritejank_smoke/';
const text = new TextEncoder();

function descriptor(layer) {
  const lines = [`image=images/spritejank/${layer}.png`, 'render_size=128,128', 'render_offset=64,96'];
  for (const [state, count, ms, type = 'play_once'] of states) {
    lines.push('', `[${state}]`);
    if (state !== 'die') lines.push('position=' + (state === 'run' ? 4 : 0));
    lines.push(`frames=${count}`, `duration=${ms}ms`, `type=${type}`);
    // The six-frame death would spill from the four held columns into the walk.
    // Explicitly reuse column 0 in each direction for all six frames.
    if (state === 'die') {
      for (let i = 0; i < count; ++i) {
        worldRows.forEach((dir, row) => lines.push(`frame=${i},${dir},0,${row * tile},128,128,64,96`));
      }
    }
  }
  return text.encode(lines.join('\n') + '\n');
}

function put(sheet, rgba, column, row) {
  for (let y = 0; y < tile; ++y) {
    const i = y * tile * 4;
    sheet.set(rgba.subarray(i, i + tile * 4), ((row * tile + y) * width + column * tile) * 4);
  }
}

export async function packFlare(manifest, read, options = {}) {
  if (options.strict) throw Error('Strict FLARE export requires authored stance, swing, block, hit, die, cast and shoot');
  validateWalkManifest(manifest);
  if (typeof options.png !== 'function') throw Error('FLARE requires a PNG encoder');
  const frames = new Map(), ids = new Set();
  for (const frame of manifest.frames) {
    if (frame.projection !== 'raised') continue;
    const {id, direction, sample, order, pivot} = frame;
    const key = direction + '/' + sample;
    if (!id || ids.has(id) || frames.has(key)) throw Error('Duplicate or invalid raised frame ' + key);
    const row = directions.indexOf(direction);
    if (row < 0) throw Error('Invalid FLARE direction ' + key);
    if (frame.yawDeg !== ((row + 2) * 45) % 360) {
      throw Error('Incorrect FLARE yaw ' + key);
    }
    if (frame.source !== 'authored') throw Error('Placeholder walk ' + key);
    if (frame.width !== tile || frame.height !== tile || frame.pitchDeg !== 35 ||
        JSON.stringify(frame.crop) !== '[0,0,128,128]' ||
        pivot?.length !== 2 || pivot[0] !== 64 || pivot[1] !== 96) {
      throw Error('Invalid raised dimensions or pivot ' + key);
    }
    const mainLast = ['N', 'NE', 'E'].includes(worldRows[row]);
    if (!Array.isArray(order) || order.length !== 2 || order[0] !== (mainLast ? 'body' : 'gear') ||
        order[1] !== (mainLast ? 'gear' : 'body')) throw Error('Wrong FLARE layer order ' + key);
    ids.add(id);
    frames.set(key, frame);
  }
  if (frames.size !== 64) throw Error('Missing raised frames. Expected eight directions × eight samples.');

  const sheets = {body: new Uint8ClampedArray(width * height * 4), gear: new Uint8ClampedArray(width * height * 4)};
  let overlapPixels = 0;
  for (const [key, frame] of frames) {
    const pixels = {};
    for (const pass of ['body', 'gear', 'flat']) {
      const rgba = read(frame.id, pass);
      if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== tile * tile * 4 ||
          await digest(rgba) !== frame.passes?.[pass]?.sha256) throw Error('Corrupt ' + pass + ' pass ' + key);
      pixels[pass] = rgba;
    }
    overlapPixels += checkOrder(pixels, frame.order);
    const row = directions.indexOf(frame.direction);
    for (const [layer, sheet] of Object.entries(sheets)) {
      put(sheet, pixels[layer], frame.sample + 4, row);
      if (frame.sample === 0) {
        for (let column = 0; column < 4; ++column) put(sheet, pixels[layer], column, row);
      }
    }
  }
  const files = {};
  files[folder + 'settings.txt'] = text.encode([
    'description=SpriteJank walking test for Brute (male, short hair)',
    'game=flare-game', 'version=1.0', 'requires=empyrean_campaign:1.15', 'engine_version_min=1.15', '',
  ].join('\n'));
  for (const [gfx, layer] of Object.entries(graphics)) {
    files[folder + 'animations/avatar/male/' + gfx + '.txt'] = descriptor(layer);
  }
  sheets.empty = new Uint8ClampedArray(width * height * 4);
  for (const [layer, sheet] of Object.entries(sheets)) {
    files[folder + 'images/spritejank/' + layer + '.png'] = await options.png(width, height, sheet);
  }
  return {
    files,
    report: {
      assetId: manifest.assetId, revision: manifest.revision, target: 'FLARE Empyrean 1.15',
      clipRevision: manifest.clip.revision, profileRevision: manifest.profileRevision,
      mod: 'spritejank_smoke', hero: 'Brute', appearance: 0, equipment: [4, 5, 6, 7, 8, 11],
      graphics: { ...graphics }, rows: [...directions], worldRows: [...worldRows],
      runColumns: [4, 11], pivot: [64, 96],
      durationMs: 533, overlapPixels, strict: false, authored: 64, fallback: 208,
      reused: states.filter(([name]) => name !== 'run').map(([name, count]) =>
        ({state: name, count: count * directions.length, source: 'walk sample 0 in the same direction'})),
      warning: 'Movement only. Other states hold the first pose. Use a disposable profile with the specified starting loadout.',
    },
  };
}

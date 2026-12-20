import { render, checkOrder } from './render.js';

export async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, v => v.toString(16).padStart(2, '0')).join('');
}

function canonical(data) {
  if (Array.isArray(data)) return '[' + data.map(canonical).join(',') + ']';
  if (data && typeof data === 'object') {
    return '{' + Object.keys(data).sort().map(k => JSON.stringify(k) + ':' + canonical(data[k])).join(',') + '}';
  }
  if (typeof data === 'number' && !Number.isFinite(data)) throw Error('Non-finite data');
  return JSON.stringify(data);
}

export const hashObject = value => digest(new TextEncoder().encode(canonical(value)));

function freeze(value) {
  for (const item of Object.values(value)) if (item && typeof item === 'object') freeze(item);
  return Object.freeze(value);
}

function expect(condition, message) {
  if (!condition) throw Error(message);
}

function shape(obj, fields) {
  const required = fields.split(' ');
  expect(obj && Object.keys(obj).length === required.length &&
    required.every(k => Object.hasOwn(obj,k)), 'Expected exactly ' + fields);
}

const id = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(x);
const bounded = (x,a,b) => Number.isInteger(x) && x >= a && x <= b;
const unique = list => new Set(list).size === list.length;

// The two Gate 0 adapters share this exact input format and sample clock.
export function validateWalkManifest(m) {
  const sha = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
  expect(m?.version === 1 && id(m.assetId) && id(m.profileId) && sha(m.revision) &&
    sha(m.profileRevision) && sha(m.clip?.revision) && m.clip?.id === 'walk' &&
    m.clip.durationMs === 533 && m.clip.samples === 8 && m.clip.loop === true &&
    m.format === 'rgba8-srgb-straight' && m.origin === 'top-left' && m.anchor === 'ground' &&
    m.pixelAspect === 1 && Array.isArray(m.frames), 'Expected a version 1 walk manifest at 533 ms');
  expect(unique(m.frames.map(f=>f.id)), 'Duplicate frame ID');
  for (const frame of m.frames) {
    expect(bounded(frame.sample,0,7) && frame.timeMs === frame.sample*533/8, 'Invalid walk sample time');
  }
}

export function validateProfile(p) {
  shape(p,'version id assetClass directions cameras gearInFront targets');
  expect(p.version === 1 && id(p.id) && p.assetClass === 'character', 'Unsupported profile');
  expect(Array.isArray(p.directions) && bounded(p.directions.length,1,32), 'Invalid view count');
  for (const pair of p.directions) {
    expect(Array.isArray(pair) && pair.length === 2 && typeof pair[0]==='string' &&
      /^[A-Z][A-Z0-9]{0,7}$/.test(pair[0]) && Number.isFinite(pair[1]) &&
      pair[1] >= 0 && pair[1] < 360, 'Invalid direction');
  }
  const names = p.directions.map(d => d[0]);
  expect(unique(names) && unique(p.directions.map(d=>d[1])), 'Duplicate direction');
  expect(Array.isArray(p.gearInFront) && unique(p.gearInFront) &&
    p.gearInFront.every(n => names.includes(n)), 'Invalid layer directions');
  expect(Array.isArray(p.cameras) && bounded(p.cameras.length,1,4), 'Invalid cameras');
  let pixels = 0;
  for (const c of p.cameras) {
    shape(c,'id type pitchDeg width height pivot scale');
    expect(id(c.id) && c.type === 'orthographic' && Number.isFinite(c.pitchDeg) &&
      c.pitchDeg >= 0 && c.pitchDeg < 90 && Number.isFinite(c.scale) && c.scale > 0 && c.scale <= 8 &&
      bounded(c.width,1,512) && bounded(c.height,1,512) && Array.isArray(c.pivot) &&
      c.pivot.length === 2 && bounded(c.pivot[0],0,c.width) && bounded(c.pivot[1],0,c.height), 'Invalid camera');
    pixels += c.width*c.height;
  }
  expect(pixels * p.directions.length * 8 <= 4_194_304, 'Render budget exceeded');
  const cameras = p.cameras.map(c=>c.id);
  expect(unique(cameras), 'Duplicate camera');
  expect(Array.isArray(p.targets) && bounded(p.targets.length,1,4), 'Invalid targets');
  for (const t of p.targets) {
    shape(t,'id version adapter projection pass');
    expect(t.version === 1 && id(t.id) && id(t.adapter) && cameras.includes(t.projection) &&
      ['flat','layers'].includes(t.pass), 'Invalid target');
  }
  expect(unique(p.targets.map(t=>t.id)), 'Duplicate target');
}

// Only this trusted, bundled fixture format is supported at Gate 0. No user file loader.
export async function makeBundle(source, recipe) {
  const asset = structuredClone(source), profile = structuredClone(recipe);
  validateProfile(profile);
  expect(asset.version === 1 && id(asset.id) && asset.clip.keys.length === 8 &&
    asset.clip.keys.every(k => k.length===3 && k.every(Number.isFinite)) &&
    bounded(asset.clip.durationMs,1,60_000), 'Invalid clip');
  const revision = await hashObject(asset), profileRevision = await hashObject(profile);
  const clip = { id:asset.clip.id, durationMs:asset.clip.durationMs, loop:asset.clip.loop,
    revision:await hashObject(asset.clip), samples:asset.clip.keys.length };
  const frames = [], storage = new Map();
  for (const camera of profile.cameras) {
    const {id:projection, pitchDeg, width, height, pivot, scale} = camera;
    for (const [direction,yawDeg] of profile.directions) {
      const order = profile.gearInFront.includes(direction) ? ['body','gear'] : ['gear','body'];
      for (let sample=0; sample<clip.samples; sample++) {
        const id = [projection,direction,sample].join('-');
        const images = render(asset,camera,yawDeg,sample);
        const overlapPixels = checkOrder(images,order);
        const passes = {};
        for (const [name,image] of Object.entries(images)) {
          passes[name] = {ref:id + '/' + name, sha256:await digest(image)};
          storage.set(passes[name].ref, image);
        }
        frames.push({ id, projection, pitchDeg, yawDeg, direction, scale,
          sample, timeMs:sample*clip.durationMs/clip.samples, width, height, pivot,
          crop:[0,0,width,height], order, overlapPixels, passes, source:'authored' });
      }
    }
  }
  const manifest = freeze({version:1, assetId:asset.id, revision, clip, profileId:profile.id,
    profileRevision, format:'rgba8-srgb-straight', origin:'top-left', anchor:'ground',
    pixelAspect:1, palette:asset.palette, warnings:[], frames});
  const read = (frame,pass) => {
    const bytes = storage.get(frame + '/' + pass);
    if (!bytes) throw Error('Unknown pass ' + frame + '/' + pass);
    return bytes.slice();
  };
  return Object.freeze({manifest, read});
}

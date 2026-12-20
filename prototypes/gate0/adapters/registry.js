import {packDoom} from './doom.js';
import {packFlare} from './flare.js';
import {png} from './png.js';
import {hashObject, validateProfile} from '../core/manifest.js';
import {createZipBytes} from '../../../web/src/engine/browser-wad.js';

const registry = new Map([
  ['doom',{pack:packDoom,projection:'level',pass:'flat'}],
  ['flare',{pack:packFlare,projection:'raised',pass:'layers'}],
]);

export function validatePath(path) {
  if (typeof path !== 'string' || path.length > 240 ||
      path.split('/').some(p => !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(p) || p.endsWith('.'))) {
    throw Error('Unsafe output path');
  }
}

function checkRevision(report, manifest) {
  if (!report || report.assetId !== manifest.assetId || report.revision !== manifest.revision ||
      report.clipRevision !== manifest.clip.revision || report.profileRevision !== manifest.profileRevision) {
    throw Error('Package revision differs from the frame manifest');
  }
}

export async function prepare(bundle,profile,palette,{strict=false}={}) {
  validateProfile(profile);
  const {manifest,read} = bundle;
  if (manifest.profileRevision !== await hashObject(profile)) throw Error('Profile revision mismatch');
  const result = new Map();
  for (const t of profile.targets) {
    const adapter = registry.get(t.adapter);
    if (!adapter || t.version !== 1 || t.projection !== adapter.projection || t.pass !== adapter.pass) {
      throw Error('Unsupported adapter or projection ' + t.id);
    }
    const {files,report,preview} = await adapter.pack(manifest,read,{palette, png, strict});
    checkRevision(report,manifest);
    result.set(t.id,{files,report,preview});
  }
  return result;
}

const json = data => JSON.stringify(data,null,2)+'\n';
export async function archive({manifest},source,profile,packages,notices) {
  if (await hashObject(source) !== manifest.revision || await hashObject(profile) !== manifest.profileRevision) {
    throw Error('Source or profile changed after rendering');
  }
  const entries = [], paths = new Set();
  let size = 0;
  function add(name,data) {
    validatePath(name);
    const key = name.toLowerCase();
    if (paths.has(key)) throw Error('Duplicate output ' + name);
    paths.add(key);
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    if (!(bytes instanceof Uint8Array) || (size += bytes.length) > 32*1024*1024) throw Error('Invalid or oversized output');
    entries.push({name,data:bytes});
  }
  add('manifest.json',json(manifest));
  add('source.json',json(source));
  add('profiles.json',json(profile));
  add('NOTICES.txt',notices);
  for (const {id} of profile.targets) {
    if (!packages.has(id)) throw Error('Missing target ' + id);
    const {files,report} = packages.get(id);
    checkRevision(report,manifest);
    add(id+'/report.json',json(report));
    for (const [name,data] of Object.entries(files)) add(id+'/'+name,data);
  }
  return createZipBytes(entries);
}

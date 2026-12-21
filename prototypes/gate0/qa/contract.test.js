import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { inspectWad, readZipEntries } from '../../../web/src/engine/browser-wad.js';
import asset from '../core/beacon.json' with { type: 'json' };
import profile from '../profiles.json' with { type: 'json' };

// Observe actual module resolution before any adapter can populate the module cache.
const core = new URL('../core/', import.meta.url).href;
const edges = [];
const hooks = registerHooks({
  resolve(name, context, next) {
    const result = next(name, context);
    if (context.parentURL?.startsWith(core)) edges.push(result.url);
    return result;
  },
});
const { digest, hashObject, makeBundle, renderFrame, validateProfile } = await import('../core/manifest.js');
const { packDoom } = await import('../adapters/doom.js');
const { packFlare } = await import('../adapters/flare.js');
const { png } = await import('../adapters/png.js');
const { archive, prepare, validatePath } = await import('../adapters/registry.js');
const palette = new Uint8Array(await readFile(new URL('../../../web/public/playpal.lmp', import.meta.url)));
const bundle = await makeBundle(asset, profile);
const { manifest, read } = bundle;
const original = structuredClone(manifest);
const packages = await prepare(bundle, profile, palette);
hooks.deregister();
const doom = packages.get('doom'), flare = packages.get('flare');
const images = 'mods/spritejank_smoke/images/spritejank/';
const directions = 'S SW W NW N NE E SE'.split(' ');
const decode = bytes => new TextDecoder().decode(bytes);
const edit = (data, change) => {
  const copy = structuredClone(data);
  change(copy);
  return copy;
};

test('the core imports only core modules', () => {
  assert.ok(edges.includes(core + 'render.js'));
  for (const url of edges) assert.ok(url.startsWith(core), url);
});

test('both exports preserve the frozen manifest and independent RGBA pass buffers', async () => {
  assert.deepEqual(manifest, original);
  assert.equal(manifest.revision, await hashObject(asset));
  assert.equal(manifest.profileRevision, await hashObject(profile));
  assert.equal(manifest.clip.revision, await hashObject(asset.clip));
  assert.throws(() => { manifest.frames[0].pivot[0]++; }, TypeError);
  assert.throws(() => { manifest.frames[0].passes.body.sha256 = ''; }, TypeError);
  assert.throws(() => read('missing', 'flat'), /Unknown pass/);
  for (const { report } of packages.values()) {
    assert.equal(report.assetId, manifest.assetId);
    assert.equal(report.revision, manifest.revision);
    assert.equal(report.clipRevision, manifest.clip.revision);
    assert.equal(report.profileRevision, manifest.profileRevision);
  }
  for (const frame of manifest.frames) {
    for (const pass of ['flat', 'body', 'gear']) {
      const bytes = read(frame.id, pass);
      assert.equal(bytes.length, frame.width * frame.height * 4);
      assert.equal(frame.passes[pass].ref, frame.id + '/' + pass);
      assert.equal(await digest(bytes), frame.passes[pass].sha256);
      bytes[0] ^= 255;
      assert.notEqual(read(frame.id, pass)[0], bytes[0]);
    }
  }
});

test('eight true directions, eight sample times and two projections produce 128 distinct views', () => {
  assert.equal(manifest.frames.length, 128);
  assert.equal(new Set(manifest.frames.map(f => f.passes.flat.sha256)).size, 128);
  for (const camera of profile.cameras) {
    for (const [index, direction] of directions.entries()) {
      const frames = manifest.frames.filter(f => f.projection === camera.id && f.direction === direction);
      assert.equal(frames.length, 8);
      for (const [i, f] of frames.entries()) {
        assert.equal(f.yawDeg, index * 45);
        assert.equal(f.sample, i);
        assert.equal(f.timeMs, i * 533 / 8);
        assert.deepEqual(f.pivot, camera.pivot);
        assert.equal(f.source, 'authored');
      }
    }
  }
});

test('the profile rejects unknown fields, invalid directions, excessive dimensions and unsafe IDs', () => {
  for (const change of [
    p => p.version++, p => { p.extra = true; }, p => { p.id = '../x'; },
    p => { p.targets[0].id = p.targets[1].id; }, p => { p.targets[0].projection = 'unknown'; },
    p => { p.directions[1][1] = 0; }, p => { p.directions[0][1] = NaN; },
    p => { p.cameras[0].pivot[0] = -1; }, p => { p.cameras[0].pitchDeg = 90; },
    p => { p.cameras[0].width = 2049; }, p => Object.assign(p.cameras[0], { width: 512, height: 512 }),
  ]) assert.throws(() => validateProfile(edit(profile, change)), Error);
});

test('a single frame matches the walk and validates its camera, direction, sample and layer order', () => {
  const images = renderFrame(asset,profile,'raised','SE',3);
  for (const pass of ['body','gear','flat']) assert.deepEqual(images[pass],read('raised-SE-3',pass));
  for (const args of [['missing','S',0],['level','X',0],['level','S',8]]) {
    assert.throws(() => renderFrame(asset,profile,...args), /Invalid frame selection/);
  }
  for (const dims of [{width:2049},{height:2049},{height:0},{width:1024.5}]) {
    const bad = edit(profile,p => Object.assign(p.cameras[0],dims));
    assert.throws(() => renderFrame(asset,bad,'level','S',0), /Invalid camera/);
  }
  const wrongOrder = edit(profile,p => p.gearInFront.push('SW'));
  assert.throws(() => renderFrame(asset,wrongOrder,'level','SW',0), /order disagrees/);
});

test('one 2048-square still fits while a retained walk keeps its aggregate pixel budget', async () => {
  const large = edit(profile,p => {
    p.cameras.length = p.directions.length = p.targets.length = 1;
    p.gearInFront = [];
    Object.assign(p.cameras[0], {width:2048,height:2048,pivot:[1024,1058],scale:1});
  });
  await assert.rejects(makeBundle(asset,large), /Render budget/);
  validateProfile(edit(large,p => { p.cameras[0].height = 256; p.cameras[0].pivot[1] = 128; }));
  const {flat} = renderFrame(asset,large,'level','S',0);
  assert.equal(flat.length,2048*2048*4);
  assert.equal(flat[3],0);
  assert.equal(flat[(1024*2048+1024)*4+3],255);
  const file = Buffer.from(await png(2048,2048,flat));
  assert.equal(file.readUInt32BE(16),2048);
  assert.equal(file.readUInt32BE(20),2048);
});

test('invalid animation, clipping and incorrect depth composition are explicit failures', async () => {
  await assert.rejects(makeBundle(edit(asset, a => { a.clip.keys[0][2] = NaN; }), profile), /clip/i);
  await assert.rejects(makeBundle(asset, edit(profile, p => { p.cameras[0].pivot[1] = 0; })), /Clipped/);
  await assert.rejects(makeBundle(asset, edit(profile, p => p.gearInFront.push('SW'))), /order disagrees/);
});

test('registry rejects stale recipes and unimplemented adapter, projection or pass combinations', async () => {
  for (const value of [{ adapter: 'unknown' }, { projection: 'raised' }, { pass: 'layers' }]) {
    const recipe = edit(profile, p => Object.assign(p.targets[0], value));
    await assert.rejects(prepare(bundle, recipe, palette), /revision/i);
    const updated = { manifest: { ...manifest, profileRevision: await hashObject(recipe) }, read };
    await assert.rejects(prepare(updated, recipe, palette), /Unsupported adapter/);
  }
});

test('Doom has the pinned PLAYPAL, unmirrored SKEL walk and explicit inherited states', async () => {
  const wad = doom.files['probe.wad'], report = doom.report;
  assert.equal(report.paletteSha256, 'fd895921b5d0a394612bb29852ed003d44d69f76dec31c0dc6b5d5fc7d63f7bb');
  assert.equal(await digest(wad), 'bca49783f62f3d5081bfb82ffd5eea66aa98bac8dffe9e0af7db5e97d8bc0619');
  const sprites = inspectWad(wad).filter(entry => entry.name.startsWith('SKEL'));
  assert.equal(sprites.length, 48);
  assert.deepEqual([report.authored, report.fallback, report.mirrored, report.inheritedViews], [48, 0, 0, 53]);
  for (const [i, sprite] of sprites.entries()) {
    const letter = Math.floor(i / 8);
    assert.equal(sprite.name, 'SKEL' + 'ABCDEF'[letter] + (i % 8 + 1));
    assert.equal(report.sprites[i].sample, Math.round(letter * 8 / 6));
    assert.equal(report.sprites[i].direction, directions[i % 8]);
  }
  await assert.rejects(packDoom(manifest, read, { palette: palette.slice(1) }), /PLAYPAL/);
});

test('FLARE assigns each body and gear tile to the expected row and movement column', async () => {
  const { files, report } = flare;
  assert.deepEqual(report.worldRows, 'SW W NW N NE E SE S'.split(' '));
  assert.deepEqual(report.rows, 'W NW N NE E SE S SW'.split(' '));
  assert.deepEqual(report.runColumns, [4, 11]);
  assert.deepEqual(report.pivot, [64, 96]);
  assert.deepEqual([report.authored, report.fallback], [64, 208]);
  assert.equal(report.reused.reduce((n, r) => n + r.count, 0), report.fallback);
  assert.ok(report.overlapPixels > 0);
  const descriptor = decode(files['mods/spritejank_smoke/animations/avatar/male/dagger.txt']);
  // Down in Arrival uses world SE (row 6) for both packed death and unpacked walk.
  assert.equal(report.rows[report.worldRows.indexOf('SE')], 'S');
  assert.match(descriptor, /^frame=5,SE,0,768,128,128,64,96$/m);
  assert.match(descriptor, /\[run\]\nposition=4\nframes=8\nduration=533ms\ntype=looped/);
  // The Gate 0 writer has one IDAT and unfiltered RGBA rows. Read pixels independently.
  for (const pass of ['body', 'gear']) {
    const bytes = Buffer.from(files[images + pass + '.png']);
    assert.equal(bytes.readUInt32BE(16), 1536);
    assert.equal(bytes.readUInt32BE(20), 1024);
    assert.equal(bytes.toString('ascii', 37, 41), 'IDAT');
    const pixels = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)));
    for (const f of manifest.frames.filter(f => f.projection === 'raised')) {
      const row = report.rows.indexOf(f.direction), column = f.sample + 4;
      const tile = Buffer.alloc(128 * 128 * 4);
      for (let y = 0; y < 128; y++) {
        const offset = (128 * row + y) * (1536 * 4 + 1);
        assert.equal(pixels[offset], 0);
        const start = offset + 1 + column * 512;
        pixels.copy(tile, y * 512, start, start + 512);
      }
      assert.equal(await digest(tile), f.passes[pass].sha256, f.id + '/' + pass);
    }
  }
  await assert.rejects(packFlare(manifest, read), /PNG/);
  await assert.rejects(png(1, 1, new Uint8Array(3)), /buffer/);
  const bad = edit(manifest, m => m.frames.find(f => f.projection === 'raised').order.reverse());
  await assert.rejects(packFlare(bad, read, { png }), /layer order/);
});

for (const [projection, pack, options] of [['level', packDoom, { palette }], ['raised', packFlare, { png }]]) {
  test(projection + ' rejects incomplete strict export and malformed walk inputs', async () => {
    await assert.rejects(pack(manifest, read, { ...options, strict: true }), /Strict/);
    const first = manifest.frames.findIndex(f => f.projection === projection);
    for (const [change, reason] of [
      [m => { m.version++; }, /manifest/],
      [m => { m.format = 'rgb8'; }, /manifest/],
      [m => { m.clip.loop = false; }, /manifest/],
      [m => { m.frames[first].timeMs += 0.1; }, /time/],
      [m => m.frames.splice(first, 1), /Missing/],
      [m => m.frames.push(m.frames[first]), /Duplicate/],
      [m => m.frames[first].yawDeg++, /yaw/],
      [m => { m.frames[first].timeMs = NaN; }, /time/],
      [m => { m.frames[first].source = 'placeholder'; }, /Placeholder/],
      [m => m.frames[first].width++, /dimensions/],
      [m => m.frames[first].pivot[0]++, /pivot/],
      [m => m.frames[first].crop[0]++, /dimensions/],
      [m => { m.frames[first].passes.flat.sha256 = 'changed'; }, /corrupt/i],
    ]) await assert.rejects(pack(edit(manifest, change), read, options), reason);
    await assert.rejects(pack(manifest, () => new Uint8ClampedArray(4), options), /corrupt/i);
  });
}

test('archive rejects path traversal, collisions, missing packages and stale revisions', async () => {
  for (const path of ['../file', '/root', 'a//b', 'a/./b', 'a/b.', 'a\\b', 'https://example.org', 'x'.repeat(241)]) {
    assert.throws(() => validatePath(path), /Unsafe/);
  }
  const save = targets => archive(bundle, asset, profile, targets, 'test');
  await assert.rejects(save(new Map()), /Missing target/);
  await assert.rejects(save(edit(packages, p => { p.get('doom').files['Report.json'] = 'x'; })), /Duplicate/);
  await assert.rejects(save(edit(packages, p => { p.get('flare').report.clipRevision = 'old'; })), /revision/);
});

test('a portable round trip recreates the manifest and every uncompressed payload', async () => {
  const entries = await readZipEntries(await archive(bundle, asset, profile, packages, 'test'));
  const json = name => JSON.parse(decode(entries.get(name)));
  const source = json('source.json'), recipe = json('profiles.json');
  const again = await makeBundle(source, recipe);
  assert.deepEqual(again.manifest, json('manifest.json'));
  const results = await prepare(again, recipe, palette);
  for (const [id, { files, report }] of results) {
    assert.deepEqual(report, json(id + '/report.json'));
    for (const [path, bytes] of Object.entries(files)) assert.deepEqual(bytes, entries.get(id + '/' + path));
  }
  assert.equal(decode(entries.get('NOTICES.txt')), 'test');
});

test('recolouring the body changes both packages while preserving the clip and gear', async () => {
  const changed = edit(asset, a => { a.palette.surf = '#ff00ff'; });
  const updated = await makeBundle(changed, profile);
  assert.notEqual(updated.manifest.revision, manifest.revision);
  assert.deepEqual(updated.manifest.clip, manifest.clip);
  const next = await prepare(updated, profile, palette);
  assert.notEqual(await digest(next.get('doom').files['probe.wad']), await digest(doom.files['probe.wad']));
  const sheet = (pkg, pass) => digest(pkg.files[images + pass + '.png']);
  assert.notEqual(await sheet(next.get('flare'), 'body'), await sheet(flare, 'body'));
  assert.equal(await sheet(next.get('flare'), 'gear'), await sheet(flare, 'gear'));
  await assert.rejects(archive(bundle, changed, profile, packages, 'test'), /changed/);
  await assert.rejects(archive(updated, changed, profile, packages, 'test'), /revision/);
  assert.deepEqual(manifest, original);
});

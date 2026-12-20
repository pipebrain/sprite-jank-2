"""Isolate the Gate 0 build from v1's tracked output. No downloads or user projects."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MODULES = Path(os.environ.get('WEB_MODULES', ROOT/'web/node_modules')).resolve()
PINS = json.loads((ROOT/'docs/spritejank-2.0/planning/provenance.json').read_text())


def verified_palette():
    ref = PINS['phase2Palette']
    path = ROOT/ref['source']
    with path.open('rb') as wad:
        if sha256(wad.read()).hexdigest() != PINS['localQA'][ref['source']]:
            raise ValueError("Unexpected Freedoom Phase 2 IWAD")
        wad.seek(0)
        magic, count, directory = struct.unpack('<4sII',wad.read(12))
        i = ref['zeroBasedDirectoryIndex']
        if magic != b'IWAD' or i >= count:
            raise ValueError("Missing IWAD directory")
        wad.seek(directory + i*16)
        start,size,name = struct.unpack('<II8s',wad.read(16))
        if name.rstrip(b'\0') != b'PLAYPAL' or start != ref['offset'] or size < 768:
            raise ValueError("Unexpected PLAYPAL lump")
        wad.seek(start)
        palette = wad.read(768)
    if sha256(palette).hexdigest() != ref['sha256']:
        raise ValueError("Incorrect palette")
    return list(palette)


def notices():
    parts = ['SpriteJank • Beacon Courier, original procedural fixture and renderer',
             (ROOT/'LICENSE').read_text(),
             "Freedoom 0.13.0 Phase 2 • PLAYPAL palette 0 • binary lumps credited to Colin Phipps",
             "https://github.com/freedoom/freedoom/releases/tag/v0.13.0",
             (HERE/'notices/Freedoom.txt').read_text()]
    locked = json.loads((ROOT/'web/package-lock.json').read_text())['packages']
    for package in ('react','react-dom','scheduler','vite','typescript'):
        directory = MODULES/package
        version = json.loads((directory/'package.json').read_text())['version']
        if locked['node_modules/'+package]['version'] != version:
            raise ValueError('Version mismatch for ' + package)
        if package in ('react','react-dom','scheduler'):
            parts += [package+' '+version,(directory/'LICENSE').read_text()]
    return '\n\n'.join(parts)


def build(tmp):
    root = tmp/'prototypes/gate0'
    root.mkdir(parents=True)
    # Keep relative imports intact, using only the v1 codec.
    codec = Path('web/src/engine/browser-wad.js')
    (tmp/codec).parent.mkdir(parents=True)
    shutil.copyfile(ROOT/codec,tmp/codec)
    (tmp/'web/package.json').write_text('{"type":"module"}')
    for name in ('core','adapters'):
        shutil.copytree(HERE/name, root/name, ignore=shutil.ignore_patterns('._*'))
    for name in ('main.tsx','style.css','index.html','profiles.json','package.json','tsconfig.json'):
        shutil.copyfile(HERE/name,root/name)
    (root/'node_modules').symlink_to(MODULES, target_is_directory=True)
    (root/'generated.ts').write_text('export const palette = new Uint8Array(' +
        json.dumps(verified_palette()) + ');\nexport const notices = ' + json.dumps(notices())+';\n')
    subprocess.run([MODULES/'.bin/tsc','--noEmit'],cwd=root,check=True)
    subprocess.run([MODULES/'.bin/vite','build','--base','./'],cwd=root,check=True)
    output = root/'dist'
    html = (output/'index.html').read_text()
    for ext, tag, pattern in (
        ('css', 'style', r'<link [^>]*href="\./assets/[^"]+\.css"[^>]*>'),
        ('js', 'script type="module"', r'<script [^>]*src="\./assets/[^"]+\.js"[^>]*></script>'),
    ):
        asset, = (output/'assets').glob('*.'+ext)
        body = asset.read_text()
        closing = '</' + tag.split()[0] + '>'
        if closing in body.lower():
            raise ValueError('Cannot inline ' + asset.name)
        html, count = re.subn(pattern,lambda _:f'<{tag}>{body}{closing}',html)
        if count != 1:
            raise ValueError('Unexpected Vite output')
    (output/'Beacon-Courier.html').write_text(html)
    (output/'NOTICES.txt').write_text(notices())
    # Publish only after type checking, bundling and inline validation all succeed.
    shutil.copytree(output, HERE/'dist', dirs_exist_ok=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='spritejank-gate0-') as stage:
        build(Path(stage))

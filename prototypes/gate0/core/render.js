// Orthographic rays through pixel centres, world axes X right, Y back, Z up.
// Each box is [motion group, colour, centre XYZ, full extent XYZ].
function pose(asset, sample) {
  const [stride, lift, rise] = asset.clip.keys[sample];
  const boxes = [];
  for (const [group, key, cx, cy, cz, w, d, h] of asset.boxes) {
    const paired = ['leg', 'foot', 'arm', 'hand'].includes(group);
    for (const sign of paired ? [-1,1] : [1]) {
      const side = group === 'marker' ? -1 : sign;
      let y = cy, z = cz + rise;
      switch (group) {
        case 'foot': y += stride * side; z = cz + Math.max(0, lift * side); break;
        case 'leg': y += stride * side * 0.6; z = cz + Math.max(0, lift * side) / 2; break;
        case 'arm': y -= stride * side * 0.5; break;
        case 'hand':
        case 'marker': y -= stride * side; break;
        case 'gear': z = cz + lift / 2; break;
        case 'core': break;
        default: throw Error('Unknown motion group ' + group);
      }
      const center = [cx * sign, y, z], half = [w / 2, d / 2, h / 2];
      const rgb = asset.palette[key].slice(1).match(/../g).map(hex => parseInt(hex,16));
      boxes.push({ layer: group === 'gear' ? 'gear' : 'body', center, half, rgb });
    }
  }
  return boxes;
}

const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const span = (a,b) => Math.abs(a[0]*b[0]) + Math.abs(a[1]*b[1]) + Math.abs(a[2]*b[2]);
const rad = deg => deg * Math.PI / 180;

export const validFrameSize = (width,height) =>
  [width,height].every(n => Number.isInteger(n) && n >= 1 && n <= 2048);

export function render(asset, camera, yaw, sample) {
  const {width, height, pitchDeg, scale, pivot:[px,py]} = camera;
  if (!validFrameSize(width,height)) throw Error('Use 1 to 2048 pixels per frame side.');
  const s = Math.sin(rad(yaw)), c = Math.cos(rad(yaw));
  const t = Math.sin(rad(pitchDeg)), f = Math.cos(rad(pitchDeg));
  const right = [c,s,0], up = [-s*t,c*t,f], toward = [s*f,-c*f,t];
  const make = () => ({
    pixels: new Uint8ClampedArray(width * height * 4),
    depth: new Float64Array(width * height).fill(-Infinity)
  });
  const body = make(), gear = make(), flat = make();
  for (const {layer,center,half,rgb} of pose(asset, sample)) {
    const target = layer === 'gear' ? gear : body;
    const l = px + dot(right,center) * scale, r = span(right,half) * scale;
    const h = py - dot(up,center) * scale, v = span(up,half) * scale;
    if (l-r < -1e-6 || l+r > width+1e-6 || h-v < -1e-6 || h+v > height+1e-6) {
      throw Error('Clipped box in ' + camera.id + ' at ' + yaw);
    }
    for (let y=Math.max(0,Math.floor(h-v)); y<Math.min(height,Math.ceil(h+v)); ++y) {
      pixels: for (let x=Math.max(0,Math.floor(l-r)); x<Math.min(width,Math.ceil(l+r)); ++x) {
        const u = (x+0.5-px)/scale, w = (py-y-0.5)/scale;
        let near = Infinity, far = -Infinity, face = 0;
        for (let a=0; a<3; ++a) {
          const delta = center[a] - right[a]*u - up[a]*w;
          if (Math.abs(toward[a]) < 1e-9) {
            if (Math.abs(delta) > half[a]) continue pixels;
            continue;
          }
          const d = delta / toward[a], b = Math.abs(half[a] / toward[a]);
          if (d+b < near) { near = d+b; face = a; }
          far = Math.max(far,d-b);
          if (far > near) continue pixels;
        }
        const i = y*width+x;
        const shade = face === 2 ? 1.15 : face === 1 ? 1 : 0.78;
        // The flat pass resolves all surfaces together, independently of layer order.
        for (const out of [target,flat]) {
          if (near < out.depth[i]) continue;
          out.depth[i] = near;
          out.pixels[i*4] = rgb[0]*shade;
          out.pixels[i*4+1] = rgb[1]*shade;
          out.pixels[i*4+2] = rgb[2]*shade;
          out.pixels[i*4+3] = 255;
        }
      }
    }
  }
  return {body:body.pixels, gear:gear.pixels, flat:flat.pixels};
}

export function checkOrder({body, gear, flat}, order) {
  const [base,over] = order[0] === 'body' ? [body,gear] : [gear,body];
  if (order.length !== 2 || order[0] === order[1] || !order.includes('body') || !order.includes('gear')) {
    throw Error('Invalid layer order');
  }
  let overlaps = 0;
  for (let i=0; i<flat.length; i+=4) {
    if (base[i+3] && over[i+3]) ++overlaps;
    const expected = over[i+3] ? over : base;
    for (let j=0; j<4; ++j) {
      if (expected[i+j] !== flat[i+j]) throw Error('Layer order disagrees with depth at pixel ' + i/4);
    }
  }
  return overlaps;
}

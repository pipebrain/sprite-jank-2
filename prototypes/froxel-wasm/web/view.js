import { startLab } from "./lab.js";

const byId = id => document.getElementById(id);
const select = byId("case-select");
const button = byId("run");
const canvas = byId("voxel-view");
const ctx = canvas.getContext("2d");
const names = {
  stair: "Stair", coloured: "Colour priority", shifted: "Shifted mask",
  contradictory: "Conflicting masks", "negative-origin": "Negative origin",
  "six-sided": "Six cardinal views", duplicate: "Duplicate view", figure: "Survey robot",
  offset: "Mask placement", "outside-world": "World boundary",
};
const palette = { 7: "#ffbd54", 11: "#52688a", 17: "#e1e9ee", 253: "#f55841", 255: "#6affdc" };
const colour = slot => palette[slot] ?? "#b3a2ea";
const slotsOf = cells => [...new Set(cells.map(c => c[3]))].sort((a, b) => a - b);
const vector = dims => dims.join(" × ");
const initialAngle = Math.PI / 6;
let lab, output, drag;
let angle = initialAngle;

function masks(input) {
  byId("grid-size").textContent = vector(input.size);
  byId("view-count").textContent = input.views.length + " views";
  byId("masks").replaceChildren(...input.views.map(({ view, rows, legend }) => {
    const figure = document.createElement("figure");
    const box = document.createElement("div");
    box.className = "mask";
    const image = document.createElement("canvas");
    image.width = Math.max(...rows.map(r => r.length));
    image.height = rows.length;
    const paint = image.getContext("2d");
    rows.forEach((row, y) => [...row].forEach((char, x) => {
      if (char === "." || char === " ") return;
      paint.fillStyle = colour(input.palette ?? legend?.[char]);
      paint.fillRect(x, y, 1, 1);
    }));
    const caption = document.createElement("figcaption");
    caption.textContent = view;
    box.append(image);
    figure.append(box, caption);
    return figure;
  }));
}

// Orthographic projection from -Y, orbiting toward +X. Draw only exposed faces.
function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  if (!output?.bounds || !w || !h) return;
  const { min, max } = output.bounds;
  const [width, depth, height] = max.map((n, i) => n - min[i] + 1);
  const c = Math.cos(angle), s = Math.sin(angle);
  const up = Math.sin(0.36), flat = Math.cos(0.36);
  const span = Math.hypot(width, depth);
  const scale = Math.min(0.86 * w / span, 0.94 * h / (height * flat + span * up));
  const project = ([x, y, z]) => [
    w / 2 + scale * (c * x + s * y),
    h / 2 + scale * (up * (s * x - c * y) - flat * z),
  ];
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const floor = -height / 2;
  const grid = ctx.createRadialGradient(w / 2, h * 0.9, 0, w / 2, h * 0.9, w * 0.65);
  grid.addColorStop(0, "#9cbcd23d");
  grid.addColorStop(1, "#9cbcd200");
  ctx.strokeStyle = grid;
  const step = Math.max(1, Math.ceil(28 / scale));
  const extent = step * Math.ceil((w + h) / (step * scale));
  ctx.beginPath();
  for (let x = -extent; x <= extent; x += step) {
    ctx.moveTo(...project([x, -extent, floor]));
    ctx.lineTo(...project([x, extent, floor]));
    ctx.moveTo(...project([-extent, x, floor]));
    ctx.lineTo(...project([extent, x, floor]));
  }
  ctx.stroke();

  const facing = [s * flat, -c * flat, up];
  const cells = output.cells.map(([x, y, z, slot]) => ({
    point: [x - min[0] - width / 2, y - min[1] - depth / 2, z - min[2] + floor],
    slot, distance: x * facing[0] + y * facing[1] + z * facing[2],
  }));
  cells.sort((a, b) => a.distance - b.distance);
  const occupied = new Set(cells.map(cell => cell.point.join()));
  const shifted = (point, axis, amount) => point.map((n, i) => i === axis ? n + amount : n);
  ctx.lineJoin = "round";
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = "#10151c48";
  for (const { point, slot } of cells) {
    facing.forEach((toward, axis) => {
      if (Math.abs(toward) < 1e-6 || occupied.has(shifted(point, axis, Math.sign(toward)).join())) return;
      const a = shifted(point, axis, toward > 0 ? 1 : 0);
      const b = shifted(a, (axis + 1) % 3, 1);
      const d = shifted(a, (axis + 2) % 3, 1);
      ctx.beginPath();
      ctx.moveTo(...project(a));
      ctx.lineTo(...project(b));
      ctx.lineTo(...project(shifted(b, (axis + 2) % 3, 1)));
      ctx.lineTo(...project(d));
      ctx.closePath();
      ctx.fillStyle = colour(slot);
      ctx.fill();
      if (axis !== 1) {
        ctx.fillStyle = axis === 2 ? "#ffffff38" : "#08152955";
        ctx.fill();
      }
      ctx.stroke();
    });
  }
}

let frame;
function rotate(next) {
  angle = next;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
}
byId("left").onclick = () => rotate(angle - Math.PI / 4);
byId("right").onclick = () => rotate(angle + Math.PI / 4);
byId("reset").onclick = () => rotate(initialAngle);
canvas.onpointerdown = event => {
  if (!event.isPrimary) return;
  drag = { angle, x: event.clientX };
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove = event => {
  if (drag && event.isPrimary) rotate(drag.angle + (event.clientX - drag.x) / 85);
};
canvas.onlostpointercapture = () => { drag = null; };
canvas.onkeydown = event => {
  if (event.key === "ArrowLeft") byId("left").click();
  else if (event.key === "ArrowRight") byId("right").click();
  else return;
  event.preventDefault();
};
new ResizeObserver(draw).observe(canvas);

function setOutput(result, message) {
  output = result;
  byId("notice").textContent = message;
  byId("notice").hidden = !message;
  canvas.hidden = !!message;
  document.querySelector(".controls").style.visibility = message ? "hidden" : "";
  byId("slots").replaceChildren(...slotsOf(result?.cells ?? []).map(slot => {
    const item = document.createElement("span");
    item.textContent = slot;
    item.style.setProperty("--ink", colour(slot));
    return item;
  }));
  draw();
}

function comparison(expected, actual) {
  const dimensions = r => r.bounds
    ? vector(r.bounds.max.map((v, i) => v - r.bounds.min[i] + 1)) : "—";
  const rows = expected.error || actual.error ? [["Request", r => r.error ? "Rejected" : "Accepted"]] : [
    ["Occupied cells", r => r.cells.length.toLocaleString()],
    ["Palette slots", r => slotsOf(r.cells).length],
    ["Mask pixels", r => r.views.reduce((n, v) => n + v.covered, 0).toLocaleString()],
    ["Occupied size", dimensions],
  ];
  byId("metrics").replaceChildren(...rows.map(([label, field]) => {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    row.insertCell().textContent = field(expected);
    row.insertCell().textContent = field(actual);
    if (field(expected) !== field(actual)) row.className = "diff";
    return row;
  }));
}

const ms = n => n == null ? "—" : n.toFixed(2) + " ms";
async function run() {
  document.body.dataset.state = lab ? "running" : "booting";
  delete document.body.dataset.match;
  select.disabled = button.disabled = true;
  byId("failure").hidden = byId("difference").hidden = true;
  byId("worker-status").textContent = lab ? "Worker running" : "Starting worker";
  byId("result-status").textContent = "Pending";
  byId("metrics").replaceChildren();
  for (const id of ["compute", "trip", "memory"]) byId(id).textContent = "—";
  setOutput(null, lab ? "Reconstructing…" : "Starting the WASM worker…");
  try {
    if (!lab) {
      lab = await startLab();
      const last = select.value;
      select.replaceChildren(...lab.cases.map(({ name }, i) => new Option(names[name] ?? name, i)));
      select.value = lab.cases[last] ? last : lab.cases.reduce((best, item, i, cases) =>
        item.input.size[2] > cases[best].input.size[2] ? i : best, 0);
    }
    const index = Number(select.value);
    const { input, expected } = lab.cases[index];
    masks(input);
    const { actual, match, computeMs, roundTripMs, memoryBytes } = await lab.run(index);
    setOutput(actual, actual.error || (actual.cells.length ? "" : "No cells overlap across all views."));
    comparison(expected, actual);
    byId("compute").textContent = ms(computeMs);
    byId("trip").textContent = ms(roundTripMs);
    byId("memory").textContent = memoryBytes == null ? "—" : (memoryBytes / 1048576).toFixed(2) + " MiB";
    byId("result-status").textContent = match ? actual.error ? "✓ Same error" : "✓ Exact match" : "Mismatch";
    byId("difference").hidden = match;
    byId("difference").textContent = expected.error
      ? "Froxel rejected this input. " + expected.error
      : "Worker data differs from the recorded Froxel result.";
    byId("worker-status").textContent = "WASM worker ready";
    document.body.dataset.match = match;
    document.body.dataset.state = "ready";
  } catch (error) {
    lab?.close?.();
    lab = null;
    setOutput(null, "No worker output available.");
    byId("failure").textContent = "Reconstruction failed. " + error.message;
    byId("failure").hidden = false;
    byId("worker-status").textContent = "Worker failed";
    byId("result-status").textContent = "Unavailable";
    document.body.dataset.state = "failed";
  } finally {
    button.querySelector("span").textContent = lab ? "Run again" : "Retry";
    select.disabled = !lab;
    button.disabled = false;
  }
}
select.onchange = () => { angle = initialAngle; run(); };
button.onclick = run;
run();

// Run from the repository root with Playwright available to Node.
// Uses a fresh, disposable profile and serves the local build via interception only.
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const base = "http://127.0.0.1/SpriteJank/";
const root = path.resolve(process.argv[2] || "src/sprite_gen/static");
const sha256 = data => createHash("sha256").update(data).digest("hex");

function inspectWad(wad, id24) {
  assert.equal(wad.toString("ascii", 0, 4), "PWAD");
  const count = wad.readUInt32LE(4);
  const directory = wad.readUInt32LE(8);
  assert(directory >= 12 && directory + count * 16 <= wad.length);
  const names = [];
  for (let n = 0; n < count; ++n) {
    const entry = directory + n * 16;
    assert(wad.readUInt32LE(entry) + wad.readUInt32LE(entry + 4) <= wad.length);
    names.push(wad.toString("ascii", entry + 8, entry + 16).replace(/\0+$/, ""));
  }
  assert(names.includes("MAP01") && names.includes("DEHACKED"));
  assert.equal(names.includes("GAMECONF"), id24);
  assert.equal(names.includes("UMAPINFO"), id24);
  return { count, sha256: sha256(wad) };
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({
      serviceWorkers: "block", viewport: { width: 1600, height: 960 }
    });
    const failures = [];
    const staticFiles = [];
    let offline = false;
    await context.route("**/*", async route => {
      const url = route.request().url();
      const filename = new URL(url).pathname.slice(new URL(base).pathname.length) || "index.html";
      if (offline || !url.startsWith(base) || !/^(assets\/)?[\w.-]+\.(html|js|css|png|lmp)$/.test(filename)) {
        failures.push("Unexpected request: " + url);
        return route.abort();
      }
      staticFiles.push(filename);
      await route.fulfill({path: path.join(root, filename)});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => failures.push(error.message));
    await page.goto(base + "?static=1");
    await page.locator("#lump-counter-pill").filter({hasText:"46 / 46 LUMPS"}).waitFor();
    assert.equal(await page.locator("#project-select").inputValue(), "demo-sentinel");
    offline = true;
    await context.setOffline(true);
    const fileMenu = page.getByRole("button", { name: "File", exact: true });
    async function download(link) {
      const [file] = await Promise.all([page.waitForEvent("download"), link.click()]);
      return {name: file.suggestedFilename(), buffer: await fs.readFile(await file.path())};
    }
    for (const stage of ["paint", "export", "strips"]) {
      await page.locator("#preset-" + stage).click();
    }
    const archives = [];
    for (const mode of ["project", "compact"]) {
      await fileMenu.click();
      const file = await download(page.locator("#btn-save-" + mode));
      assert.equal(file.buffer.readUInt32LE(), 0x04034b50);
      archives.push(file);
    }
    assert(archives[0].buffer.length > archives[1].buffer.length);
    async function exportWads() {
      const wads = {};
      for (const [key, label] of [["id24", /ID24.*Test/], ["vanilla", /Vanilla.*Test/]]) {
        await page.getByRole("button", { name: "More WAD and bundle export formats" }).click();
        const file = await download(page.getByRole("menuitem", {name: label}));
        wads[key] = inspectWad(file.buffer, key === "id24");
      }
      return wads;
    }
    const original = await exportWads();
    for (const [index, file] of archives.entries()) {
      // The only project in this browser context is its own disposable demo.
      file.name = "reload-" + index + ".spritejank.zip";
      await fileMenu.click();
      await page.locator("#load-project-input").setInputFiles({...file, mimeType:"application/zip"});
      await page.locator("#status-message").filter({hasText: "from " + file.name}).waitFor();
      if (await page.locator("#load-project-input").count()) await fileMenu.click();
      assert.deepEqual(await exportWads(), original, "Changed WADs after " + file.name);
    }
    assert.deepEqual(failures, []);
    console.log(JSON.stringify({
      chromium: browser.version(), staticFiles, offlineArchiveBytes: archives.map(f => f.buffer.length),
      original, verifiedReloads: archives.length, failures
    }, null, 2));
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});

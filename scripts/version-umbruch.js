// Before deploying: gives public/umbruch a directory named after its content and points the page at it, so that the
// two files of the renderer always belong together. Changes public/ in place; not for a working copy.
// The files have no long Cache-Control on purpose: Cloudflare would send it with a 404 as well, and a browser that
// asks during a deployment would keep that 404. An unchanged file costs one request that is answered with 304.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function version(publicDir) {
  const from = path.join(publicDir, "umbruch");
  const hash = crypto.createHash("sha256");
  for (const name of ["umbruch_wasm.js", "umbruch_wasm_bg.wasm", "version.json"]) hash.update(fs.readFileSync(path.join(from, name)));
  const dir = `renderer/${hash.digest("hex").slice(0, 16)}`;
  for (const file of ["app.js", "viewer-worker.js", "gpu-viewer.js", "compare.js"]) {
    const at = path.join(publicDir, file);
    const text = fs.readFileSync(at, "utf8");
    if (!text.includes("./umbruch/")) throw new Error(`${file} does not name ./umbruch/`);
    fs.writeFileSync(at, text.replaceAll("./umbruch/", `./${dir}/`));
  }
  fs.mkdirSync(path.join(publicDir, "renderer"), { recursive: true });
  fs.renameSync(from, path.join(publicDir, dir));
  return dir;
}

module.exports = { version };
if (require.main === module) console.log(version(path.join(__dirname, "../public")));

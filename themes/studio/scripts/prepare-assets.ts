import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MINIPAINT_TAG = "v4.15.0";
const MINIPAINT_URL =
  process.env.PICLOOM_MINIPAINT_URL ||
  "https://codeload.github.com/viliusle/miniPaint/tar.gz/refs/tags/v4.15.0";
const MINIPAINT_BYTES = 4_635_251;
const MINIPAINT_SHA256 =
  "a2fb87d04a478914e3c9dbf3b95395b72b74a3de6432c5db2259c6e2e41904c8";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = join(root, "public", "assets", "minipaint");
const cacheDir =
  process.env.PICLOOM_MINIPAINT_CACHE_DIR ||
  join(homedir(), ".cache", "picloom-extensions", "minipaint");
const cachedArchive = join(cacheDir, `${MINIPAINT_SHA256}.tar.gz`);

function verified(bytes: Uint8Array) {
  return (
    bytes.byteLength === MINIPAINT_BYTES &&
    createHash("sha256").update(bytes).digest("hex") === MINIPAINT_SHA256
  );
}

async function loadArchive() {
  const info = await stat(cachedArchive).catch(() => undefined);
  if (info?.size === MINIPAINT_BYTES) {
    const bytes = await readFile(cachedArchive);
    if (verified(bytes)) return bytes;
  }
  await mkdir(cacheDir, { recursive: true });
  const temp = `${cachedArchive}.${process.pid}.tmp`;
  try {
    const response = await fetch(MINIPAINT_URL);
    if (!response.ok)
      throw new Error(`miniPaint download failed (${response.status})`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!verified(bytes))
      throw new Error(
        `miniPaint checksum mismatch (expected ${MINIPAINT_SHA256})`,
      );
    await Bun.write(temp, bytes);
    await rename(temp, cachedArchive);
    return bytes;
  } finally {
    await rm(temp, { force: true });
  }
}

export async function prepareAssets() {
  const archive = new Bun.Archive(await loadArchive());
  const prefix = `miniPaint-${MINIPAINT_TAG.slice(1)}/`;
  const worker = "src/js/libs/gifjs/gif.worker.js";
  const licenses = ["MIT-LICENSE.txt", "dist/bundle.js.LICENSE.txt"];
  const files = await archive.files(
    [
      "index.html",
      "dist/bundle.js",
      "images/icons/**",
      "images/logo.svg",
      "images/logo-colors.png",
      "images/favicon.png",
      "images/favicon.svg",
      "images/test-collection.json",
      worker,
      ...licenses,
    ].map((path) => prefix + path),
  );
  await rm(destination, { recursive: true, force: true });
  for (const [name, file] of files) {
    const path = name.slice(prefix.length);
    if (licenses.includes(path)) continue;
    let contents: string | File = file;
    if (path === "index.html") {
      const bundle = '<script src="dist/bundle.js"></script>';
      const hostPatch = [
        "<style>.submenu>.logo{display:none!important}.submenu>.attributes{flex:1;width:auto!important;min-width:0;margin:5px!important}@media screen and (min-width:701px){.main_menu>ul.menu_bar{padding-left:var(--pl-brand-w,10px)!important}}@media screen and (max-width:700px){.main_menu>ul.menu_bar{overflow-x:auto;scrollbar-width:none}.main_menu>ul.menu_bar::-webkit-scrollbar{display:none}.main_menu>ul.menu_bar>li{flex:none}.left_mobile_menu,.right_mobile_menu{background-color:var(--menu-background-color)!important}}</style>",
        '<script>window.addEventListener("beforeunload",function(e){e.stopImmediatePropagation()},true);</script>',
      ].join("\n\t");
      contents = (await file.text())
        .replace(
          /^\s*<meta (?:itemprop=|name="twitter:|property="og:)[^>]*>/gm,
          "",
        )
        .replace(bundle, hostPatch + "\n\t" + bundle);
    } else if (path.endsWith(".js")) {
      contents = (await file.text()).replace(
        /\/\/[#@]\s*sourceMappingURL=.*$/gm,
        "",
      );
    }
    await Bun.write(join(destination, path), contents);
  }
  const notices = [
    await readFile(join(root, "../../LICENSE"), "utf8"),
    `miniPaint ${MINIPAINT_TAG}\n\n${await files.get(prefix + licenses[0])!.text()}`,
    `miniPaint bundled notices\n\n${await files.get(prefix + licenses[1])!.text()}`,
  ];
  for (const pkg of ["vue", "lucide-vue-next"]) {
    const license = new URL(
      "LICENSE",
      import.meta.resolve(pkg + "/package.json"),
    );
    notices.push(pkg + "\n\n" + (await readFile(license, "utf8")));
  }
  await Bun.write(
    join(root, "LICENSE"),
    notices.map((text) => text.trim()).join("\n\n") + "\n",
  );
}

if (import.meta.main) await prepareAssets();

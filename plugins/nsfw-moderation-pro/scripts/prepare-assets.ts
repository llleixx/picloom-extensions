import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MODEL_URL =
  process.env.PICLOOM_NSFW_PRO_MODEL_URL ||
  "https://huggingface.co/sitatech/freepik_nsfw_detector_onnx/resolve/250a86051c7302bc6943ea35b9d778765ca13452/onnx/model_int8.onnx";
const MODEL_SHA256 =
  "fb601c3c3521b065f694bf46e6effffdf7b35642dd0837b6360e0c282233e410";
const MODEL_BYTES = 90_543_085;

const root = fileURLToPath(new URL("../", import.meta.url));
const assetsDir = join(root, "assets");
const modelDest = join(assetsDir, "model.onnx");
const wasmDest = join(assetsDir, "ort-wasm-simd-threaded.wasm");
const cacheDir =
  process.env.PICLOOM_MODEL_CACHE_DIR ||
  join(homedir(), ".cache", "picloom-extensions", "models");
const cachedModel = join(cacheDir, `${MODEL_SHA256}.onnx`);

async function verifyFile(
  path: string,
  expectedBytes: number,
  expectedHash: string,
) {
  try {
    const info = await stat(path);
    if (info.size !== expectedBytes) return false;
    const digest = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
    return digest === expectedHash;
  } catch {
    return false;
  }
}

export async function prepareAssets() {
  await mkdir(assetsDir, { recursive: true });

  if (!(await verifyFile(modelDest, MODEL_BYTES, MODEL_SHA256))) {
    if (!(await verifyFile(cachedModel, MODEL_BYTES, MODEL_SHA256))) {
      await mkdir(cacheDir, { recursive: true });
      const temp = `${cachedModel}.${process.pid}.tmp`;
      try {
        const response = await fetch(MODEL_URL);
        if (!response.ok) {
          throw new Error(
            `Failed to download model (${response.status}): ${MODEL_URL}`,
          );
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const digest = createHash("sha256").update(bytes).digest("hex");
        if (bytes.byteLength !== MODEL_BYTES || digest !== MODEL_SHA256) {
          throw new Error(
            `Model checksum mismatch: expected ${MODEL_SHA256} (${MODEL_BYTES} bytes), got ${digest} (${bytes.byteLength} bytes)`,
          );
        }
        await Bun.write(temp, bytes);
        await rename(temp, cachedModel);
      } finally {
        await rm(temp, { force: true });
      }
    }
    await copyFile(cachedModel, modelDest);
  }

  const require = createRequire(join(root, "package.json"));
  const ortRoot = dirname(require.resolve("onnxruntime-web/package.json"));
  const ortPkg = await Bun.file(join(ortRoot, "package.json")).json();
  await copyFile(
    join(ortRoot, "dist", "ort-wasm-simd-threaded.wasm"),
    wasmDest,
  );

  const [freepikLicense, ortLicense] = await Promise.all([
    readFile(join(root, "licenses", "freepik-LICENSE"), "utf8"),
    readFile(join(root, "licenses", "onnxruntime-LICENSE"), "utf8"),
  ]);

  const notices = [
    `Freepik/nsfw_image_detector (INT8 ONNX sha256:${MODEL_SHA256})\n${freepikLicense.trim()}`,
    `onnxruntime-web@${ortPkg.version}\n${ortLicense.trim()}`,
  ].join("\n\n");

  await Bun.write(join(root, "THIRD_PARTY_NOTICES"), notices + "\n");
}

if (import.meta.main) {
  await prepareAssets();
}

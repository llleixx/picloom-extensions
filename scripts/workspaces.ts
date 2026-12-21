import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { workspaces } from "../package.json";

export interface SourceExtension {
  path: string;
  id: string;
  version: string;
  sdk: string;
  artifact: string;
}

export const extensions: string[] = [];
for (const pattern of workspaces) {
  for await (const path of new Bun.Glob(`${pattern}/package.json`).scan({
    onlyFiles: true,
  })) {
    extensions.push(path.slice(0, -"/package.json".length));
  }
}
extensions.sort();

export function readZipEntryJson(
  zip: Uint8Array,
  ...entryNames: string[]
): Record<string, any> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (
    let i = zip.byteLength - 22;
    i >= Math.max(0, zip.byteLength - 65557);
    i--
  ) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Invalid ZIP archive");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50)
      throw new Error("Invalid ZIP central directory");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeader = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      zip.subarray(offset + 46, offset + 46 + nameLength),
    );
    offset += 46 + nameLength + extraLength + commentLength;
    if (!entryNames.includes(name)) continue;
    if (view.getUint32(localHeader, true) !== 0x04034b50)
      throw new Error("Invalid ZIP local header");
    const localNameLen = view.getUint16(localHeader + 26, true);
    const localExtraLen = view.getUint16(localHeader + 28, true);
    const dataStart = localHeader + 30 + localNameLen + localExtraLen;
    const raw = zip.subarray(dataStart, dataStart + compressedSize);
    const content =
      method === 0
        ? raw
        : method === 8
          ? inflateRawSync(raw)
          : (() => {
              throw new Error(`Unsupported ZIP compression method: ${method}`);
            })();
    return JSON.parse(decoder.decode(content));
  }
  throw new Error(`Missing ${entryNames.join(" or ")} in archive`);
}

export async function readBuiltManifest(extensionPath: string): Promise<{
  artifact: string;
  manifest: Record<string, any>;
}> {
  const distDir = join(extensionPath, "dist");
  const archives = (await readdir(distDir)).filter((name) =>
    name.endsWith(".zip"),
  );
  if (archives.length !== 1) {
    throw new Error(
      `Expected exactly one built ZIP archive in ${distDir}, found ${archives.length}`,
    );
  }
  const artifact = archives[0]!;
  const bytes = new Uint8Array(await readFile(join(distDir, artifact)));
  const manifestFile = extensionPath.startsWith("plugins/")
    ? "plugin.json"
    : "theme.json";
  const manifest = readZipEntryJson(bytes, manifestFile);
  if (`${manifest.id}-${manifest.version}.zip` !== artifact) {
    throw new Error(`Archive filename mismatch: ${artifact}`);
  }
  return { artifact, manifest };
}

export async function resolveInstalledSdk(
  extensionPath: string,
): Promise<string> {
  const packageJson = await Bun.file(`${extensionPath}/package.json`).json();
  const sdkName = extensionPath.startsWith("plugins/")
    ? "@picloom/plugin-sdk"
    : "@picloom/theme-sdk";
  if (
    !packageJson.dependencies?.[sdkName] &&
    !packageJson.devDependencies?.[sdkName]
  )
    throw new Error(`Missing SDK dependency: ${extensionPath}`);
  const require = createRequire(resolve(extensionPath, "package.json"));
  for (const directory of require.resolve.paths(sdkName) ?? []) {
    const file = Bun.file(join(directory, sdkName, "package.json"));
    if (!(await file.exists())) continue;
    const installed = await file.json();
    if (installed.name !== sdkName || typeof installed.version !== "string")
      throw new Error(`Invalid installed SDK package: ${extensionPath}`);
    return installed.version;
  }
  throw new Error(`SDK is not installed: ${extensionPath}`);
}

export async function readSourceIdentity(
  extensionPath: string,
): Promise<Omit<SourceExtension, "sdk">> {
  const source = await Bun.file(`${extensionPath}/src/index.ts`).text();
  const defMatch = /define(?:Plugin|Theme)\s*\(\s*\{([\s\S]*)/m.exec(source);
  const body = defMatch ? defMatch[1]! : source;
  const id = /\bid:\s*["']([^"']+)["']/.exec(body)?.[1];
  const version = /\bversion:\s*["']([^"']+)["']/.exec(body)?.[1];
  if (!id || !version)
    throw new Error(
      `Unable to read id/version from ${extensionPath}/src/index.ts`,
    );
  return {
    path: extensionPath,
    id,
    version,
    artifact: `${id}-${version}.zip`,
  };
}

export async function readSourceExtension(
  extensionPath: string,
): Promise<SourceExtension> {
  const identity = await readSourceIdentity(extensionPath);
  return {
    ...identity,
    sdk: await resolveInstalledSdk(extensionPath),
  };
}

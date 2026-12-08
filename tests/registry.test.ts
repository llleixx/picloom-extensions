import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deflateRawSync } from "node:zlib";
import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import {
  buildRegistryCatalog,
  collectOfficialSourceIds,
  inspectExtensionArchive,
  validateCommunityRegistrations,
  type RegistryCatalog,
} from "../scripts/registry";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of data) crc = crcTable[(crc ^ value) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries: Record<string, string | Uint8Array>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const items = Object.entries(entries);

  for (const [name, content] of items) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw =
      typeof content === "string"
        ? Buffer.from(content, "utf8")
        : Buffer.from(content);
    const compressed = deflateRawSync(raw);
    const sum = crc32(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(items.length, 8);
  eocd.writeUInt16LE(items.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localParts, centralDir, eocd]));
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

describe("registry and community registrations", () => {
  test("checked-in community.json satisfies validation rules", async () => {
    const officialIds = await collectOfficialSourceIds();
    const raw = JSON.parse(await readFile("community.json", "utf8"));
    expect(() => validateCommunityRegistrations(raw, officialIds)).not.toThrow();
  });

  test("rejects reserved namespaces, duplicates, and unsupported fields in community.json", () => {
    const official = new Set(["picloom.openlist"]);
    expect(() =>
      validateCommunityRegistrations(
        [{ id: "picloom.custom", type: "plugin", repo: "acme/custom" }],
        official,
      ),
    ).toThrow(/reserved/);
    expect(() =>
      validateCommunityRegistrations(
        [{ id: "builtin.custom", type: "plugin", repo: "acme/custom" }],
        official,
      ),
    ).toThrow(/Invalid package id/);
    expect(() =>
      validateCommunityRegistrations(
        [
          { id: "acme.demo", type: "plugin", repo: "acme/demo" },
          { id: "acme.demo", type: "theme", repo: "acme/demo2" },
        ],
        official,
      ),
    ).toThrow(/Duplicate/);
    expect(() =>
      validateCommunityRegistrations(
        [
          {
            id: "acme.demo",
            type: "plugin",
            repo: "acme/demo",
            homepage: "https://example.com",
          },
        ],
        official,
      ),
    ).toThrow(/Unsupported fields/);
  });

  test("extracts pruned package messages and converts SVG theme previews to WebP", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#1e293b"/></svg>`;
    const zip = makeZip({
      "theme.json": JSON.stringify({
        id: "acme.slate",
        version: "1.2.0",
        apiVersion: 1,
        author: "Acme",
        defaultLocale: "en-US",
        preview: "assets/preview.svg",
        pages: { home: { entry: "home.js" } },
        configSchema: {
          type: "object",
          properties: {
            title: {
              type: "string",
              "x-ui": { labelKey: "field.title" },
            },
          },
        },
        messages: {
          "en-US": {
            "package.name": "Slate Theme",
            "package.description": "Minimal slate landing page.",
            "field.title": "Page title",
          },
          "zh-CN": {
            "package.name": "石板主题",
            "field.title": "页面标题",
          },
        },
      }),
      "home.js": "export default {};",
      "assets/preview.svg": svg,
    });

    const inspected = await inspectExtensionArchive(zip, {
      type: "theme",
      id: "acme.slate",
      allowOfficialNamespace: false,
    });
    expect(inspected.metadata.type).toBe("theme");
    expect(inspected.metadata.messages).toEqual({
      "en-US": {
        "package.name": "Slate Theme",
        "package.description": "Minimal slate landing page.",
      },
      "zh-CN": {
        "package.name": "石板主题",
      },
    });
    expect(inspected.previewWebp).toBeDefined();
    const meta = await sharp(inspected.previewWebp!).metadata();
    expect(meta.format).toBe("webp");
  });

  test("locks indexed version checksums and falls back to previous version when a new community release is invalid", async () => {
    const officialZip = makeZip({
      "plugin.json": JSON.stringify({
        id: "picloom.demo-storage",
        version: "1.0.0",
        apiVersion: 1,
        kind: "storage",
        entry: "index.js",
        configSchemaVersion: 1,
        configSchema: { type: "object", properties: {} },
        defaultLocale: "en-US",
        messages: { "en-US": { "package.name": "Demo Storage" } },
      }),
      "index.js": "export default {};",
    });
    const officialHash = sha256(officialZip);

    const communityV1 = makeZip({
      "plugin.json": JSON.stringify({
        id: "acme.tagger",
        version: "1.0.0",
        apiVersion: 1,
        kind: "processor",
        entry: "index.js",
        stages: {
          post_save: {
            configSchemaVersion: 1,
            configSchema: { type: "object", properties: {} },
          },
        },
        defaultLocale: "en-US",
        messages: { "en-US": { "package.name": "Acme Tagger" } },
      }),
      "index.js": "export default {};",
    });
    const originalV1Hash = sha256(communityV1);

    const tamperedV1 = makeZip({
      "plugin.json": JSON.stringify({
        id: "acme.tagger",
        version: "1.0.0",
        apiVersion: 1,
        kind: "processor",
        entry: "index.js",
        stages: {
          post_save: {
            configSchemaVersion: 1,
            configSchema: { type: "object", properties: {} },
          },
        },
        defaultLocale: "en-US",
        messages: { "en-US": { "package.name": "Tampered Tagger" } },
      }),
      "index.js": "console.log('tampered');",
    });

    // Step 1: initial indexing
    const first = await buildRegistryCatalog({
      officialRepo: "llleixx/picloom-extensions",
      pagesBaseUrl: "https://llleixx.github.io/picloom-extensions",
      now: "2026-12-08T00:00:00.000Z",
      loadOfficialRelease: async () => ({
        release: {
          tag_name: "extensions-20261208-1",
          draft: false,
          prerelease: false,
          published_at: "2026-12-08T00:00:00Z",
          assets: [
            {
              name: "picloom.demo-storage-1.0.0.zip",
              size: officialZip.byteLength,
              browser_download_url: "https://example.test/official.zip",
            },
          ],
        },
        packages: [
          {
            id: "picloom.demo-storage",
            version: "1.0.0",
            apiVersion: 1,
            sdk: "0.4.0",
            artifact: "picloom.demo-storage-1.0.0.zip",
          },
        ],
        checksums: new Map([["picloom.demo-storage-1.0.0.zip", officialHash]]),
        downloadAsset: async () => officialZip,
      }),
      community: [
        { id: "acme.tagger", type: "plugin", repo: "acme/tagger" },
      ],
      loadCommunityLatestRelease: async () => ({
        tag_name: "v1.0.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-08T00:00:00Z",
        assets: [
          {
            name: "acme.tagger-1.0.0.zip",
            size: communityV1.byteLength,
            browser_download_url: "https://example.test/acme-1.0.0.zip",
          },
        ],
      }),
      downloadUrlBytes: async () => communityV1,
    });

    expect(first.catalog.packages.map((p) => p.id)).toEqual([
      "picloom.demo-storage",
      "acme.tagger",
    ]);

    // Step 2: author silently replaces v1.0.0 asset without bumping version -> original hash locked
    let redownloaded = false;
    const second = await buildRegistryCatalog({
      officialRepo: "llleixx/picloom-extensions",
      pagesBaseUrl: "https://llleixx.github.io/picloom-extensions",
      previousCatalog: first.catalog as RegistryCatalog,
      loadOfficialRelease: async () => null,
      community: [
        { id: "acme.tagger", type: "plugin", repo: "acme/tagger" },
      ],
      loadCommunityLatestRelease: async () => ({
        tag_name: "v1.0.0",
        draft: false,
        prerelease: false,
        assets: [
          {
            name: "acme.tagger-1.0.0.zip",
            size: tamperedV1.byteLength,
            browser_download_url: "https://example.test/acme-1.0.0-new.zip",
          },
        ],
      }),
      downloadUrlBytes: async () => {
        redownloaded = true;
        return tamperedV1;
      },
    });
    expect(redownloaded).toBe(false);
    expect(second.catalog.packages[0]?.sha256).toBe(originalV1Hash);

    // Step 3: author publishes broken v1.1.0 -> falls back to valid v1.0.0
    const warnings: Array<Record<string, unknown>> = [];
    const third = await buildRegistryCatalog({
      officialRepo: "llleixx/picloom-extensions",
      pagesBaseUrl: "https://llleixx.github.io/picloom-extensions",
      previousCatalog: first.catalog as RegistryCatalog,
      warn: (e) => warnings.push(e),
      loadOfficialRelease: async () => null,
      community: [
        { id: "acme.tagger", type: "plugin", repo: "acme/tagger" },
      ],
      loadCommunityLatestRelease: async () => ({
        tag_name: "v1.1.0",
        draft: false,
        prerelease: false,
        assets: [
          {
            name: "acme.tagger-1.1.0.zip",
            size: 16,
            browser_download_url: "https://example.test/acme-1.1.0-broken.zip",
          },
        ],
      }),
      downloadUrlBytes: async () => new Uint8Array([1, 2, 3, 4]),
    });
    expect(warnings.length).toBe(1);
    expect(third.catalog.packages[0]?.version).toBe("1.0.0");
    expect(third.catalog.packages[0]?.sha256).toBe(originalV1Hash);
  });
});

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import {
  assetPath,
  isValidPackageId,
  isValidVersion,
  type PluginKind,
  type PluginManifest,
  type Stage,
  type ThemeManifest,
  type ThemePage,
} from "@picloom/package-rules";
import {
  validatePluginManifest,
  validateThemeManifest,
} from "@picloom/package-rules/validate";
import sharp from "sharp";
import {
  parseChecksums,
  selectPreviousExtensionsRelease,
  type GitHubReleaseSummary,
  type ReleasePackage,
} from "./release";
import { extensions, readSourceIdentity } from "./workspaces";

export const PLUGIN_ZIP_LIMIT = 200 * 1024 * 1024;
export const PLUGIN_EXPANDED_LIMIT = 400 * 1024 * 1024;
export const THEME_ZIP_LIMIT = 20 * 1024 * 1024;
export const THEME_EXPANDED_LIMIT = 50 * 1024 * 1024;
export const PREVIEW_SOURCE_LIMIT = 5 * 1024 * 1024;

export interface CommunityRegistration {
  id: string;
  type: "plugin" | "theme";
  repo: string;
}

export interface RegistryPackageBase {
  type: "plugin" | "theme";
  id: string;
  version: string;
  apiVersion: 1;
  publisher: "official" | "community";
  author?: string;
  repo: string;
  downloadUrl: string;
  sha256: string;
  size: number;
  publishedAt?: string;
  defaultLocale: string;
  messages: Record<string, Record<string, string>>;
}

export type RegistryPluginPackage = RegistryPackageBase & {
  type: "plugin";
  kind: PluginKind;
  supportedStages?: Stage[];
};

export type RegistryThemePackage = RegistryPackageBase & {
  type: "theme";
  pages: ThemePage[];
  previewUrl?: string;
};

export type RegistryPackage = RegistryPluginPackage | RegistryThemePackage;

export interface RegistryCatalog {
  format: 1;
  generatedAt: string;
  packages: RegistryPackage[];
}

export interface ReleaseAssetInfo {
  name: string;
  size: number;
  browser_download_url: string;
}

export interface ReleaseDetail extends GitHubReleaseSummary {
  assets: ReleaseAssetInfo[];
}

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of data) crc = crcTable[(crc ^ value) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function compareIdentifiers(a: string, b: string): number {
  const numericA = /^\d+$/.test(a);
  const numericB = /^\d+$/.test(b);
  if (numericA !== numericB) return numericA ? -1 : 1;
  if (numericA && a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVersions(a: string, b: string): number {
  const [coreA, ...suffixA] = a.split("+")[0]!.split("-");
  const [coreB, ...suffixB] = b.split("+")[0]!.split("-");
  const partsA = coreA!.split(".");
  const partsB = coreB!.split(".");
  for (let i = 0; i < 3; i++) {
    const order = compareIdentifiers(partsA[i]!, partsB[i]!);
    if (order) return order;
  }
  if (!suffixA.length || !suffixB.length)
    return Number(!suffixA.length) - Number(!suffixB.length);
  const preA = suffixA.join("-").split(".");
  const preB = suffixB.join("-").split(".");
  for (let i = 0; i < Math.min(preA.length, preB.length); i++) {
    const order = compareIdentifiers(preA[i]!, preB[i]!);
    if (order) return order;
  }
  return preA.length - preB.length;
}

export function validateCommunityRegistrations(
  raw: unknown,
  officialIds: ReadonlySet<string>,
): CommunityRegistration[] {
  if (!Array.isArray(raw)) {
    throw new Error("community.json must be a JSON array");
  }
  const seen = new Set<string>();
  const result: CommunityRegistration[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.getPrototypeOf(item) !== Object.prototype
    ) {
      throw new Error(`community.json[${i}]: Expected plain object`);
    }
    const record = item as Record<string, unknown>;
    const unknownKeys = Object.keys(record).filter(
      (k) => !["id", "type", "repo"].includes(k),
    );
    if (unknownKeys.length) {
      throw new Error(
        `community.json[${i}]: Unsupported fields: ${unknownKeys.join(", ")}`,
      );
    }
    const { id, type, repo } = record;
    if (!isValidPackageId(id, { allowBuiltin: false })) {
      throw new Error(`community.json[${i}]: Invalid package id`);
    }
    if (id.startsWith("picloom.")) {
      throw new Error(
        `community.json[${i}]: The "picloom." prefix is reserved for official extensions`,
      );
    }
    if (officialIds.has(id) || seen.has(id)) {
      throw new Error(`community.json[${i}]: Duplicate package id "${id}"`);
    }
    if (type !== "plugin" && type !== "theme") {
      throw new Error(`community.json[${i}]: type must be "plugin" or "theme"`);
    }
    if (
      typeof repo !== "string" ||
      !REPO_PATTERN.test(repo) ||
      /\.git$/i.test(repo) ||
      repo.split("/").some((segment) => segment === "." || segment === "..")
    ) {
      throw new Error(
        `community.json[${i}]: repo must be a valid "owner/name" GitHub repository`,
      );
    }
    seen.add(id);
    result.push({ id, type, repo });
  }
  return result;
}

export function extractPackageMessages(manifest: {
  defaultLocale: string;
  messages: Record<string, Record<string, string>>;
}): Record<string, Record<string, string>> {
  const pruned: Record<string, Record<string, string>> = {};
  for (const [locale, dictionary] of Object.entries(manifest.messages)) {
    const picked: Record<string, string> = {};
    for (const key of ["package.name", "package.description"] as const) {
      const value = Object.hasOwn(dictionary, key)
        ? dictionary[key]
        : undefined;
      if (typeof value === "string" && value.trim()) {
        picked[key] = value;
      }
    }
    if (locale === manifest.defaultLocale || Object.keys(picked).length > 0) {
      pruned[locale] = picked;
    }
  }
  return pruned;
}

export function unpackArchive(
  bytes: Uint8Array,
  limits: { maxZipBytes: number; maxExpandedBytes: number },
): Map<string, Uint8Array> {
  if (!bytes.byteLength || bytes.byteLength > limits.maxZipBytes) {
    throw new Error("Archive size is out of bounds");
  }
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = b.length - 22;
  while (
    end >= Math.max(0, b.length - 65557) &&
    b.readUInt32LE(end) !== 0x06054b50
  ) {
    end--;
  }
  if (
    end < 0 ||
    end < b.length - 65557 ||
    end + 22 + b.readUInt16LE(end + 20) !== b.length
  ) {
    throw new Error("Invalid ZIP end of central directory");
  }
  const count = b.readUInt16LE(end + 10);
  const size = b.readUInt32LE(end + 12);
  const start = b.readUInt32LE(end + 16);
  if (
    b.readUInt16LE(end + 4) ||
    b.readUInt16LE(end + 6) ||
    b.readUInt16LE(end + 8) !== count ||
    count > 512 ||
    !count ||
    start + size !== end
  ) {
    throw new Error("Invalid ZIP central directory header");
  }
  const entries: Array<{
    name: string;
    raw: Uint8Array;
    method: number;
    size: number;
    crc: number;
  }> = [];
  const names = new Set<string>();
  let at = start;
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > end || b.readUInt32LE(at) !== 0x02014b50) {
      throw new Error("Invalid ZIP directory entry");
    }
    const flags = b.readUInt16LE(at + 8);
    const method = b.readUInt16LE(at + 10);
    const compressed = b.readUInt32LE(at + 20);
    const expanded = b.readUInt32LE(at + 24);
    const len = b.readUInt16LE(at + 28);
    const extra = b.readUInt16LE(at + 30);
    const comment = b.readUInt16LE(at + 32);
    const local = b.readUInt32LE(at + 42);
    const name = new TextDecoder("utf-8", { fatal: true }).decode(
      b.subarray(at + 46, at + 46 + len),
    );
    const unixType = (b.readUInt32LE(at + 38) >>> 16) & 0xf000;
    const normalizedName = name.endsWith("/") ? name.slice(0, -1) : name;
    if (
      flags & 1 ||
      ![0, 8].includes(method) ||
      b.readUInt16LE(at + 34) ||
      compressed === 0xffffffff ||
      expanded === 0xffffffff ||
      local === 0xffffffff ||
      at + 46 + len + extra + comment > end ||
      !normalizedName ||
      !assetPath(normalizedName) ||
      names.has(name.toLowerCase()) ||
      ![0, 0x8000, 0x4000].includes(unixType)
    ) {
      throw new Error(`Invalid ZIP entry: ${name}`);
    }
    names.add(name.toLowerCase());
    total += expanded;
    if (
      total > limits.maxExpandedBytes ||
      local + 30 > start ||
      b.readUInt32LE(local) !== 0x04034b50 ||
      b.readUInt16LE(local + 8) !== method ||
      b.readUInt16LE(local + 6) !== flags
    ) {
      throw new Error(
        "Invalid ZIP local header or expanded size limit exceeded",
      );
    }
    const localLen = b.readUInt16LE(local + 26);
    const dataOffset = local + 30 + localLen + b.readUInt16LE(local + 28);
    if (
      dataOffset + compressed > start ||
      !b
        .subarray(local + 30, local + 30 + localLen)
        .equals(b.subarray(at + 46, at + 46 + len))
    ) {
      throw new Error("Mismatched ZIP local entry header");
    }
    if (name.endsWith("/")) {
      if (expanded !== 0) throw new Error("Non-empty ZIP directory entry");
    } else {
      entries.push({
        name,
        raw: b.subarray(dataOffset, dataOffset + compressed),
        method,
        size: expanded,
        crc: b.readUInt32LE(at + 16),
      });
    }
    at += 46 + len + extra + comment;
  }
  if (at !== end) throw new Error("Corrupted ZIP central directory");
  const files = new Map<string, Uint8Array>();
  for (const entry of entries) {
    const data =
      entry.method === 0
        ? Buffer.from(entry.raw)
        : inflateRawSync(entry.raw, {
            maxOutputLength: Math.max(1, entry.size),
          });
    if (data.length !== entry.size || crc32(data) !== entry.crc) {
      throw new Error(`Corrupted ZIP entry data: ${entry.name}`);
    }
    files.set(entry.name, new Uint8Array(data));
  }
  return files;
}

function referencedThemeFiles(m: ThemeManifest): string[] {
  return [
    ...(m.styles ?? []),
    ...(m.preview ? [m.preview] : []),
    ...Object.values(m.pages).flatMap((p) =>
      p ? [p.entry, ...(p.styles ?? [])] : [],
    ),
  ];
}

export async function renderPreviewWebp(
  bytes: Uint8Array,
): Promise<Uint8Array> {
  if (!bytes.byteLength || bytes.byteLength > PREVIEW_SOURCE_LIMIT) {
    throw new Error("Theme preview image exceeds 5 MiB limit");
  }
  const webp = await sharp(bytes, {
    density: 144,
    limitInputPixels: 40_000_000,
  })
    .resize({
      width: 960,
      height: 540,
      fit: "cover",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();
  return new Uint8Array(webp);
}

export async function inspectExtensionArchive(
  bytes: Uint8Array,
  expected: {
    type?: "plugin" | "theme";
    id?: string;
    version?: string;
    allowOfficialNamespace: boolean;
  },
): Promise<{
  metadata:
    | Omit<
        RegistryPluginPackage,
        "publisher" | "repo" | "downloadUrl" | "publishedAt"
      >
    | Omit<
        RegistryThemePackage,
        "publisher" | "repo" | "downloadUrl" | "publishedAt" | "previewUrl"
      >;
  previewWebp?: Uint8Array;
}> {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const detectPlugin =
    expected.type === "plugin" ||
    (expected.type === undefined && bytes.byteLength <= PLUGIN_ZIP_LIMIT);
  const maxZipBytes =
    expected.type === "theme" ? THEME_ZIP_LIMIT : PLUGIN_ZIP_LIMIT;
  const maxExpandedBytes =
    expected.type === "theme" ? THEME_EXPANDED_LIMIT : PLUGIN_EXPANDED_LIMIT;
  const files = unpackArchive(bytes, { maxZipBytes, maxExpandedBytes });

  const hasPlugin = files.has("plugin.json");
  const hasTheme = files.has("theme.json");
  if (hasPlugin === hasTheme) {
    throw new Error(
      "Archive must contain exactly one of plugin.json or theme.json",
    );
  }
  const actualType: "plugin" | "theme" = hasPlugin ? "plugin" : "theme";
  if (expected.type && actualType !== expected.type) {
    throw new Error(`Expected ${expected.type} archive, found ${actualType}`);
  }
  if (actualType === "theme") {
    if (bytes.byteLength > THEME_ZIP_LIMIT) {
      throw new Error("Theme archive exceeds 20 MiB limit");
    }
    let expandedTotal = 0;
    for (const content of files.values()) expandedTotal += content.byteLength;
    if (expandedTotal > THEME_EXPANDED_LIMIT) {
      throw new Error("Theme expanded size exceeds 50 MiB limit");
    }
  }

  const manifestFile = detectPlugin && hasPlugin ? "plugin.json" : "theme.json";
  const rawBytes = files.get(manifestFile)!;
  if (rawBytes.byteLength > 256 * 1024) {
    throw new Error(`${manifestFile} exceeds 256 KiB`);
  }
  const parsed = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(rawBytes),
  );

  if (actualType === "plugin") {
    const manifest: PluginManifest = validatePluginManifest(parsed, {
      allowBuiltin: false,
    });
    if (
      !expected.allowOfficialNamespace &&
      manifest.id.startsWith("picloom.")
    ) {
      throw new Error(
        "Community plugin cannot use reserved picloom.* namespace",
      );
    }
    if (expected.id && manifest.id !== expected.id) {
      throw new Error(
        `Plugin id mismatch: expected ${expected.id}, got ${manifest.id}`,
      );
    }
    if (expected.version && manifest.version !== expected.version) {
      throw new Error(
        `Plugin version mismatch: expected ${expected.version}, got ${manifest.version}`,
      );
    }
    if (!files.has(manifest.entry)) {
      throw new Error(`Missing plugin entry: ${manifest.entry}`);
    }
    for (const worker of manifest.workers ?? []) {
      if (!files.has(worker)) {
        throw new Error(`Missing plugin worker: ${worker}`);
      }
    }
    const supportedStages =
      manifest.kind === "processor"
        ? (Object.keys(manifest.stages) as Stage[])
        : undefined;
    return {
      metadata: {
        type: "plugin",
        id: manifest.id,
        version: manifest.version,
        apiVersion: 1,
        ...(manifest.author ? { author: manifest.author } : {}),
        sha256,
        size: bytes.byteLength,
        defaultLocale: manifest.defaultLocale,
        messages: extractPackageMessages(manifest),
        kind: manifest.kind,
        ...(supportedStages ? { supportedStages } : {}),
      },
    };
  }

  const manifest: ThemeManifest = validateThemeManifest(parsed, {
    allowBuiltin: false,
  });
  if (!expected.allowOfficialNamespace && manifest.id.startsWith("picloom.")) {
    throw new Error("Community theme cannot use reserved picloom.* namespace");
  }
  if (expected.id && manifest.id !== expected.id) {
    throw new Error(
      `Theme id mismatch: expected ${expected.id}, got ${manifest.id}`,
    );
  }
  if (expected.version && manifest.version !== expected.version) {
    throw new Error(
      `Theme version mismatch: expected ${expected.version}, got ${manifest.version}`,
    );
  }
  for (const ref of referencedThemeFiles(manifest)) {
    if (!files.has(ref)) {
      throw new Error(`Missing referenced theme file: ${ref}`);
    }
  }
  const previewWebp = manifest.preview
    ? await renderPreviewWebp(files.get(manifest.preview)!)
    : undefined;

  return {
    metadata: {
      type: "theme",
      id: manifest.id,
      version: manifest.version,
      apiVersion: 1,
      ...(manifest.author ? { author: manifest.author } : {}),
      sha256,
      size: bytes.byteLength,
      defaultLocale: manifest.defaultLocale,
      messages: extractPackageMessages(manifest),
      pages: Object.keys(manifest.pages) as ThemePage[],
    },
    ...(previewWebp ? { previewWebp } : {}),
  };
}

export function previewFilename(id: string, version: string): string {
  return `${id}-${version}.webp`;
}

export function previewPublicUrl(
  pagesBaseUrl: string,
  id: string,
  version: string,
): string {
  const base = pagesBaseUrl.replace(/\/+$/, "");
  return `${base}/previews/${encodeURIComponent(previewFilename(id, version))}`;
}

export function selectCommunityReleaseAsset(
  id: string,
  assets: ReleaseAssetInfo[],
): { asset: ReleaseAssetInfo; hintedVersion?: string } | null {
  const zips = assets.filter((a) => a.name.toLowerCase().endsWith(".zip"));
  if (!zips.length) return null;
  const prefix = `${id}-`;
  const named = zips.filter((a) => a.name.startsWith(prefix));
  if (named.length === 1) {
    const candidate = named[0]!;
    const rawVersion = candidate.name.slice(prefix.length, -".zip".length);
    return {
      asset: candidate,
      ...(isValidVersion(rawVersion) ? { hintedVersion: rawVersion } : {}),
    };
  }
  if (named.length === 0 && zips.length === 1) {
    return { asset: zips[0]! };
  }
  return null;
}

export interface RegistryBuildSource {
  officialRepo: string;
  pagesBaseUrl: string;
  now?: string;
  previousCatalog?: RegistryCatalog | null;
  fetchPreviousPreview?: (previewUrl: string) => Promise<Uint8Array | null>;
  loadOfficialRelease: () => Promise<{
    release: ReleaseDetail;
    packages: ReleasePackage[];
    checksums: Map<string, string>;
    downloadAsset: (asset: ReleaseAssetInfo) => Promise<Uint8Array>;
  } | null>;
  community: CommunityRegistration[];
  loadCommunityLatestRelease: (repo: string) => Promise<ReleaseDetail | null>;
  downloadUrlBytes: (url: string, maxBytes: number) => Promise<Uint8Array>;
  warn?: (event: Record<string, unknown>) => void;
}

export async function buildRegistryCatalog(
  source: RegistryBuildSource,
): Promise<{
  catalog: RegistryCatalog;
  previews: Map<string, Uint8Array>;
}> {
  const warn =
    source.warn ??
    ((event: Record<string, unknown>) => console.warn(JSON.stringify(event)));
  const previews = new Map<string, Uint8Array>();
  const previousById = new Map<string, RegistryPackage>();
  for (const pkg of source.previousCatalog?.packages ?? []) {
    previousById.set(pkg.id, pkg);
  }

  async function tryRestoreBaseline(
    prev: RegistryPackage,
  ): Promise<RegistryPackage | null> {
    if (prev.type !== "theme" || !prev.previewUrl) {
      return prev;
    }
    const filename = previewFilename(prev.id, prev.version);
    const cached = await source
      .fetchPreviousPreview?.(prev.previewUrl)
      .catch(() => null);
    if (cached && cached.byteLength > 0) {
      previews.set(filename, cached);
      return {
        ...prev,
        previewUrl: previewPublicUrl(
          source.pagesBaseUrl,
          prev.id,
          prev.version,
        ),
      };
    }
    try {
      const bytes = await source.downloadUrlBytes(
        prev.downloadUrl,
        THEME_ZIP_LIMIT,
      );
      const actualHash = createHash("sha256").update(bytes).digest("hex");
      if (actualHash !== prev.sha256) return null;
      const inspected = await inspectExtensionArchive(bytes, {
        type: "theme",
        id: prev.id,
        version: prev.version,
        allowOfficialNamespace: prev.publisher === "official",
      });
      if (inspected.previewWebp) {
        previews.set(filename, inspected.previewWebp);
        return {
          ...prev,
          previewUrl: previewPublicUrl(
            source.pagesBaseUrl,
            prev.id,
            prev.version,
          ),
        };
      }
      const { previewUrl: _, ...withoutPreview } = prev;
      return withoutPreview;
    } catch {
      return null;
    }
  }

  const results: RegistryPackage[] = [];
  const officialState = await source.loadOfficialRelease();
  if (officialState) {
    const { release, packages, checksums, downloadAsset } = officialState;
    const assetsByName = new Map(release.assets.map((a) => [a.name, a]));
    const publishedAt = release.published_at ?? release.created_at ?? undefined;

    for (const pkg of packages) {
      const asset = assetsByName.get(pkg.artifact);
      const expectedSha = checksums.get(pkg.artifact);
      if (!asset || !expectedSha) {
        throw new Error(
          `Missing release asset or checksum for ${pkg.artifact}`,
        );
      }
      const prev = previousById.get(pkg.id);
      if (
        prev &&
        prev.publisher === "official" &&
        prev.version === pkg.version &&
        prev.sha256 === expectedSha
      ) {
        const restored = await tryRestoreBaseline({
          ...prev,
          repo: source.officialRepo,
          downloadUrl: asset.browser_download_url,
          ...(publishedAt ? { publishedAt } : {}),
        });
        if (restored) {
          results.push(restored);
          continue;
        }
      }

      const bytes = await downloadAsset(asset);
      const actualSha = createHash("sha256").update(bytes).digest("hex");
      if (actualSha !== expectedSha) {
        throw new Error(
          `Checksum mismatch for official package ${pkg.artifact}`,
        );
      }
      const inspected = await inspectExtensionArchive(bytes, {
        id: pkg.id,
        version: pkg.version,
        allowOfficialNamespace: true,
      });
      if (inspected.metadata.type === "theme") {
        let previewUrl: string | undefined;
        if (inspected.previewWebp) {
          previews.set(
            previewFilename(pkg.id, pkg.version),
            inspected.previewWebp,
          );
          previewUrl = previewPublicUrl(
            source.pagesBaseUrl,
            pkg.id,
            pkg.version,
          );
        }
        results.push({
          ...inspected.metadata,
          publisher: "official",
          repo: source.officialRepo,
          downloadUrl: asset.browser_download_url,
          ...(publishedAt ? { publishedAt } : {}),
          ...(previewUrl ? { previewUrl } : {}),
        });
      } else {
        results.push({
          ...inspected.metadata,
          publisher: "official",
          repo: source.officialRepo,
          downloadUrl: asset.browser_download_url,
          ...(publishedAt ? { publishedAt } : {}),
        });
      }
    }
  }

  for (const entry of source.community) {
    const rawPrev = previousById.get(entry.id);
    const prev =
      rawPrev &&
      rawPrev.publisher === "community" &&
      rawPrev.type === entry.type &&
      rawPrev.repo === entry.repo
        ? rawPrev
        : undefined;

    const fallbackToPrevious = async (reason: string) => {
      warn({
        event: "community_package_skipped",
        id: entry.id,
        repo: entry.repo,
        reason,
      });
      if (prev) {
        const restored = await tryRestoreBaseline(prev);
        if (restored) results.push(restored);
      }
    };

    let release: ReleaseDetail | null;
    try {
      release = await source.loadCommunityLatestRelease(entry.repo);
    } catch (error) {
      await fallbackToPrevious(
        error instanceof Error ? error.message : "release_lookup_failed",
      );
      continue;
    }
    if (!release || release.draft || release.prerelease) {
      await fallbackToPrevious("no_published_release");
      continue;
    }
    const selected = selectCommunityReleaseAsset(
      entry.id,
      release.assets ?? [],
    );
    if (!selected) {
      await fallbackToPrevious("no_matching_zip_asset");
      continue;
    }

    // Lock existing version checksums and skip older releases without re-downloading.
    if (
      prev &&
      selected.hintedVersion &&
      compareVersions(selected.hintedVersion, prev.version) <= 0
    ) {
      const restored = await tryRestoreBaseline(prev);
      if (restored) {
        results.push(restored);
        continue;
      }
    }

    const maxBytes =
      entry.type === "theme" ? THEME_ZIP_LIMIT : PLUGIN_ZIP_LIMIT;
    if (selected.asset.size > maxBytes) {
      await fallbackToPrevious("asset_exceeds_size_limit");
      continue;
    }

    try {
      const bytes = await source.downloadUrlBytes(
        selected.asset.browser_download_url,
        maxBytes,
      );
      const inspected = await inspectExtensionArchive(bytes, {
        type: entry.type,
        id: entry.id,
        ...(selected.hintedVersion ? { version: selected.hintedVersion } : {}),
        allowOfficialNamespace: false,
      });
      if (
        prev &&
        compareVersions(inspected.metadata.version, prev.version) <= 0
      ) {
        const restored = await tryRestoreBaseline(prev);
        if (restored) {
          results.push(restored);
          continue;
        }
      }
      const publishedAt =
        release.published_at ?? release.created_at ?? undefined;
      if (inspected.metadata.type === "theme") {
        let previewUrl: string | undefined;
        if (inspected.previewWebp) {
          previews.set(
            previewFilename(inspected.metadata.id, inspected.metadata.version),
            inspected.previewWebp,
          );
          previewUrl = previewPublicUrl(
            source.pagesBaseUrl,
            inspected.metadata.id,
            inspected.metadata.version,
          );
        }
        results.push({
          ...inspected.metadata,
          publisher: "community",
          repo: entry.repo,
          downloadUrl: selected.asset.browser_download_url,
          ...(publishedAt ? { publishedAt } : {}),
          ...(previewUrl ? { previewUrl } : {}),
        });
      } else {
        results.push({
          ...inspected.metadata,
          publisher: "community",
          repo: entry.repo,
          downloadUrl: selected.asset.browser_download_url,
          ...(publishedAt ? { publishedAt } : {}),
        });
      }
    } catch (error) {
      await fallbackToPrevious(
        error instanceof Error ? error.message : "invalid_package",
      );
    }
  }

  results.sort((a, b) => {
    if (a.publisher !== b.publisher) {
      return a.publisher === "official" ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  });

  return {
    catalog: {
      format: 1,
      generatedAt: source.now ?? new Date().toISOString(),
      packages: results,
    },
    previews,
  };
}

function githubHeaders(): Record<string, string> {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  return {
    "user-agent": "picloom-extensions-registry",
    accept: "application/vnd.github+json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchBytesBounded(
  url: string,
  maxBytes: number,
  headers: Record<string, string> = {
    "user-agent": "picloom-extensions-registry",
  },
): Promise<Uint8Array> {
  const response = await fetch(url, {
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response exceeds ${maxBytes} bytes: ${url}`);
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error(`Stream exceeds ${maxBytes} bytes: ${url}`);
      }
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function fetchGitHubJson<T>(path: string): Promise<T | null> {
  const response = await fetch(`https://api.github.com/${path}`, {
    headers: githubHeaders(),
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

export async function collectOfficialSourceIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const dir of extensions) {
    const identity = await readSourceIdentity(dir);
    ids.add(identity.id);
  }
  return ids;
}

async function main() {
  const args = process.argv.slice(2);
  const fromDist = args.includes("--from-dist");
  const outFlag = args.indexOf("--out");
  const outDir =
    outFlag >= 0 && args[outFlag + 1] ? args[outFlag + 1]! : "site";

  const officialRepo =
    process.env.GITHUB_REPOSITORY || "llleixx/picloom-extensions";
  const [owner = "llleixx", repoName = "picloom-extensions"] =
    officialRepo.split("/");
  const pagesBaseUrl = (
    process.env.PAGES_BASE_URL ||
    `https://${owner.toLowerCase()}.github.io/${repoName}`
  ).replace(/\/+$/, "");

  const officialIds = await collectOfficialSourceIds();
  const communityRaw = JSON.parse(await readFile("community.json", "utf8"));
  const community = validateCommunityRegistrations(communityRaw, officialIds);

  let previousCatalog: RegistryCatalog | null = null;
  if (!fromDist) {
    try {
      const raw = await fetchBytesBounded(
        `${pagesBaseUrl}/registry.json`,
        2 * 1024 * 1024,
      );
      const parsed = JSON.parse(new TextDecoder().decode(raw));
      if (parsed && parsed.format === 1 && Array.isArray(parsed.packages)) {
        previousCatalog = parsed as RegistryCatalog;
      }
    } catch {
      // Initial deployment or unreachable baseline; build from scratch.
    }
  }

  const { catalog, previews } = await buildRegistryCatalog({
    officialRepo,
    pagesBaseUrl,
    previousCatalog,
    fetchPreviousPreview: async (url) => {
      try {
        return await fetchBytesBounded(url, 2 * 1024 * 1024);
      } catch {
        return null;
      }
    },
    loadOfficialRelease: async () => {
      if (fromDist) {
        const packages: ReleasePackage[] = JSON.parse(
          await readFile("dist/packages.json", "utf8"),
        );
        const checksums = parseChecksums(
          await readFile("dist/SHA256SUMS", "utf8"),
        );
        const files = await readdir("dist");
        const assets: ReleaseAssetInfo[] = [];
        for (const file of files) {
          if (!file.endsWith(".zip")) continue;
          const bytes = await Bun.file(join("dist", file)).bytes();
          assets.push({
            name: file,
            size: bytes.byteLength,
            browser_download_url: `https://github.com/${officialRepo}/releases/latest/download/${encodeURIComponent(file)}`,
          });
        }
        return {
          release: {
            tag_name: "local-dist",
            draft: false,
            prerelease: false,
            published_at: new Date().toISOString(),
            assets,
          },
          packages,
          checksums,
          downloadAsset: async (asset) =>
            new Uint8Array(await readFile(join("dist", asset.name))),
        };
      }

      const releases =
        (await fetchGitHubJson<ReleaseDetail[]>(
          `repos/${officialRepo}/releases?per_page=100`,
        )) ?? [];
      const latestTag = selectPreviousExtensionsRelease(releases);
      if (!latestTag) return null;
      const release = releases.find((r) => r.tag_name === latestTag);
      if (!release) return null;
      const pkgAsset = release.assets.find((a) => a.name === "packages.json");
      const sumAsset = release.assets.find((a) => a.name === "SHA256SUMS");
      if (!pkgAsset || !sumAsset) {
        throw new Error(
          `Release ${latestTag} is missing packages.json or SHA256SUMS`,
        );
      }
      const packages = JSON.parse(
        new TextDecoder().decode(
          await fetchBytesBounded(
            pkgAsset.browser_download_url,
            2 * 1024 * 1024,
          ),
        ),
      ) as ReleasePackage[];
      const checksums = parseChecksums(
        new TextDecoder().decode(
          await fetchBytesBounded(
            sumAsset.browser_download_url,
            2 * 1024 * 1024,
          ),
        ),
      );
      return {
        release,
        packages,
        checksums,
        downloadAsset: (asset) =>
          fetchBytesBounded(asset.browser_download_url, PLUGIN_ZIP_LIMIT),
      };
    },
    community,
    loadCommunityLatestRelease: (repo) =>
      fetchGitHubJson<ReleaseDetail>(`repos/${repo}/releases/latest`),
    downloadUrlBytes: (url, maxBytes) => fetchBytesBounded(url, maxBytes),
  });

  await rm(outDir, { recursive: true, force: true });
  await mkdir(join(outDir, "previews"), { recursive: true });
  await writeFile(join(outDir, ".nojekyll"), "");
  for (const [name, data] of previews) {
    await writeFile(join(outDir, "previews", name), data);
  }
  await writeFile(
    join(outDir, "registry.json"),
    JSON.stringify(catalog, null, 2) + "\n",
  );
  console.log(
    `Built registry with ${catalog.packages.length} packages (${previews.size} theme previews) in ${outDir}/`,
  );
}

if (import.meta.main) {
  await main();
}

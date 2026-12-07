import { describe, expect, test } from "bun:test";
import {
  canReuseReleasePackage,
  formatExtensionReleaseNotes,
  parseChecksums,
  parseGitLog,
  selectPreviousExtensionsRelease,
  type ReleasePackage,
} from "../scripts/release";
import { extensions, readSourceExtension } from "../scripts/workspaces";

describe("extension release notes", () => {
  test("picks the latest published extensions-* release with packages.json", () => {
    expect(
      selectPreviousExtensionsRelease([
        {
          tag_name: "v0.1.1",
          draft: false,
          prerelease: false,
          published_at: "2026-12-01T00:00:00Z",
          assets: [{ name: "packages.json" }],
        },
        {
          tag_name: "extensions-20261024-3",
          draft: false,
          prerelease: false,
          published_at: "2026-10-24T10:00:00Z",
          assets: [{ name: "packages.json" }],
        },
        {
          tag_name: "extensions-20261024-4",
          draft: false,
          prerelease: false,
          published_at: "2026-10-24T12:00:00Z",
          assets: [{ name: "packages.json" }],
        },
        {
          tag_name: "extensions-20261025-5",
          draft: true,
          prerelease: false,
          published_at: "2026-10-25T12:00:00Z",
          assets: [{ name: "packages.json" }],
        },
      ]),
    ).toBe("extensions-20261024-4");
  });

  test("splits updated vs unchanged packages and renders per-package commits", () => {
    const prev: ReleasePackage[] = [
      {
        id: "picloom.openlist",
        version: "1.0.0",
        apiVersion: 1,
        sdk: "0.4.0",
        artifact: "picloom.openlist-1.0.0.zip",
      },
      {
        id: "picloom.horizon",
        version: "1.4.4",
        apiVersion: 1,
        sdk: "0.3.0",
        artifact: "picloom.horizon-1.4.4.zip",
      },
    ];
    const curr: ReleasePackage[] = [
      prev[0]!,
      {
        id: "picloom.horizon",
        version: "1.5.0",
        apiVersion: 1,
        sdk: "0.3.0",
        artifact: "picloom.horizon-1.5.0.zip",
      },
    ];
    const rawLog = [
      "bbbbbbbbbbbbbbbb\x1fdocs(horizon): update readme\x1f",
      "cccccccccccccccc\x1fstyle(horizon): refine card spacing\x1f",
      "aaaaaaaaaaaaaaaa\x1ffeat(horizon): add bottom toolbar\x1f",
    ].join("\0");

    const notes = formatExtensionReleaseNotes({
      repo: "llleixx/picloom-extensions",
      tag: "extensions-20261205-6",
      commit: "9999999999999999999999999999999999999999",
      date: "2026-12-05",
      packages: [
        ...curr,
        {
          id: "picloom.studio",
          version: "1.0.0",
          apiVersion: 1,
          sdk: "0.3.1",
          artifact: "picloom.studio-1.0.0.zip",
        },
      ],
      previousTag: "extensions-20261024-4",
      previousPackages: prev,
      commitsById: { "picloom.horizon": parseGitLog(rawLog) },
    });

    expect(notes).toContain(
      "## [extensions-20261205-6](https://github.com/llleixx/picloom-extensions/compare/extensions-20261024-4...extensions-20261205-6) - 2026-12-05",
    );
    expect(notes).toContain(
      "Commit: [9999999](https://github.com/llleixx/picloom-extensions/commit/9999999999999999999999999999999999999999)",
    );
    expect(notes).toContain(
      "### Added\n\n- **picloom.studio** `1.0.0` (API 1, SDK 0.3.1)",
    );
    expect(notes).toContain(
      "### Changed\n\n- **picloom.horizon** `1.4.4 → 1.5.0` (API 1, SDK 0.3.0)\n  - **Added:** Add bottom toolbar ([aaaaaaa](https://github.com/llleixx/picloom-extensions/commit/aaaaaaaaaaaaaaaa))\n  - **Changed:** Refine card spacing ([ccccccc](https://github.com/llleixx/picloom-extensions/commit/cccccccccccccccc))",
    );
    expect(notes).not.toContain("update readme");
    expect(notes).toContain(
      "### Unchanged (no reinstall needed)\n\n- `picloom.openlist` `1.0.0` (API 1, SDK 0.4.0)",
    );
    expect(notes).toContain(
      "**Full Changelog**: https://github.com/llleixx/picloom-extensions/compare/extensions-20261024-4...extensions-20261205-6",
    );
  });

  test("reuses previous release artifacts only when id, version, sdk and checksum match", async () => {
    const hash = "a".repeat(64);
    const prevPkg: ReleasePackage = {
      id: "picloom.nsfw-moderation-pro",
      version: "1.0.0",
      apiVersion: 1,
      sdk: "0.4.0",
      artifact: "picloom.nsfw-moderation-pro-1.0.0.zip",
    };
    const prevById = new Map([[prevPkg.id, prevPkg]]);
    const sums = parseChecksums(`${hash}  ${prevPkg.artifact}\n`);

    expect(
      canReuseReleasePackage(
        {
          id: "picloom.nsfw-moderation-pro",
          version: "1.0.0",
          sdk: "0.4.0",
          artifact: "picloom.nsfw-moderation-pro-1.0.0.zip",
        },
        prevById,
        sums,
      ),
    ).toEqual({ pkg: prevPkg, sha256: hash });

    expect(
      canReuseReleasePackage(
        {
          id: "picloom.nsfw-moderation-pro",
          version: "1.0.1",
          sdk: "0.4.0",
          artifact: "picloom.nsfw-moderation-pro-1.0.1.zip",
        },
        prevById,
        sums,
      ),
    ).toBeNull();

    expect(
      canReuseReleasePackage(
        {
          id: "picloom.nsfw-moderation-pro",
          version: "1.0.0",
          sdk: "0.5.0",
          artifact: "picloom.nsfw-moderation-pro-1.0.0.zip",
        },
        prevById,
        sums,
      ),
    ).toBeNull();

    expect(
      canReuseReleasePackage(
        {
          id: "picloom.nsfw-moderation-pro",
          version: "1.0.0",
          sdk: "0.4.0",
          artifact: "picloom.nsfw-moderation-pro-1.0.0.zip",
        },
        prevById,
        new Map(),
      ),
    ).toBeNull();

    const sources = await Promise.all(extensions.map(readSourceExtension));
    expect(sources.length).toBe(extensions.length);
    expect(sources.map((s) => s.id)).toContain("picloom.nsfw-moderation-pro");
  });
});

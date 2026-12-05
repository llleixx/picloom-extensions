import { describe, expect, test } from "bun:test";
import {
  formatExtensionReleaseNotes,
  parseGitLog,
  selectPreviousExtensionsRelease,
  type ReleasePackage,
} from "../scripts/release";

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
      packages: curr,
      previousTag: "extensions-20261024-4",
      previousPackages: prev,
      commitsById: { "picloom.horizon": parseGitLog(rawLog) },
    });

    expect(notes).toContain("### Updated");
    expect(notes).toContain(
      "- **picloom.horizon** `1.4.4 → 1.5.0` (API 1, SDK 0.3.0)\n  - add bottom toolbar (`aaaaaaa`)\n  - refine card spacing (`ccccccc`)",
    );
    expect(notes).not.toContain("update readme");
    expect(notes).toContain(
      "### Unchanged (no reinstall needed)\n\n- `picloom.openlist` `1.0.0` (API 1, SDK 0.4.0)",
    );
    expect(notes).toContain(
      "compare/extensions-20261024-4...extensions-20261205-6",
    );
  });
});

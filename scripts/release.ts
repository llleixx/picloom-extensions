import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  extensions,
  readSourceExtension,
  readSourceIdentity,
  readZipEntryJson,
  type SourceExtension,
} from "./workspaces";

export type ReleasePackage = {
  id: string;
  version: string;
  apiVersion: number;
  sdk: string;
  artifact: string;
};

export type ReleasePlanEntry = ReleasePackage & {
  sha256: string;
  reusedFrom?: string;
};

export type CommitRecord = {
  sha: string;
  subject: string;
  body?: string;
};

export type GitHubReleaseSummary = {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  published_at?: string | null;
  created_at?: string | null;
  assets?: Array<{ name: string }>;
};

const commitHeaderPattern = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;
const sha256LinePattern = /^([a-f0-9]{64}) {2}([^\s/]+)$/;

export function selectPreviousExtensionsRelease(
  releases: GitHubReleaseSummary[],
): string | null {
  const candidates = releases.filter(
    (r) =>
      !r.draft &&
      !r.prerelease &&
      r.tag_name.startsWith("extensions-") &&
      Array.isArray(r.assets) &&
      r.assets.some((a) => a.name === "packages.json"),
  );
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const ta = Date.parse(a.published_at || a.created_at || "") || 0;
    const tb = Date.parse(b.published_at || b.created_at || "") || 0;
    return tb - ta;
  });
  return candidates[0]!.tag_name;
}

export function parseChecksums(raw: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of raw.trim().split("\n")) {
    if (!line) continue;
    const match = sha256LinePattern.exec(line);
    if (match) map.set(match[2]!, match[1]!);
  }
  return map;
}

export function canReuseReleasePackage(
  source: Pick<SourceExtension, "id" | "version" | "sdk" | "artifact">,
  prevById: ReadonlyMap<string, ReleasePackage>,
  prevChecksums: ReadonlyMap<string, string>,
): { pkg: ReleasePackage; sha256: string } | null {
  const prev = prevById.get(source.id);
  if (
    !prev ||
    prev.version !== source.version ||
    prev.sdk !== source.sdk ||
    prev.artifact !== source.artifact
  )
    return null;
  const sha256 = prevChecksums.get(prev.artifact);
  if (!sha256) return null;
  return { pkg: prev, sha256 };
}

export function parseGitLog(raw: string): CommitRecord[] {
  if (!raw) return [];
  const commits: CommitRecord[] = [];
  for (const entry of raw.split("\0")) {
    const trimmed = entry.replace(/^\n+/, "");
    if (!trimmed) continue;
    const [sha, subject, body = ""] = trimmed.split("\x1f");
    if (sha?.trim() && subject?.trim()) {
      commits.push({
        sha: sha.trim(),
        subject: subject.trim(),
        body: body.trim(),
      });
    }
  }
  return commits;
}

type ChangelogCategory =
  | "Added"
  | "Changed"
  | "Deprecated"
  | "Removed"
  | "Fixed"
  | "Security";

const categoryOrder: ChangelogCategory[] = [
  "Added",
  "Changed",
  "Deprecated",
  "Removed",
  "Fixed",
  "Security",
];

const internalScopes = new Set([
  "ci",
  "test",
  "tests",
  "docs",
  "release",
  "dev",
  "lint",
  "build",
]);

function capitalizeSummary(text: string): string {
  const trimmed = text.trim();
  return /^[a-z](?![A-Z])/.test(trimmed)
    ? `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}`
    : trimmed;
}

function commitLink(repo: string, sha: string): string {
  return `[${sha.slice(0, 7)}](https://github.com/${repo}/commit/${sha})`;
}

function classifyCommit(
  type: string,
  scope: string | undefined,
  isBreaking: boolean,
): ChangelogCategory | null {
  if (type === "security" || (type === "fix" && scope === "security")) {
    return "Security";
  }
  if (isBreaking) return "Changed";
  if (scope && internalScopes.has(scope)) return null;
  switch (type) {
    case "feat":
      return "Added";
    case "perf":
    case "style":
      return "Changed";
    case "deprecate":
      return "Deprecated";
    case "remove":
      return "Removed";
    case "fix":
      return "Fixed";
    default:
      return null;
  }
}

function summarizePackageCommits(
  repo: string,
  commits: CommitRecord[],
): string[] {
  const buckets = new Map<ChangelogCategory, string[]>(
    categoryOrder.map((c) => [c, []]),
  );
  const breakingItems: string[] = [];

  for (const commit of [...commits].reverse()) {
    const match = commitHeaderPattern.exec(commit.subject);
    const bodyBreaking = /^BREAKING[ -]CHANGE:\s*(.+)$/m.exec(
      commit.body ?? "",
    )?.[1];
    if (!match) {
      if (bodyBreaking) {
        breakingItems.push(
          `  - **Changed (Breaking):** ${capitalizeSummary(commit.subject)} — ${bodyBreaking.trim()} (${commitLink(repo, commit.sha)})`,
        );
      }
      continue;
    }
    const [, type = "", scope, bang, summary = ""] = match;
    const isBreaking = Boolean(bang || bodyBreaking);
    const category = classifyCommit(type, scope, isBreaking);
    if (!category) continue;
    const note =
      bodyBreaking && bodyBreaking.trim() !== summary.trim()
        ? ` — ${bodyBreaking.trim()}`
        : "";
    const label =
      isBreaking && category === "Changed" ? "Changed (Breaking)" : category;
    const line = `  - **${label}:** ${capitalizeSummary(summary)}${note} (${commitLink(repo, commit.sha)})`;
    if (isBreaking && category === "Changed") {
      breakingItems.push(line);
    } else {
      buckets.get(category)!.push(line);
    }
  }
  if (breakingItems.length) {
    buckets.set("Changed", [...breakingItems, ...buckets.get("Changed")!]);
  }
  return categoryOrder.flatMap((c) => buckets.get(c)!);
}

export function formatExtensionReleaseNotes(input: {
  repo: string;
  tag: string;
  commit?: string | null;
  date?: string | null;
  packages: ReleasePackage[];
  previousTag?: string | null;
  previousPackages?: ReleasePackage[] | null;
  commitsById?: Record<string, CommitRecord[]>;
}): string {
  const tagLabel = input.previousTag
    ? `[${input.tag}](https://github.com/${input.repo}/compare/${input.previousTag}...${input.tag})`
    : `[${input.tag}](https://github.com/${input.repo}/releases/tag/${input.tag})`;
  const dateSuffix = input.date ? ` - ${input.date}` : "";
  const commitSuffix = input.commit
    ? ` Commit: ${commitLink(input.repo, input.commit)}`
    : "";

  const sections: string[] = [
    `## ${tagLabel}${dateSuffix}`,
    `Maintained for the latest Picloom.${commitSuffix}`,
  ];

  if (!input.previousPackages) {
    sections.push(
      "### Added\n\n" +
        input.packages
          .map(
            (p) =>
              `- **${p.id}** \`${p.version}\` (API ${p.apiVersion}, SDK ${p.sdk})`,
          )
          .join("\n"),
    );
  } else {
    const prevById = new Map(input.previousPackages.map((p) => [p.id, p]));
    const added: string[] = [];
    const changed: string[] = [];
    const unchanged: string[] = [];

    for (const pkg of input.packages) {
      const prev = prevById.get(pkg.id);
      if (!prev) {
        const header = `- **${pkg.id}** \`${pkg.version}\` (API ${pkg.apiVersion}, SDK ${pkg.sdk})`;
        const commitLines = summarizePackageCommits(
          input.repo,
          input.commitsById?.[pkg.id] ?? [],
        );
        added.push([header, ...commitLines].join("\n"));
      } else if (
        prev.version !== pkg.version ||
        prev.apiVersion !== pkg.apiVersion ||
        prev.sdk !== pkg.sdk
      ) {
        const versionTransition =
          prev.version !== pkg.version
            ? `\`${prev.version} → ${pkg.version}\``
            : `\`${pkg.version}\``;
        const header = `- **${pkg.id}** ${versionTransition} (API ${pkg.apiVersion}, SDK ${pkg.sdk})`;
        const commitLines = summarizePackageCommits(
          input.repo,
          input.commitsById?.[pkg.id] ?? [],
        );
        changed.push([header, ...commitLines].join("\n"));
      } else {
        unchanged.push(
          `- \`${pkg.id}\` \`${pkg.version}\` (API ${pkg.apiVersion}, SDK ${pkg.sdk})`,
        );
      }
    }

    if (added.length) {
      sections.push(`### Added\n\n${added.join("\n")}`);
    }
    if (changed.length) {
      sections.push(`### Changed\n\n${changed.join("\n")}`);
    }
    if (unchanged.length) {
      sections.push(
        `### Unchanged (no reinstall needed)\n\n${unchanged.join("\n")}`,
      );
    }
  }

  sections.push(
    "Provider live tests require separate credentials and are not run by CI.",
  );
  if (input.previousTag) {
    sections.push(
      `**Full Changelog**: https://github.com/${input.repo}/compare/${input.previousTag}...${input.tag}`,
    );
  }
  return `${sections.join("\n\n")}\n`;
}

export async function gh(...args: string[]) {
  const p = Bun.spawn(["gh", ...args], { stdout: "pipe", stderr: "pipe" });
  const [output, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code) throw Error("GitHub operation failed: " + err);
  return output;
}

async function resolveRepo(): Promise<string> {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  return JSON.parse(await gh("repo", "view", "--json", "nameWithOwner"))
    .nameWithOwner;
}

export async function loadPreviousReleaseState(explicitRepo?: string): Promise<{
  repo: string;
  pages: GitHubReleaseSummary[];
  previousTag: string | null;
  previousPackages: ReleasePackage[] | null;
  previousChecksums: Map<string, string>;
}> {
  const repo = explicitRepo ?? (await resolveRepo());
  const pagesRaw = await gh(
    "api",
    "--paginate",
    "--jq",
    ".[]",
    `repos/${repo}/releases?per_page=100`,
  );
  const pages: GitHubReleaseSummary[] = pagesRaw
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const previousTag = selectPreviousExtensionsRelease(pages);
  if (!previousTag) {
    return {
      repo,
      pages,
      previousTag: null,
      previousPackages: null,
      previousChecksums: new Map(),
    };
  }
  const releaseSummary = pages.find((r) => r.tag_name === previousTag);
  const assetNames = new Set(
    (releaseSummary?.assets ?? []).map((a) => a.name),
  );
  const rawPrev = await gh(
    "release",
    "download",
    previousTag,
    "-R",
    repo,
    "--pattern",
    "packages.json",
    "--output",
    "-",
  );
  const parsedPrev = JSON.parse(rawPrev);
  const previousPackages = Array.isArray(parsedPrev)
    ? (parsedPrev as ReleasePackage[])
    : null;
  let previousChecksums = new Map<string, string>();
  if (assetNames.has("SHA256SUMS")) {
    const rawSums = await gh(
      "release",
      "download",
      previousTag,
      "-R",
      repo,
      "--pattern",
      "SHA256SUMS",
      "--output",
      "-",
    );
    previousChecksums = parseChecksums(rawSums);
  }
  if (previousPackages) {
    for (const pkg of previousPackages) {
      if (!assetNames.has(pkg.artifact)) {
        previousChecksums.delete(pkg.artifact);
      }
    }
  }
  return {
    repo,
    pages,
    previousTag,
    previousPackages,
    previousChecksums,
  };
}

async function tryGit(...args: string[]): Promise<string | null> {
  const p = Bun.spawn(["git", ...args], { stdout: "pipe", stderr: "pipe" });
  const [output, code] = await Promise.all([
    new Response(p.stdout).text(),
    p.exited,
  ]);
  return code === 0 ? output : null;
}

async function mapWorkspacesById(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const dir of extensions) {
    const src = await readSourceIdentity(dir);
    map.set(src.id, dir);
  }
  return map;
}

async function printReusePlan() {
  const { previousTag, previousPackages, previousChecksums } =
    await loadPreviousReleaseState();
  if (!previousTag || !previousPackages) {
    console.log("PICLOOM_REUSED_EXTENSIONS=");
    return;
  }
  const prevById = new Map(previousPackages.map((p) => [p.id, p]));
  const reusedIds: string[] = [];
  for (const dir of extensions) {
    const src = await readSourceExtension(dir);
    if (canReuseReleasePackage(src, prevById, previousChecksums)) {
      reusedIds.push(src.id);
    }
  }
  console.log(`PICLOOM_REUSED_EXTENSIONS=${reusedIds.join(",")}`);
}

async function materializeReleasePlan(repo: string) {
  const planFile = Bun.file("dist/release-plan.json");
  if (!(await planFile.exists())) return;
  const plan: ReleasePlanEntry[] = await planFile.json();
  for (const entry of plan) {
    if (!entry.reusedFrom) continue;
    await gh(
      "release",
      "download",
      entry.reusedFrom,
      "-R",
      repo,
      "--pattern",
      entry.artifact,
      "--dir",
      "dist",
      "--clobber",
    );
  }
  const packages: ReleasePackage[] = plan.map(
    ({ id, version, apiVersion, sdk, artifact }) => ({
      id,
      version,
      apiVersion,
      sdk,
      artifact,
    }),
  );
  const sums = plan.map((e) => `${e.sha256}  ${e.artifact}`);
  await writeFile("dist/packages.json", JSON.stringify(packages, null, 2) + "\n");
  await writeFile("dist/SHA256SUMS", sums.join("\n") + "\n");
  await rm("dist/release-plan.json", { force: true });
}

async function main() {
  if (process.argv[2] === "plan") {
    await printReusePlan();
    return;
  }

  const runNumber = process.env.GITHUB_RUN_NUMBER;
  if (!runNumber || !/^[0-9]+$/.test(runNumber))
    throw Error("Missing GitHub Actions run number");
  const isoDate = new Date().toISOString().slice(0, 10);
  const date = isoDate.replaceAll("-", "");
  const tag = `extensions-${date}-${runNumber}`;

  const { repo, pages, previousTag, previousPackages } =
    await loadPreviousReleaseState();
  await materializeReleasePlan(repo);

  const packages: ReleasePackage[] = await Bun.file("dist/packages.json").json();
  const archives = new Set(
    (await readdir("dist")).filter((name) => name.endsWith(".zip")),
  );
  if (
    !Array.isArray(packages) ||
    packages.length !== extensions.length ||
    packages.length !== archives.size ||
    new Set(packages.map((p) => p.id)).size !== packages.length
  )
    throw Error("Package index does not match release archives");
  const checksums = new Set(
    (await readFile("dist/SHA256SUMS", "utf8")).trimEnd().split("\n"),
  );
  for (const pkg of packages) {
    if (
      !archives.delete(pkg.artifact) ||
      pkg.artifact !== `${pkg.id}-${pkg.version}.zip`
    )
      throw Error("Invalid indexed archive: " + pkg.artifact);
    const bytes = await readFile("dist/" + pkg.artifact);
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (!checksums.delete(hash + "  " + pkg.artifact))
      throw Error("Checksum mismatch: " + pkg.artifact);
    const manifest = readZipEntryJson(bytes, "plugin.json", "theme.json");
    if (
      manifest.id !== pkg.id ||
      manifest.version !== pkg.version ||
      manifest.apiVersion !== pkg.apiVersion ||
      !pkg.sdk
    )
      throw Error("Package metadata mismatch: " + pkg.artifact);
  }
  if (checksums.size) throw Error("Unexpected release checksums");

  if (pages.some((r) => r.tag_name === tag))
    throw Error("Release already exists");
  const tagsRaw = await gh(
    "api",
    "--paginate",
    "--jq",
    ".[]",
    `repos/${repo}/tags?per_page=100`,
  );
  const tags = tagsRaw
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  if (tags.some((t: any) => t.name === tag)) throw Error("Tag already exists");

  const commit = (
    await gh(
      "api",
      `repos/${repo}/commits/${process.env.GITHUB_SHA ?? "HEAD"}`,
      "--jq",
      ".sha",
    )
  ).trim();

  const commitsById: Record<string, CommitRecord[]> = {};
  if (previousTag) {
    const hasPrevCommit = await tryGit(
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/tags/${previousTag}^{commit}`,
    );
    if (hasPrevCommit) {
      const workspaceById = await mapWorkspacesById();
      for (const pkg of packages) {
        const dir = workspaceById.get(pkg.id);
        if (!dir) continue;
        const rawLog = await tryGit(
          "log",
          "-z",
          "--no-merges",
          "--format=%H%x1f%s%x1f%b",
          `${previousTag}..${commit}`,
          "--",
          dir,
        );
        if (rawLog !== null) commitsById[pkg.id] = parseGitLog(rawLog);
      }
    }
  }

  const notes = formatExtensionReleaseNotes({
    repo,
    tag,
    commit,
    date: isoDate,
    packages,
    previousTag,
    previousPackages,
    commitsById,
  });
  await writeFile("dist/RELEASE.md", notes);

  await gh(
    "release",
    "create",
    tag,
    "--target",
    commit,
    "--title",
    tag,
    "--notes-file",
    "dist/RELEASE.md",
    ...packages.map((p) => "dist/" + p.artifact),
    "dist/SHA256SUMS",
    "dist/packages.json",
  );
  console.log("Release published");
}

if (import.meta.main) {
  await main();
}

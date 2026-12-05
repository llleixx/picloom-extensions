import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { extensions, readZipEntryJson } from "./workspaces";

export type ReleasePackage = {
  id: string;
  version: string;
  apiVersion: number;
  sdk: string;
  artifact: string;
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

function summarizePackageCommits(commits: CommitRecord[]): string[] {
  const bullets: string[] = [];
  for (const commit of [...commits].reverse()) {
    const match = commitHeaderPattern.exec(commit.subject);
    const bodyBreaking = /^BREAKING[ -]CHANGE:\s*(.+)$/m.exec(
      commit.body ?? "",
    )?.[1];
    if (!match) {
      if (bodyBreaking) {
        bullets.push(
          `  - **Breaking:** ${commit.subject} — ${bodyBreaking.trim()} (\`${commit.sha.slice(0, 7)}\`)`,
        );
      }
      continue;
    }
    const [, type, , bang, summary] = match;
    const isBreaking = Boolean(bang || bodyBreaking);
    if (!isBreaking && type !== "feat" && type !== "fix" && type !== "perf" && type !== "style")
      continue;
    const note =
      bodyBreaking && bodyBreaking.trim() !== summary!.trim()
        ? ` — ${bodyBreaking.trim()}`
        : "";
    const prefix = isBreaking ? "**Breaking:** " : "";
    bullets.push(
      `  - ${prefix}${summary!.trim()}${note} (\`${commit.sha.slice(0, 7)}\`)`,
    );
  }
  return bullets;
}

export function formatExtensionReleaseNotes(input: {
  repo: string;
  tag: string;
  packages: ReleasePackage[];
  previousTag?: string | null;
  previousPackages?: ReleasePackage[] | null;
  commitsById?: Record<string, CommitRecord[]>;
}): string {
  const sections: string[] = [
    "Maintained for the latest Picloom. CI runs independent type checks, unit tests and builds.",
  ];

  if (!input.previousPackages) {
    sections.push(
      "### Packages\n\n" +
        input.packages
          .map(
            (p) =>
              `- **${p.id}** \`${p.version}\` (API ${p.apiVersion}, SDK ${p.sdk})`,
          )
          .join("\n"),
    );
  } else {
    const prevById = new Map(input.previousPackages.map((p) => [p.id, p]));
    const updated: string[] = [];
    const unchanged: string[] = [];

    for (const pkg of input.packages) {
      const prev = prevById.get(pkg.id);
      const changed =
        !prev ||
        prev.version !== pkg.version ||
        prev.apiVersion !== pkg.apiVersion ||
        prev.sdk !== pkg.sdk;
      if (changed) {
        const versionTransition = !prev
          ? `\`${pkg.version}\` (new)`
          : prev.version !== pkg.version
            ? `\`${prev.version} → ${pkg.version}\``
            : `\`${pkg.version}\``;
        const header = `- **${pkg.id}** ${versionTransition} (API ${pkg.apiVersion}, SDK ${pkg.sdk})`;
        const commitLines = summarizePackageCommits(
          input.commitsById?.[pkg.id] ?? [],
        );
        updated.push([header, ...commitLines].join("\n"));
      } else {
        unchanged.push(
          `- \`${pkg.id}\` \`${pkg.version}\` (API ${pkg.apiVersion}, SDK ${pkg.sdk})`,
        );
      }
    }

    if (updated.length) {
      sections.push(`### Updated\n\n${updated.join("\n")}`);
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

async function gh(...args: string[]) {
  const p = Bun.spawn(["gh", ...args], { stdout: "pipe", stderr: "pipe" });
  const [output, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code) throw Error("GitHub operation failed: " + err);
  return output;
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
    const entry = Bun.file(`${dir}/src/index.ts`);
    if (!(await entry.exists())) continue;
    const text = await entry.text();
    const match = /\bid:\s*["']([^"']+)["']/.exec(text);
    if (match?.[1]) map.set(match[1], dir);
  }
  return map;
}

async function main() {
  const runNumber = process.env.GITHUB_RUN_NUMBER;
  if (!runNumber || !/^[0-9]+$/.test(runNumber))
    throw Error("Missing GitHub Actions run number");
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const tag = `extensions-${date}-${runNumber}`;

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

  const repo = JSON.parse(
    await gh("repo", "view", "--json", "nameWithOwner"),
  ).nameWithOwner;
  const pages: GitHubReleaseSummary[] = JSON.parse(
    await gh(
      "api",
      "--paginate",
      "--slurp",
      `repos/${repo}/releases?per_page=100`,
    ),
  ).flat();
  if (pages.some((r) => r.tag_name === tag))
    throw Error("Release already exists");
  const tags = JSON.parse(
    await gh("api", "--paginate", "--slurp", `repos/${repo}/tags?per_page=100`),
  ).flat();
  if (tags.some((t: any) => t.name === tag)) throw Error("Tag already exists");

  const commit = (
    await gh(
      "api",
      `repos/${repo}/commits/${process.env.GITHUB_SHA ?? "HEAD"}`,
      "--jq",
      ".sha",
    )
  ).trim();

  const previousTag = selectPreviousExtensionsRelease(pages);
  let previousPackages: ReleasePackage[] | null = null;
  const commitsById: Record<string, CommitRecord[]> = {};

  if (previousTag) {
    const rawPrev = await gh(
      "release",
      "download",
      previousTag,
      "--pattern",
      "packages.json",
      "--output",
      "-",
    );
    const parsedPrev = JSON.parse(rawPrev);
    if (Array.isArray(parsedPrev)) previousPackages = parsedPrev;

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

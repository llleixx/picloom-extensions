import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { extensions, readZipEntryJson } from "./workspaces";

const runNumber = process.env.GITHUB_RUN_NUMBER;
if (!runNumber || !/^[0-9]+$/.test(runNumber))
  throw Error("Missing GitHub Actions run number");
const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
const tag = `extensions-${date}-${runNumber}`;
async function gh(...args: string[]) {
  const p = Bun.spawn(["gh", ...args], { stdout: "pipe", stderr: "pipe" });
  const output = await new Response(p.stdout).text();
  if (await p.exited)
    throw Error(
      "GitHub operation failed: " + (await new Response(p.stderr).text()),
    );
  return output;
}
type ReleasePackage = {
  id: string;
  version: string;
  apiVersion: number;
  sdk: string;
  artifact: string;
};
const packages: ReleasePackage[] = await Bun.file("dist/packages.json").json();
const archives = new Set((await readdir("dist")).filter((name) => name.endsWith(".zip")));
if (
  !Array.isArray(packages) ||
  packages.length !== extensions.length ||
  packages.length !== archives.size ||
  new Set(packages.map((p) => p.id)).size !== packages.length
)
  throw Error("Package index does not match release archives");
const checksums = new Set((await readFile("dist/SHA256SUMS", "utf8")).trimEnd().split("\n"));
for (const pkg of packages) {
  if (!archives.delete(pkg.artifact) || pkg.artifact !== `${pkg.id}-${pkg.version}.zip`)
    throw Error("Invalid indexed archive: " + pkg.artifact);
  const bytes = await readFile("dist/" + pkg.artifact);
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (!checksums.delete(hash + "  " + pkg.artifact))
    throw Error("Checksum mismatch: " + pkg.artifact);
  const manifest = readZipEntryJson(bytes, "plugin.json", "theme.json");
  if (manifest.id !== pkg.id || manifest.version !== pkg.version ||
      manifest.apiVersion !== pkg.apiVersion || !pkg.sdk)
    throw Error("Package metadata mismatch: " + pkg.artifact);
}
if (checksums.size) throw Error("Unexpected release checksums");

const repo = JSON.parse(
  await gh("repo", "view", "--json", "nameWithOwner"),
).nameWithOwner;
const pages = JSON.parse(
  await gh(
    "api",
    "--paginate",
    "--slurp",
    `repos/${repo}/releases?per_page=100`,
  ),
).flat();
if (pages.some((r: any) => r.tag_name === tag))
  throw Error("Release already exists");
const tags = JSON.parse(
  await gh("api", "--paginate", "--slurp", `repos/${repo}/tags?per_page=100`),
).flat();
if (tags.some((t: any) => t.name === tag)) throw Error("Tag already exists");
const notes =
  "Maintained for the latest Picloom. CI runs independent type checks, unit tests and builds.\n\n" +
  packages
    .map(
      (p) => `- ${p.id} ${p.version}: API ${p.apiVersion}, SDK ${p.sdk}`,
    )
    .join("\n") +
  "\n\nProvider live tests require separate credentials and are not run by CI.\n";
await writeFile("dist/RELEASE.md", notes);
const commit = (
  await gh(
    "api",
    `repos/${repo}/commits/${process.env.GITHUB_SHA ?? "HEAD"}`,
    "--jq",
    ".sha",
  )
).trim();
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

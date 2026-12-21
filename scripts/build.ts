import { mkdir, copyFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  extensions as available,
  readBuiltManifest,
  readSourceExtension,
} from "./workspaces";
import {
  canReuseReleasePackage,
  loadPreviousReleaseState,
  type ReleasePackage,
  type ReleasePlanEntry,
} from "./release";

const args = process.argv.slice(2);
const reuseRelease = args.includes("--reuse-release");
const positional = args.filter((arg) => arg !== "--reuse-release");
const selected = positional.length ? positional : available;
if (
  !selected.length ||
  new Set(selected).size !== selected.length ||
  selected.some((p) => !available.includes(p))
)
  throw Error("Select unique extension paths: " + available.join(", "));

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

let previousTag: string | null = null;
let prevById = new Map<string, ReleasePackage>();
let prevChecksums = new Map<string, string>();
if (reuseRelease) {
  const prev = await loadPreviousReleaseState();
  previousTag = prev.previousTag;
  if (prev.previousPackages) {
    prevById = new Map(prev.previousPackages.map((p) => [p.id, p]));
  }
  prevChecksums = prev.previousChecksums;
}

const sums: string[] = [];
const packages: ReleasePackage[] = [];
const plan: ReleasePlanEntry[] = [];

for (const path of selected) {
  const source = await readSourceExtension(path);
  if (reuseRelease && previousTag) {
    const reused = canReuseReleasePackage(source, prevById, prevChecksums);
    if (reused) {
      console.log(`Reusing ${source.artifact} from ${previousTag}`);
      plan.push({
        ...reused.pkg,
        sha256: reused.sha256,
        reusedFrom: previousTag,
      });
      continue;
    }
  }

  const result = Bun.spawn(["bun", "run", "build"], {
    cwd: path,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (await result.exited) throw Error("Build failed: " + path);
  const { artifact: name, manifest } = await readBuiltManifest(path);
  await copyFile(`${path}/dist/${name}`, `dist/${name}`);
  const sha256 = createHash("sha256")
    .update(await Bun.file(`dist/${name}`).bytes())
    .digest("hex");
  const entry: ReleasePackage = {
    id: manifest.id,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    sdk: source.sdk,
    artifact: name,
  };
  sums.push(`${sha256}  ${name}`);
  packages.push(entry);
  plan.push({ ...entry, sha256 });
}

if (reuseRelease) {
  await Bun.write(
    "dist/release-plan.json",
    JSON.stringify(plan, null, 2) + "\n",
  );
} else {
  await Bun.write("dist/SHA256SUMS", sums.join("\n") + "\n");
  await Bun.write(
    "dist/packages.json",
    JSON.stringify(packages, null, 2) + "\n",
  );
}

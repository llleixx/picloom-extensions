import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { strict as assert } from "node:assert";
import { settings } from "../tests/helpers";
import plugin from "../src/index";

const { manifest } = plugin;
const root = fileURLToPath(new URL("../", import.meta.url));
const bytes = await Bun.file(
  join(root, "dist", `${manifest.id}-${manifest.version}.zip`),
).bytes();
const entries = unzipSync(bytes);
const packagedManifest = JSON.parse(new TextDecoder().decode(entries["plugin.json"]));
assert.deepEqual(packagedManifest.workers, ["workers/classifier.js"]);
const expectedEntries = [
  ...(await Bun.file(join(root, "LICENSE")).exists() ? ["LICENSE"] : []),
  "THIRD_PARTY_NOTICES",
  "index.js",
  "licenses/Apache-2.0.txt",
  "licenses/tfjs-layers-LICENSE",
  "plugin.json",
  "workers/classifier.js",
].sort();
assert.deepEqual(Object.keys(entries).sort(), expectedEntries);
const noticesText = new TextDecoder().decode(entries["THIRD_PARTY_NOTICES"]!);
assert(noticesText.includes("Permission is hereby granted"));
assert(noticesText.includes("Apache License"));

const directory = await mkdtemp(join(tmpdir(), "picloom-nsfw-package-"));
try {
  for (const [name, data] of Object.entries(entries)) {
    const target = join(directory, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }
  const sharpUrl = pathToFileURL(
    createRequire(import.meta.url).resolve("sharp"),
  ).href;
  // Run outside the repository: only the host's Sharp and package worker loader are supplied.
  await writeFile(
    join(directory, "verify.ts"),
    `
import { strict as assert } from "node:assert";
import sharp from ${JSON.stringify(sharpUrl)};
import definition from "./index.js";
const tensorCounts = [];
const NativeWorker = globalThis.Worker;
globalThis.Worker = class extends NativeWorker {
  constructor(url, options) {
    super(url, options);
    this.addEventListener("message", ({data}) => {
      if (data.type === "result") tensorCounts.push(data.tensorCount);
    });
  }
};
globalThis.fetch = () => { throw Error("Network disabled by package verification"); };
const config = ${JSON.stringify(settings)};
const png = await sharp({create:{width:40,height:20,channels:3,background:"#808080"}}).png().toBuffer();
const file = {
  metadata:{mimeType:"image/png",byteSize:png.length,width:40,height:20},
  async openRead(){return new Blob([png]).stream();},
  async readBytes(){return new Uint8Array(png);},
};
const input = {
  operationId:"verification:step",
  record:{id:"file",createdAt:1,origin:{kind:"upload",userId:null},ownerId:null,organization:{tags:[],collections:[]}},
  url:"/image.png",
  publicPath:"/image.png",
  currentDisposition:"pass",
  previousResults:[],
  limits:{maxDimension:20000,maxPixels:40000000},
  async writeOutput(){throw new Error("Unexpected image replacement");},
  file,
};
const context = {signal:new AbortController().signal,requestId:"verification",data:{get(){},set(){}},log(){},organization:{}};
const services = {
  images:{sharp},
  package:{
    async resolveAsset(){throw new Error("Unexpected asset");},
    async readAsset(){throw new Error("Unexpected asset");},
    async openAsset(){throw new Error("Unexpected asset");},
    createWorker(rel){return new Worker(new URL("./" + rel, import.meta.url).href);},
  },
  log(){},
  async readSecrets(){return Object.freeze({});},
};
const runtime = await definition.module.stages.post_save.createInstance({id:"verification",config,services});
let ticks=0;
const timer=setInterval(()=>ticks++,10);
const elapsed=[];
const rss=[];
try {
  for(let i=0;i<12;i++) {
    const start=performance.now();
    const result=await runtime.process(input,context);
    elapsed.push(Math.round(performance.now()-start));
    rss.push(Math.round(process.memoryUsage().rss/1024**2));
    assert.equal(result.status,"pass");
    assert.equal(result.details.sampledFrames,1);
  }
  assert.equal(tensorCounts.length,12);
  assert.equal(new Set(tensorCounts).size,1,"Tensors leaked between calls");
  assert(ticks>20,"Main thread stalled during inference");
  console.log(JSON.stringify({firstCallMs:elapsed[0],warmCallMs:elapsed.slice(1),rssMiB:rss,tensorCounts,mainThreadTicks:ticks}));
} finally { clearInterval(timer); await runtime.dispose(); }
// A new runtime must load its own usable model after disposal.
const next=await definition.module.stages.post_save.createInstance({id:"replacement",config,services});
try {assert.equal((await next.process(input,context)).status,"pass");} finally {await next.dispose();}
`,
  );
  const child = Bun.spawn(
    [process.execPath, "--no-install", join(directory, "verify.ts")],
    {
      cwd: directory,
      env: { ...process.env, NODE_PATH: "" },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  assert.equal(await child.exited, 0, "Standalone package verification failed");
  console.log(
    JSON.stringify({
      zipMiB: bytes.length / 1024 ** 2,
      expandedMiB:
        Object.values(entries).reduce((sum, value) => sum + value.length, 0) /
        1024 ** 2,
    }),
  );

  if (process.env.PICLOOM_SOURCE_DIR) {
    // The host fixture always creates a temporary database and storage directory.
    process.env.TEST_FIXTURE_POSTGRES_URL = "";
    const { fixture } = await import(
      pathToFileURL(resolve(process.env.PICLOOM_SOURCE_DIR, "tests/helpers.ts"))
        .href
    );
    const host = await fixture();
    try {
      const form = new FormData();
      form.set("file", new File([bytes], "nsfw.zip"));
      const inspection = await host.request(
        "/api/plugins/inspect",
        "POST",
        form,
      );
      assert.equal(inspection.status, 200, await inspection.clone().text());
      const installed = await host.request("/api/plugins/install", "POST", {
        ticket: (await inspection.json()).ticket,
        confirmTrusted: true,
      });
      assert.equal(installed.status, 201, await installed.clone().text());
      assert.equal((await installed.json()).status, "loaded");
      for (const [name, config, status] of [
        ["pass", settings, "ready"],
        ["block", { ...settings, threshold: 0.0000001 }, "blocked"],
        [
          "delete",
          { ...settings, threshold: 0.0000001, blockAction: "delete" },
          "deleted",
        ],
      ] as const) {
        const chain = await host.app.configuration.savePipeline({
          name: "NSFW package " + name,
          kind: "post_save",
          steps: [{ pluginId: manifest.id, version: manifest.version, config }],
        });
        const profile = await host.app.configuration.profileEditor(
          host.profileId,
        );
        await host.app.configuration.saveProfileEditor(
          {
            ...profile,
            expectedVersion: profile.configVersion,
            postSavePipelineId: chain.id,
          },
          profile.id,
        );
        const response = await host.upload();
        assert.equal(response.status, 201, await response.clone().text());
        const uploaded = await response.json();
        await host.app.files.sweep();
        const record = await host.app.db.read((r: any) => r.file(uploaded.id));
        const tasks = await host.app.db.read((r: any) => r.tasks(uploaded.id));
        if (status === "deleted") {
          assert.equal(record, null);
          assert.deepEqual(tasks, []);
        } else {
          assert.equal(record.status, status);
          assert.equal(
            tasks.find((task: any) => task.kind === "action").status,
            "success",
          );
        }
      }
      console.log(
        "Isolated host installation and pass/block/delete pipelines passed",
      );
    } finally {
      await host.close();
    }
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}

import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { PluginError, type PostSaveProcessInput } from "@picloom/plugin-sdk";
import {
  createMemoryFile,
  createTestContext,
  createTestFileContext,
  createTestOutputStore,
  createTestServices,
} from "@picloom/plugin-sdk/testing";
import plugin, { DEFAULT_PROMPT } from "../src";

const stage = plugin.module.stages.post_save;
const config = {
  endpoint: "http://localhost:11434/v1/chat/completions",
  model: "vision-test",
  language: "zh-CN",
  maxTags: 3,
  assignCollection: true,
  prompt: DEFAULT_PROMPT,
  timeoutMs: 30000,
};
const { sharp } = createTestServices().images;
const png = await sharp({
  create: { width: 40, height: 20, channels: 4, background: "transparent" },
})
  .png()
  .toBuffer();

function runtime(options: Partial<typeof config> = {}, apiKey?: string) {
  return stage.createInstance({
    id: "vision-test",
    config: { ...config, ...options },
    services: createTestServices({ secrets: { apiKey } }),
  });
}

function input(bytes: Uint8Array = png): PostSaveProcessInput {
  return {
    operationId: "task:step",
    record: createTestFileContext(),
    url: "https://example.test/photo",
    publicPath: "/photo",
    currentDisposition: "pass",
    previousResults: [],
    file: createMemoryFile(bytes),
    limits: { maxDimension: 20000, maxPixels: 40_000_000 },
    writeOutput: createTestOutputStore().writeOutput,
  };
}

function completion(
  content: string | readonly { type?: string; text?: string }[],
) {
  return Response.json({ choices: [{ message: { content } }] });
}

const mockFetch = () =>
  spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected fetch"));
let fetcher: ReturnType<typeof mockFetch>;
beforeEach(() => {
  fetcher = mockFetch();
});
afterEach(() => {
  mock.restore();
});

function requestImage(body: BodyInit | null | undefined) {
  const payload = JSON.parse(String(body));
  const part = payload.messages[0].content.find(
    (item: { type: string }) => item.type === "image_url",
  );
  expect(part.image_url.url).toMatch(/^data:image\/jpeg;base64,/);
  return sharp(Buffer.from(part.image_url.url.split(",")[1], "base64"));
}

test("validates endpoint URLs and keeps credentials out of issues", async () => {
  const validate = stage.validateConfig!;
  expect(await validate(config)).toEqual([]);
  expect(
    await validate({ ...config, endpoint: "https://example.test/chat" }),
  ).toEqual([]);
  for (const endpoint of [
    "file:///photo",
    "https://user:secret@example.test/chat",
    "https://example.test/%73ecret",
  ]) {
    const issues = await validate({ ...config, endpoint, apiKey: "secret" });
    expect(issues).toEqual([
      { path: "/endpoint", message: expect.any(String) },
    ]);
    expect(JSON.stringify(issues)).not.toContain("secret");
  }
});

test("prompts with owner names, merges normalized tags and matches an existing collection", async () => {
  const ctx = createTestContext();
  const oldTag = await ctx.organization.ensureTag({ name: "Cloud" });
  await ctx.organization.ensureTag({ name: "Wallpaper" });
  const album = await ctx.organization.ensureCollection({ name: "Café" });
  const listTags = spyOn(ctx.organization, "listTags");
  const listCollections = spyOn(ctx.organization, "listCollections");
  const ensureCollection = spyOn(ctx.organization, "ensureCollection");
  const upload = input();
  const record = createTestFileContext({
    organization: { tags: [oldTag], collections: [] },
  });
  const astralTag = "🌿".repeat(24);
  const content = JSON.stringify({
    tags: [
      42,
      astralTag + "🌿",
      "\u0000 ",
      "###",
      " # Cloud ",
      " ###Ca\u0000fe\u0301 ",
      "CAFÉ",
      astralTag,
      "extra",
    ],
    collection: "  CA\u0007FE\u0301  ",
  });
  fetcher.mockResolvedValue(
    completion("Summary {image}:\n```json\n" + content + "\n```\nDone."),
  );
  const result = await (await runtime()).process({ ...upload, record }, ctx);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toBe(config.endpoint);
  expect(init).toMatchObject({
    method: "POST",
    redirect: "error",
    signal: expect.any(AbortSignal),
  });
  const headers = new Headers(init?.headers);
  expect(headers.has("authorization")).toBe(false);
  expect(headers.get("content-type")).toBe("application/json");
  const payload = JSON.parse(String(init?.body));
  expect(payload).toMatchObject({
    model: config.model,
    temperature: 0.2,
    response_format: { type: "json_object" },
  });
  const prompt = payload.messages[0].content.find(
    (item: { type: string }) => item.type === "text",
  ).text;
  expect(listTags).toHaveBeenCalledWith({ limit: 100 });
  expect(listCollections).toHaveBeenCalledWith({ limit: 100 });
  expect(ensureCollection).not.toHaveBeenCalled();
  expect(
    plugin.manifest.stages.post_save.configSchema.properties?.prompt?.default,
  ).toBe(DEFAULT_PROMPT);
  expect(prompt).toBe(
    DEFAULT_PROMPT.replace("{language}", "Chinese (China) (zh-CN)")
      .replace("{maxTags}", "3")
      .replace("{existingTags}", '["Cloud","Wallpaper"]')
      .replace("{existingCollections}", '["Café"]'),
  );
  expect(result).toEqual({
    status: "pass",
    organization: {
      tagIds: [oldTag.id, "tag-3", "tag-4"],
      collectionIds: [album.id],
    },
    details: {
      model: config.model,
      tags: ["Cloud", "Café", astralTag],
      collection: album.name,
    },
  });
  const preview = requestImage(init?.body);
  expect(await preview.metadata()).toMatchObject({
    format: "jpeg",
    width: 40,
    height: 20,
    hasAlpha: false,
  });
  expect([...(await preview.raw().toBuffer()).subarray(0, 3)]).toEqual([
    255, 255, 255,
  ]);
});

test.each([
  {
    scenario: "assignment disabled",
    enabled: false,
    hasAlbum: true,
    assigned: false,
    suggestion: "Trips",
  },
  {
    scenario: "image already in a collection",
    enabled: true,
    hasAlbum: true,
    assigned: true,
    suggestion: "Trips",
  },
  {
    scenario: "owner has no collections",
    enabled: true,
    hasAlbum: false,
    assigned: false,
    suggestion: "Trips",
  },
  {
    scenario: "unknown name",
    enabled: true,
    hasAlbum: true,
    assigned: false,
    suggestion: "Unlisted",
  },
  {
    scenario: "null suggestion",
    enabled: true,
    hasAlbum: true,
    assigned: false,
    suggestion: null,
  },
])(
  "adds only tags when $scenario",
  async ({ enabled, hasAlbum, assigned, suggestion }) => {
    const ctx = createTestContext();
    if (hasAlbum) await ctx.organization.ensureCollection({ name: "Trips" });
    const collections = assigned
      ? [await ctx.organization.ensureCollection({ name: "Family" })]
      : [];
    const record = createTestFileContext({
      organization: { tags: [], collections },
    });
    const list = spyOn(ctx.organization, "listCollections");
    const ensure = spyOn(ctx.organization, "ensureCollection");
    fetcher.mockResolvedValue(
      completion(JSON.stringify({ tags: ["Cat"], collection: suggestion })),
    );
    const processor = await runtime({ assignCollection: enabled }, "test-key");
    const result = await processor.process({ ...input(), record }, ctx);
    const init = fetcher.mock.calls[0]![1]!;
    const prompt = JSON.parse(String(init.body)).messages[0].content[0].text;
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer test-key",
    );
    expect(list).toHaveBeenCalledTimes(enabled && !assigned ? 1 : 0);
    expect(prompt).toContain(
      "Reuse matching terms from [] instead of inventing synonyms.",
    );
    const candidates = enabled && !assigned && hasAlbum ? ["Trips"] : [];
    expect(prompt).toContain(
      `matching name from ${JSON.stringify(candidates)}, or null`,
    );
    expect(ensure).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: "pass",
      organization: { tagIds: ["tag-1"] },
      details: { model: config.model, tags: ["Cat"] },
    });
  },
);

test("sends a literal custom prompt and matches returned collections when placeholders are omitted", async () => {
  const ctx = createTestContext();
  const album = await ctx.organization.ensureCollection({ name: "动物" });
  const listTags = spyOn(ctx.organization, "listTags");
  const listCollections = spyOn(ctx.organization, "listCollections");
  const prompt = "  描述图片中的动物。\n请返回含标签数组的对象。  ";
  fetcher.mockResolvedValue(
    completion('结果：{"tags":["猫"],"collection":"动物"}'),
  );
  const result = await (await runtime({ prompt })).process(input(), ctx);
  const body = JSON.parse(String(fetcher.mock.calls[0]![1]?.body));
  expect(body.messages).toEqual([
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: expect.any(String) } },
      ],
    },
  ]);
  expect(body).not.toHaveProperty("response_format");
  expect(listTags).not.toHaveBeenCalled();
  expect(listCollections).toHaveBeenCalledWith({ limit: 100 });
  expect(result.organization?.collectionIds).toEqual([album.id]);
  expect(result.details).toEqual({
    model: config.model,
    tags: ["猫"],
    collection: "动物",
  });
});

test("expands repeated placeholders once and checks the rendered prompt for JSON", async () => {
  const ctx = createTestContext();
  await ctx.organization.ensureTag({ name: "{maxTags}" });
  await ctx.organization.ensureCollection({ name: "JsOn {language}" });
  const prompt =
    "{existingTags} {existingCollections} {maxTags} {existingTags} {unknown}";
  fetcher.mockResolvedValue(completion('{"tags":[]}'));
  await (await runtime({ prompt })).process(input(), ctx);
  const body = JSON.parse(String(fetcher.mock.calls[0]![1]?.body));
  expect(body.messages[0].content[0].text).toBe(
    '["{maxTags}"] ["JsOn {language}"] 3 ["{maxTags}"] {unknown}',
  );
  expect(body.response_format).toEqual({ type: "json_object" });
});

test.each([
  ["en-US", "American English (en-US)"],
  ["Plain English", "Plain English"],
])("formats the prompt language %s", async (language, expected) => {
  fetcher.mockResolvedValue(completion('{"tags":[]}'));
  await (await runtime({ language })).process(input(), createTestContext());
  const body = JSON.parse(String(fetcher.mock.calls[0]![1]?.body));
  expect(body.messages[0].content[0].text).toContain(
    `search tags in ${expected} that a user`,
  );
});

test.each([
  ["prose", 'Suggested tags: {"tags":["Sky"]} (done)'],
  [
    "unusable fence followed by valid JSON",
    '```not JSON``` Result: {"tags":["Sky"]}',
  ],
  [
    "text blocks",
    [
      { type: "text", text: 'Result: {"ta' },
      { type: "image" },
      { text: 'gs":["Sky"]}.' },
    ],
  ],
] as const)("extracts tags from %s", async (_, content) => {
  fetcher.mockResolvedValue(completion(content));
  const result = await (await runtime()).process(input(), createTestContext());
  expect(result.details?.tags).toEqual(["Sky"]);
});

test("extracts final tags after a think block containing draft JSON", async () => {
  const content =
    '<think>Consider {"tags":["draft"]}</think>\n{"tags":["Cat"],"collection":null}';
  fetcher.mockResolvedValue(completion(content));
  const result = await (await runtime()).process(input(), createTestContext());
  expect(result.details?.tags).toEqual(["Cat"]);
});

test("caps image tags at 100 and omits repeated updates", async () => {
  const ctx = createTestContext();
  const items = Array.from({ length: 99 }, (_, i) => ({
    id: String(i),
    name: String(i),
  }));
  const record = createTestFileContext({
    organization: { tags: items, collections: [] },
  });
  const content = JSON.stringify({ tags: ["One", "Two"] });
  fetcher
    .mockResolvedValueOnce(completion(content))
    .mockResolvedValueOnce(completion(content));
  const processor = await runtime();
  const result = await processor.process({ ...input(), record }, ctx);
  expect(result.organization).toEqual({
    tagIds: [...items.map((item) => item.id), "tag-1"],
  });
  const tags = (await ctx.organization.listTags()).items;
  const full = createTestFileContext({
    organization: { tags: [...items, ...tags], collections: [] },
  });
  expect(
    (await processor.process({ ...input(), record: full }, ctx)).organization,
  ).toBeUndefined();

  const existing = createTestFileContext({
    organization: { tags, collections: [] },
  });
  fetcher.mockResolvedValue(completion('{"tags":["One"]}'));
  expect(
    (await processor.process({ ...input(), record: existing }, ctx))
      .organization,
  ).toBeUndefined();
});

test("sends only the first frame of an oversized animation as a proportionally resized JPEG", async () => {
  const frames = await Promise.all(
    ["#ff0000", "#0000ff"].map((background) =>
      sharp({ create: { width: 1536, height: 768, channels: 3, background } })
        .png()
        .toBuffer(),
    ),
  );
  const gif = await sharp(frames, { join: { animated: true } })
    .gif()
    .toBuffer();
  expect((await sharp(gif).metadata()).pages).toBe(2);
  fetcher.mockResolvedValue(completion('{"tags":[]}'));
  await (await runtime()).process(input(gif), createTestContext());
  const preview = requestImage(fetcher.mock.calls[0]![1]?.body);
  expect(await preview.metadata()).toMatchObject({
    format: "jpeg",
    width: 1024,
    height: 512,
  });
  const pixel = await preview.raw().toBuffer();
  expect(pixel[0]).toBeGreaterThan(250);
  expect(pixel[2]).toBeLessThan(5);
});

test("applies the stored orientation before sending the preview", async () => {
  const rotated = await sharp(png)
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  fetcher.mockResolvedValue(completion('{"tags":[]}'));
  await (await runtime()).process(input(rotated), createTestContext());
  expect(
    await requestImage(fetcher.mock.calls[0]![1]?.body).metadata(),
  ).toMatchObject({ width: 20, height: 40 });
});

test.each([
  ["block", "owner"],
  ["delete", "owner"],
  ["pass", null],
] as const)(
  "skips %s disposition with owner %s before reading or organizing",
  async (currentDisposition, ownerId) => {
    const upload = input();
    const read = spyOn(upload.file, "readBytes");
    const ctx = createTestContext(undefined, ownerId);
    const listTags = spyOn(ctx.organization, "listTags");
    const listCollections = spyOn(ctx.organization, "listCollections");
    const tag = spyOn(ctx.organization, "ensureTag");
    const collection = spyOn(ctx.organization, "ensureCollection");
    const result = await (
      await runtime()
    ).process(
      {
        ...upload,
        currentDisposition,
        record: createTestFileContext({ ownerId }),
      },
      ctx,
    );
    expect(result).toEqual({ status: "pass" });
    for (const operation of [
      read,
      listTags,
      listCollections,
      tag,
      collection,
      fetcher,
    ])
      expect(operation).not.toHaveBeenCalled();
  },
);

test("passes an undecodable file without contacting the endpoint", async () => {
  const result = await (
    await runtime()
  ).process(input(Buffer.from("%PDF-1.7")), createTestContext());
  expect(result).toEqual({ status: "pass" });
  expect(fetcher).not.toHaveBeenCalled();
});

test("propagates cancellation before a skip and during preview generation", async () => {
  const processor = await runtime();
  const controller = new AbortController();
  const ctx = createTestContext(controller.signal);
  const upload = input(Buffer.from("bad image"));
  const read = spyOn(upload.file, "readBytes").mockImplementation(async () => {
    controller.abort();
    return Buffer.from("bad image");
  });
  await expect(processor.process(upload, ctx)).rejects.toBe(
    controller.signal.reason,
  );
  await expect(
    processor.process({ ...upload, currentDisposition: "block" }, ctx),
  ).rejects.toBe(controller.signal.reason);
  expect(read).toHaveBeenCalledTimes(1);
  expect(fetcher).not.toHaveBeenCalled();
});

test("propagates file read failures before attempting to decode", async () => {
  const upload = input();
  const failure = new PluginError("IO", "File read failed");
  spyOn(upload.file, "readBytes").mockRejectedValue(failure);
  await expect(
    (await runtime()).process(upload, createTestContext()),
  ).rejects.toBe(failure);
  expect(fetcher).not.toHaveBeenCalled();
});

test("preserves caller cancellation while receiving the response", async () => {
  const controller = new AbortController();
  const response = new Response();
  spyOn(response, "text").mockImplementation(async () => {
    controller.abort();
    throw new TypeError("Body stream closed");
  });
  fetcher.mockResolvedValue(response);
  const result = (await runtime()).process(
    input(),
    createTestContext(controller.signal),
  );
  await expect(result).rejects.toThrow("aborted");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test.each([
  [401, "ACCESS_DENIED", false],
  [403, "ACCESS_DENIED", false],
  [429, "RATE_LIMITED", true],
  [503, "SERVICE", true],
  [400, "INVALID_INPUT", false],
] as const)(
  "maps HTTP %i and discards provider error text",
  async (status, code, retryable) => {
    const apiKey = "example-secret-token";
    fetcher.mockResolvedValue(
      new Response(apiKey, { status, statusText: apiKey }),
    );
    const result = (await runtime({}, apiKey)).process(
      input(),
      createTestContext(),
    );
    await expect(result).rejects.toBeInstanceOf(PluginError);
    await expect(result).rejects.toMatchObject({ code, retryable });
    await expect(result).rejects.not.toThrow(apiKey);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

test.each([
  ["invalid envelope JSON", () => new Response("bad")],
  ["missing content", () => Response.json({ choices: [] })],
  ["invalid model JSON", () => completion("bad")],
  ["missing tags", () => completion('{"collection":"Travel"}')],
  ["invalid wrapped tags", () => completion('Text ```json {"tags":null} ```')],
  ["missing text blocks", () => completion([{ type: "image" }])],
  ["echoed credential", () => completion('{"tags":["secret-token"]}')],
] as const)("rejects %s as invalid data", async (_, response) => {
  fetcher.mockResolvedValue(response());
  const result = (await runtime({}, "secret-token")).process(
    input(),
    createTestContext(),
  );
  await expect(result).rejects.toMatchObject({
    code: "INVALID_DATA",
    retryable: false,
  });
  await expect(result).rejects.not.toThrow("secret-token");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("accepts a configured model name containing the API key", async () => {
  const ctx = createTestContext();
  await ctx.organization.ensureCollection({ name: "Sky" });
  const processor = await runtime({ model: "test-vision" }, "test");
  fetcher.mockResolvedValue(
    completion('{"tags":["Cloud"],"collection":"Sky"}'),
  );
  const result = await processor.process(input(), ctx);
  expect(result).toEqual({
    status: "pass",
    organization: { tagIds: ["tag-1"], collectionIds: ["col-1"] },
    details: { model: "test-vision", tags: ["Cloud"], collection: "Sky" },
  });
});

test("maps transport errors without exposing the key", async () => {
  fetcher.mockRejectedValue(new TypeError("network failure: secret-token"));
  const result = (await runtime({}, "secret-token")).process(
    input(),
    createTestContext(),
  );
  await expect(result).rejects.toMatchObject({
    code: "NETWORK",
    retryable: true,
  });
  await expect(result).rejects.not.toThrow("secret-token");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("maps the request deadline to a retryable network error", async () => {
  fetcher.mockImplementation(
    ((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init!.signal!;
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
      })) as typeof fetch,
  );
  const result = (await runtime({ timeoutMs: 1000 })).process(
    input(),
    createTestContext(),
  );
  await expect(result).rejects.toMatchObject({
    code: "NETWORK",
    retryable: true,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("manual tagging only exposes organization parameters and isolates each run", async () => {
  const { manual } = plugin.manifest.stages.post_save;
  expect(manual).toMatchObject({
    kind: "organize",
    direct: false,
    external: true,
  });
  expect(Object.keys(manual?.paramsSchema?.properties ?? {}).sort()).toEqual([
    "assignCollection",
    "language",
    "maxTags",
  ]);
  const ctx = createTestContext();
  const album = await ctx.organization.ensureCollection({ name: "Sports" });
  const endpoint = await runtime(
    { language: "en-US", maxTags: 2, assignCollection: true },
    "key",
  );
  const content = JSON.stringify({
    tags: ["Wave", "Sea"],
    collection: "Sports",
  });
  fetcher
    .mockResolvedValueOnce(completion(content))
    .mockResolvedValueOnce(completion(content));
  const first = await endpoint.process(
    {
      ...input(),
      manual: {
        params: { language: "fr", maxTags: 1, assignCollection: false },
      },
    },
    ctx,
  );
  expect(first.details).toEqual({ model: config.model, tags: ["Wave"] });
  expect(first.organization?.collectionIds).toBeUndefined();
  const original = await endpoint.process(input(), ctx);
  expect(original.details).toEqual({
    model: config.model,
    tags: ["Wave", "Sea"],
    collection: album.name,
  });
  expect(original.organization?.collectionIds).toEqual([album.id]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  const [manualPrompt, automaticPrompt] = fetcher.mock.calls.map(
    ([url, init]) => {
      expect(url).toBe(config.endpoint);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer key",
      );
      return JSON.parse(String(init?.body)).messages[0].content[0].text;
    },
  );
  expect(manualPrompt).toContain("up to 1 search tags in French (fr)");
  expect(automaticPrompt).toContain(
    "up to 2 search tags in American English (en-US)",
  );
});

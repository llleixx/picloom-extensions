import { expect, test } from "bun:test";
import { PluginError, type FileInput } from "@picloom/plugin-sdk";
import { image, services } from "../../../tests/services";
import { createRuntime, frameIndices } from "../src/runtime";
import {
  IMAGE_SIZE,
  cumulativeScore,
  type Classifier,
} from "../src/classifier";
import { context, file, input, safeScores, settings } from "./helpers";

test("cumulative risk levels (high, medium+, low+) and block/delete dispositions", async () => {
  const source = input(file(await image()));
  let scores = safeScores();
  const classifier: Classifier = {
    async classify() {
      return scores;
    },
    dispose() {},
  };
  const highOnly = createRuntime(settings, services({}), classifier);
  const mediumPlus = createRuntime(
    { ...settings, minLevel: "medium" },
    services({}),
    classifier,
  );
  const lowPlusDelete = createRuntime(
    { ...settings, minLevel: "low", blockAction: "delete" },
    services({}),
    classifier,
  );

  // Split across medium (0.3) and high (0.3): high=0.3 < 0.5, medium+=0.6 >= 0.5.
  scores = { neutral: 0.3, low: 0.1, medium: 0.3, high: 0.3 };
  expect((await highOnly.process(source, context())).status).toBe("pass");
  const mediumResult = await mediumPlus.process(source, context());
  expect(mediumResult.status).toBe("block");
  expect(mediumResult.details?.score).toBeCloseTo(0.6, 5);

  // Split across low (0.25), medium (0.2), high (0.1): medium+=0.3 < 0.5, low+=0.55 >= 0.5.
  scores = { neutral: 0.45, low: 0.25, medium: 0.2, high: 0.1 };
  expect((await mediumPlus.process(source, context())).status).toBe("pass");
  expect((await lowPlusDelete.process(source, context())).status).toBe(
    "delete",
  );

  scores = { neutral: 0.4, low: 0.05, medium: 0.05, high: 0.5 };
  expect((await highOnly.process(source, context())).status).toBe("block");

  // Existing decisions are accumulated by the host, never replaced.
  scores = safeScores();
  expect(
    (
      await highOnly.process(
        { ...source, currentDisposition: "delete" },
        context(),
      )
    ).status,
  ).toBe("pass");

  expect(
    cumulativeScore({ neutral: 0.1, low: 0.2, medium: 0.3, high: 0.4 }, "high"),
  ).toBeCloseTo(0.4, 5);
  expect(
    cumulativeScore(
      { neutral: 0.1, low: 0.2, medium: 0.3, high: 0.4 },
      "medium",
    ),
  ).toBeCloseTo(0.7, 5);
  expect(
    cumulativeScore({ neutral: 0.1, low: 0.2, medium: 0.3, high: 0.4 }, "low"),
  ).toBeCloseTo(0.9, 5);

  await highOnly.dispose?.();
  await mediumPlus.dispose?.();
  await lowPlusDelete.dispose?.();
});

test("GIF and animated WebP sample non-first frames and aggregate risk maxima", async () => {
  const sharp = services({}).images.sharp;
  for (const format of ["gif", "webp"] as const) {
    const frames = Buffer.concat(
      Array.from({ length: 21 }, (_, index) =>
        Buffer.from(
          Array.from({ length: 16 * 16 }, () => [index * 10, 0, 0]).flat(),
        ),
      ),
    );
    const raw = sharp(frames, {
      raw: { width: 16, height: 16 * 21, channels: 3, pageHeight: 16 },
    });
    const bytes = await (
      format === "gif" ? raw.gif() : raw.webp({ lossless: true })
    ).toBuffer();
    const observed: number[] = [];
    const runtime = createRuntime(
      { ...settings, minLevel: "medium" },
      services({}),
      {
        async classify(pixels) {
          expect(pixels.length).toBe(IMAGE_SIZE * IMAGE_SIZE * 3);
          observed.push(pixels[0]!);
          return observed.length === 3
            ? { neutral: 0.05, low: 0.05, medium: 0.35, high: 0.55 }
            : safeScores();
        },
        dispose() {},
      },
    );
    const result = await runtime.process(input(file(bytes)), context());
    expect(observed).toEqual([0, 50, 100, 150, 200]);
    expect(result.status).toBe("block");
    expect(result.details).toMatchObject({
      model: "Freepik/nsfw_image_detector",
      minLevel: "medium",
      totalFrames: 21,
      sampledFrames: 5,
      matched: true,
      scores: { neutral: 0.97, low: 0.05, medium: 0.35, high: 0.55 },
    });
    expect(result.details?.score).toBeCloseTo(0.9, 5);
    await runtime.dispose?.();
  }
  expect(frameIndices(1, 5)).toEqual([0]);
  expect(frameIndices(3, 5)).toEqual([0, 1, 2]);
  expect(frameIndices(21, 1)).toEqual([0]);
});

test("static images become letterboxed RGB on white without changing the source", async () => {
  const sharp = services({}).images.sharp;
  const bytes = await sharp({
    create: { width: 30, height: 10, channels: 4, background: "transparent" },
  })
    .png()
    .toBuffer();
  const copy = Buffer.from(bytes);
  const runtime = createRuntime(settings, services({}), {
    async classify(pixels) {
      expect(pixels.length).toBe(IMAGE_SIZE * IMAGE_SIZE * 3);
      expect(pixels.every((byte) => byte === 255)).toBe(true);
      return safeScores();
    },
    dispose() {},
  });
  expect(
    (await runtime.process(input(file(bytes)), context())).details,
  ).toMatchObject({ totalFrames: 1, sampledFrames: 1 });
  expect(bytes).toEqual(copy);
  await runtime.dispose?.();
});

test("oversize metadata and actual bytes, corrupt images and storage errors fail without passing", async () => {
  let called = false;
  const runtime = createRuntime(
    { ...settings, maxContentMiB: 1 },
    services({}),
    {
      async classify() {
        called = true;
        return safeScores();
      },
      dispose() {},
    },
  );
  const oversized = file(new Uint8Array(1024 ** 2 + 1));
  await expect(
    runtime.process(input(oversized), context()),
  ).rejects.toMatchObject({ code: "RESOURCE_LIMIT", retryable: false });
  const unknownSize = {
    ...oversized,
    metadata: { ...oversized.metadata, byteSize: null },
  };
  await expect(
    runtime.process(input(unknownSize), context()),
  ).rejects.toMatchObject({ code: "RESOURCE_LIMIT", retryable: false });
  await expect(
    runtime.process(
      input(file(new TextEncoder().encode("not an image"))),
      context(),
    ),
  ).rejects.toMatchObject({ code: "INVALID_DATA", retryable: false });
  const pixelBounded = await image();
  await expect(
    runtime.process(
      {
        ...input(file(pixelBounded)),
        limits: { maxDimension: 20000, maxPixels: 799 },
      },
      context(),
    ),
  ).rejects.toMatchObject({ code: "INVALID_DATA", retryable: false });
  const failure = new PluginError("NETWORK", "Test storage failure", {
    retryable: true,
  });
  await expect(
    runtime.process(
      input({
        ...file(new Uint8Array()),
        async openRead() {
          throw failure;
        },
      }),
      context(),
    ),
  ).rejects.toBe(failure);
  expect(called).toBe(false);
  expect(
    (
      await runtime.process(
        {
          ...input(file(pixelBounded)),
          limits: { maxDimension: 20000, maxPixels: 800 },
        },
        context(),
      )
    ).status,
  ).toBe("pass");
  await runtime.dispose?.();
});

test("queued cancellation does not read files; active cancellation releases the next execution", async () => {
  const started = Promise.withResolvers<void>();
  let calls = 0,
    disposed = 0,
    queuedReads = 0;
  const runtime = createRuntime(settings, services({}), {
    async classify(_pixels, signal) {
      if (++calls > 1) return safeScores();
      started.resolve();
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    },
    dispose() {
      disposed++;
    },
  });
  const source = input(file(await image()));
  const active = new AbortController();
  const first = runtime.process(source, context(active.signal));
  const firstRejected = first.catch((error) => error);
  await started.promise;
  const queued = new AbortController();
  const unread: FileInput = {
    ...source.file,
    async openRead() {
      queuedReads++;
      return source.file.openRead();
    },
  };
  const second = runtime.process(input(unread), context(queued.signal));
  const secondRejected = second.catch((error) => error);
  queued.abort("queued cancelled");
  expect(await secondRejected).toBe("queued cancelled");
  active.abort("active cancelled");
  expect(await firstRejected).toBe("active cancelled");
  expect(queuedReads).toBe(0);
  expect(disposed).toBe(1);
  expect((await runtime.process(source, context())).status).toBe("pass");
  await runtime.dispose?.();
});

test("timeout is nonretryable; disposal cancels a pending read and releases its stream", async () => {
  let cancelled = 0;
  const pendingFile: FileInput = {
    metadata: file(new Uint8Array()).metadata,
    async openRead() {
      return new ReadableStream({
        cancel() {
          cancelled++;
        },
      });
    },
    async readBytes() {
      throw Error("unexpected");
    },
  };
  const classifier: Classifier = {
    async classify() {
      throw Error("unexpected");
    },
    dispose() {},
  };
  const timeout = createRuntime(
    { ...settings, timeoutMs: 20 },
    services({}),
    classifier,
  );
  await expect(
    timeout.process(input(pendingFile), context()),
  ).rejects.toMatchObject({
    code: "FAILED",
    retryable: false,
    message: "NSFW moderation timed out",
  });
  expect(cancelled).toBe(1);
  const runtime = createRuntime(settings, services({}), classifier);
  const execution = runtime.process(input(pendingFile), context());
  const rejected = execution.catch((error) => error);
  await Bun.sleep(5);
  await runtime.dispose?.();
  expect(await rejected).toBeInstanceOf(DOMException);
  expect(cancelled).toBe(2);
  await timeout.dispose?.();
});

import { test, expect } from "bun:test";
import sharp from "sharp";
import { createMemoryFile } from "@picloom/plugin-sdk/testing";
import { services, image, pipelineData } from "../../../tests/services";
import definition from "../src";

const enabled = process.env.TENCENT_LIVE === "1";
(enabled ? test : test.skip)(
  "real Tencent Cloud moderation accepts an image and returns a summary",
  async () => {
    const secretId = process.env.TENCENT_SECRET_ID;
    const secretKey = process.env.TENCENT_SECRET_KEY;
    const bizType = process.env.TENCENT_BIZ_TYPE;
    if (!secretId || !secretKey || !bizType)
      throw new Error(
        "Set TENCENT_SECRET_ID, TENCENT_SECRET_KEY and TENCENT_BIZ_TYPE",
      );
    await image();
    try {
      const config = {
        submissionMode: "content",
        maxContentMiB: 5,
        blockAction: "block",
        timeoutMs: 30000,
        interval: 5,
        maxFrames: 5,
        bizType,
        region: process.env.TENCENT_REGION ?? "ap-guangzhou",
      } as const;
      const runtime = await definition.module.stages.post_save.createInstance({
        id: "test",
        config,
        services: services({ secretId, secretKey }),
      });
      try {
        const png = await sharp({
          create: { width: 256, height: 256, channels: 3, background: "green" },
        })
          .png()
          .toBuffer();
        const result = await runtime.process(
          {
            operationId: "live-test",
            record: {
              id: crypto.randomUUID(),
              createdAt: 1,
              origin: { kind: "upload" as const, userId: null },
              ownerId: null,
              organization: { tags: [], collections: [] },
            },
            url: "http://localhost/unused",
            publicPath: "/unused",
            currentDisposition: "pass" as const,
            previousResults: [],
            limits: { maxDimension: 20000, maxPixels: 40000000 },
            async writeOutput() {
              throw new Error("Unexpected image replacement");
            },
            file: createMemoryFile(png, {
              mimeType: "image/png",
              byteSize: png.length,
              width: 256,
              height: 256,
            }),
          },
          {
            signal: new AbortController().signal,
            requestId: "live-test",
            data: pipelineData(),
            organization: {
              async listTags() {
                return { items: [], total: 0 };
              },
              async listCollections() {
                return { items: [], total: 0 };
              },
              async ensureTag() {
                throw Error("Unexpected create");
              },
              async ensureCollection() {
                throw Error("Unexpected create");
              },
            },
            log() {},
          },
        );
        expect(["pass", "block", "delete"]).toContain(result.status);
        expect(typeof result.details?.requestId).toBe("string");
        expect(["Pass", "Review", "Block"]).toContain(
          String(result.details?.suggestion),
        );
      } finally {
        await runtime.dispose?.();
      }
    } finally {
    }
  },
  60000,
);

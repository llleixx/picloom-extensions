import { test, expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { createMemoryFile } from "@picloom/plugin-sdk/testing";
import type { Locator } from "@picloom/plugin-sdk";
import { services as makeServices } from "../../../tests/services";
import { openListStorage } from "../src/index";

test.skipIf(process.env.OPENLIST_LIVE !== "1")(
  "OpenList real endpoint upload/read/delete smoke",
  async () => {
    const endpoint = process.env.OPENLIST_ENDPOINT;
    const root = process.env.OPENLIST_ROOT;
    const token = process.env.OPENLIST_TOKEN;
    if (!endpoint || !root || !token)
      throw new Error(
        "OPENLIST_ENDPOINT, OPENLIST_ROOT and OPENLIST_TOKEN are required",
      );
    const config = { endpoint, root, redirect: true, timeoutMs: 30000 };
    expect(
      await openListStorage.module.validateConfig!({ ...config, token }),
    ).toEqual([]);
    const runtime = await openListStorage.module.createInstance({
      id: "openlist-live",
      config,
      services: makeServices({ token }),
    });
    const fileId = randomUUID();
    const storageKey = fileId + ".svg";
    const bytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>',
    );
    const context = {
      signal: AbortSignal.timeout(60000),
      requestId: fileId,
      log() {},
    };
    let locator: Locator = null;
    try {
      const result = await runtime.write(
        {
          operationId: fileId,
          fileId,
          storageKey,
          file: createMemoryFile(bytes, {
            byteSize: bytes.length,
            mimeType: "image/svg+xml",
            width: 1,
            height: 1,
          }),
        },
        context,
      );
      locator = result.locator ?? null;
      expect(locator).not.toBeNull();
      const auto = await runtime.read(
        { storageKey, locator, mode: "auto" },
        context,
      );
      expect(auto.type).toBe("redirect");
      const content = await runtime.read(
        { storageKey, locator, mode: "stream" },
        context,
      );
      expect(content.type).toBe("stream");
      if (content.type === "stream")
        expect(
          new Uint8Array(await new Response(content.stream).arrayBuffer()),
        ).toEqual(bytes);
    } finally {
      // This only targets this test's randomly generated object.
      const cleanup = { ...context, signal: AbortSignal.timeout(60000) };
      if (locator !== null) {
        await runtime.delete(
          { operationId: fileId, storageKey, locator },
          cleanup,
        );
        await runtime.delete(
          { operationId: fileId, storageKey, locator },
          cleanup,
        );
      }
      await runtime.dispose?.();
    }
  },
  180000,
);

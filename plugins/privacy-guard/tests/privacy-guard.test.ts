import { describe, expect, mock, test } from "bun:test";
import { PluginError } from "@picloom/plugin-sdk";
import {
  createMemoryFile,
  createTestContext,
  createTestOutputStore,
  createTestRecord,
  createTestServices,
} from "@picloom/plugin-sdk/testing";
import QRCode from "qrcode";
import sharp from "sharp";
import plugin from "../src/index";

const stage = plugin.module.stages.upload;
type Config = Parameters<typeof stage.createInstance>[0]["config"];
const defaults: Config = {
  exifAction: "strip",
  blockQrCode: true,
  allowedQrDomains: [],
};
const gpsReject = {
  status: "reject",
  reason: "Image contains GPS location metadata",
} as const;
const qrReject = {
  status: "reject",
  reason: "Image contains a disallowed QR code",
} as const;

async function upload(
  bytes: Buffer,
  config: Partial<Config> = {},
  signal?: AbortSignal,
) {
  const runtime = await stage.createInstance({
    id: "test",
    services: createTestServices(),
    config: { ...defaults, ...config },
  });
  const file = createMemoryFile(bytes);
  const readBytes = mock(file.readBytes);
  const store = createTestOutputStore(signal);
  const writeOutput = mock(store.writeOutput);
  const result = await runtime.process(
    {
      file: { ...file, readBytes },
      limits: { maxPixels: 4_000_000, maxDimension: 4000 },
      params: {},
      record: createTestRecord(),
      writeOutput,
    },
    createTestContext(signal),
  );
  if (result.status !== "replace") expect(writeOutput).not.toHaveBeenCalled();
  const output =
    result.status === "replace" ? store.readOutput(result.output) : undefined;
  return { result, output, readBytes };
}

function photo() {
  return sharp({
    create: { width: 36, height: 20, channels: 3, background: "#557733" },
  });
}

function gpsPhoto() {
  return photo()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 12/1 15/1" },
    });
}

// A JPEG APP1 segment with a big-endian TIFF and one GPSVersionID entry.
// Sharp normally writes little-endian EXIF, so supply this segment explicitly.
async function jpegWithTiff(tiff: Buffer) {
  const jpeg = await photo().jpeg().toBuffer();
  const app1 = Buffer.from("ffe10000457869660000", "hex");
  app1.writeUInt16BE(tiff.length + 8, 2);
  return Buffer.concat([jpeg.subarray(0, 2), app1, tiff, jpeg.subarray(2)]);
}

const bigEndianGps = Buffer.from(
  [
    "4d4d002a00000008", // TIFF header and IFD0 offset
    "000188250004000000010000001a", // GPSInfoIFDPointer, LONG, count 1
    "00000000", // No next IFD
    "0001000000010000000402030000", // GPSVersionID = 2.3.0.0
    "00000000",
  ].join(""),
  "hex",
);

describe("EXIF", () => {
  for (const format of ["jpeg", "png"] as const) {
    test(`strips EXIF from ${format}, bakes orientation and retains the ICC profile`, async () => {
      const original = await gpsPhoto().toFormat(format).toBuffer();
      const before = await sharp(original).metadata();
      expect(before.orientation).toBe(6);
      expect(before.icc).toBeDefined();
      const { result, output } = await upload(original);
      expect(result.status).toBe("replace");
      const after = await sharp(output).metadata();
      expect(after.format).toBe(format);
      expect([after.width, after.height]).toEqual([
        before.height,
        before.width,
      ]);
      expect(after.exif).toBeUndefined();
      expect(after.orientation).toBeUndefined();
      expect(after.icc).toEqual(before.icc);
    });
  }

  for (const format of ["jpeg", "webp", "png"] as const) {
    test(`rejects GPS in ${format} EXIF`, async () => {
      const original = await gpsPhoto().toFormat(format).toBuffer();
      const { exif } = await sharp(original).metadata();
      expect(exif?.subarray(0, format === "png" ? 2 : 8).toString()).toBe(
        format === "png" ? "II" : "Exif\0\0II",
      );
      expect((await upload(original, { exifAction: "reject" })).result).toEqual(
        gpsReject,
      );
    });
  }

  test("rejects a big-endian GPS pointer", async () => {
    const original = await jpegWithTiff(bigEndianGps);
    expect((await sharp(original).metadata()).exif?.subarray(6)).toEqual(
      bigEndianGps,
    );
    expect((await upload(original, { exifAction: "reject" })).result).toEqual(
      gpsReject,
    );
  });

  test("bounds-checks IFD0 and the GPS pointer", async () => {
    for (const [offset, value] of [
      [4, 0xffffffff],
      [18, 0],
      [18, 0xffffffff],
    ] as const) {
      const tiff = Buffer.from(bigEndianGps);
      tiff.writeUInt32BE(value, offset);
      const original = await jpegWithTiff(tiff);
      expect(
        (await upload(original, { exifAction: "reject" })).result.status,
      ).toBe("pass");
    }
    const truncated = await jpegWithTiff(bigEndianGps.subarray(0, 16));
    expect(
      (await upload(truncated, { exifAction: "reject" })).result.status,
    ).toBe("pass");
  });

  test("passes a clean image in strip mode and non-GPS EXIF in reject mode", async () => {
    expect((await upload(await photo().png().toBuffer())).result.status).toBe(
      "pass",
    );
    const original = await photo()
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect(
      (await upload(original, { exifAction: "reject" })).result.status,
    ).toBe("pass");
  });

  test("off leaves GPS EXIF in place with QR scanning enabled", async () => {
    const original = await gpsPhoto().jpeg().toBuffer();
    expect((await upload(original, { exifAction: "off" })).result.status).toBe(
      "pass",
    );
  });

  test("strip returns unsupported for an animated WebP with orientation 6", async () => {
    const frameBytes = 36 * 20 * 3;
    const frames = Buffer.concat([
      Buffer.alloc(frameBytes),
      Buffer.alloc(frameBytes, 255),
    ]);
    const original = await sharp(frames, {
      raw: { width: 36, height: 40, channels: 3, pageHeight: 20 },
    })
      .withMetadata({ orientation: 6 })
      .webp()
      .toBuffer();
    expect(await sharp(original).metadata()).toMatchObject({
      pages: 2,
      orientation: 6,
    });
    expect((await upload(original)).result).toEqual({
      status: "unsupported",
      reason: "Rotated multi-page images cannot be stripped safely",
    });
  });

  test("strips AV1 HEIF using the AVIF encoder", async () => {
    const original = await gpsPhoto().avif().toBuffer();
    const { result, output } = await upload(original);
    expect(result.status).toBe("replace");
    const after = await sharp(output).metadata();
    expect(after.compression).toBe("av1");
    expect(after.exif).toBeUndefined();
  });
});

function qrPng(content: string, transparent = false) {
  return QRCode.toBuffer(content, {
    width: 220,
    color: {
      dark: "#000000ff",
      light: transparent ? "#00000000" : "#ffffffff",
    },
  });
}

describe("QR codes", () => {
  for (const transparent of [false, true]) {
    test(`blocks decoded QR on a ${transparent ? "transparent" : "white"} background`, async () => {
      expect(
        (await upload(await qrPng("https://example.com", transparent))).result,
      ).toEqual(qrReject);
    });
  }

  for (const [content, expected] of [
    ["https://example.com/a?q=1", "pass"],
    ["http://img.Example.com:8080/a", "pass"],
    ["https://example.com.evil.com", "reject"],
    ["https://badexample.com", "reject"],
    ["https://user:pass@example.com", "reject"],
    ["javascript:alert(1)", "reject"],
    ["weixin://example.com", "reject"],
    ["plain text", "reject"],
  ] as const) {
    test(`checks QR payload ${content}`, async () => {
      const { result } = await upload(await qrPng(content), {
        allowedQrDomains: ["*.EXAMPLE.com"],
      });
      expect(result).toEqual(
        expected === "pass" ? { status: "pass" } : qrReject,
      );
    });
  }

  test("passes a QR image when scanning is disabled", async () => {
    const { result } = await upload(await qrPng("plain text"), {
      blockQrCode: false,
    });
    expect(result.status).toBe("pass");
  });

  test("only scans frame one and preserves both frames when stripping WebP", async () => {
    const qr = await sharp(await qrPng("plain text"))
      .removeAlpha()
      .raw()
      .toBuffer();
    const blank = Buffer.alloc(qr.length, 255);
    const makeWebp = (frames: Buffer[]) =>
      sharp(Buffer.concat(frames), {
        raw: { width: 220, height: 440, channels: 3, pageHeight: 220 },
      })
        .withExif({ IFD0: { Artist: "Test" } })
        .webp({ lossless: true, delay: [80, 200], loop: 3 })
        .toBuffer();

    expect((await upload(await makeWebp([qr, blank]))).result).toEqual(
      qrReject,
    );
    const { result, output } = await upload(await makeWebp([blank, qr]));
    expect(result.status).toBe("replace");
    const after = await sharp(output, { animated: true }).metadata();
    expect(after.format).toBe("webp");
    expect(after.exif).toBeUndefined();
    expect(after.pages).toBe(2);
    expect(after.delay).toEqual([80, 200]);
    expect(after.loop).toBe(3);
    const second = await sharp(output, { page: 1 }).png().toBuffer();
    expect((await upload(second)).result).toEqual(qrReject);
  });
});

test("reports invalid hostname entries by index even when QR scanning is disabled", async () => {
  const invalid = [
    "https://example.com",
    "example.com/path",
    "example.com?q",
    "user@example.com",
    "example .com",
    "example.com:80",
    "-example.com",
    "example..com",
    "*.*.example.com",
    "a".repeat(64) + ".com",
    Array(5).fill("a".repeat(55)).join("."),
  ];
  const allowedQrDomains = ["example.com", "*.sub.Example.com", ...invalid];
  const errors = await stage.validateConfig!({
    ...defaults,
    blockQrCode: false,
    allowedQrDomains,
  });
  expect(errors.map((issue) => issue.path)).toEqual(
    invalid.map((_, i) => "/allowedQrDomains/" + (i + 2)),
  );
});

test("invalid bytes are unsupported, and disabling both checks skips the read", async () => {
  const invalid = Buffer.from("invalid image");
  expect((await upload(invalid)).result).toEqual({
    status: "unsupported",
    reason: "Unsupported image format",
  });
  const { result, readBytes } = await upload(invalid, {
    exifAction: "off",
    blockQrCode: false,
  });
  expect(result.status).toBe("pass");
  expect(readBytes).not.toHaveBeenCalled();
});

test("QR scanning and EXIF stripping report INVALID_DATA for a truncated JPEG scan", async () => {
  const original = await gpsPhoto().jpeg().toBuffer();
  // Keep the start-of-scan header but discard the encoded pixels.
  const scan = original.indexOf(Buffer.from([0xff, 0xda]));
  expect(scan).toBeGreaterThan(0);
  const truncated = original.subarray(
    0,
    scan + 2 + original.readUInt16BE(scan + 2),
  );
  expect((await sharp(truncated).metadata()).exif).toBeDefined();

  for (const blockQrCode of [true, false]) {
    const result = upload(truncated, { blockQrCode });
    await expect(result).rejects.toBeInstanceOf(PluginError);
    await expect(result).rejects.toMatchObject({
      code: "INVALID_DATA",
      message: "Image cannot be decoded",
      cause: expect.any(Error),
    });
  }
});

test("aborting takes precedence over the disabled-checks fast path", async () => {
  const reason = new Error("Upload cancelled");
  await expect(
    upload(
      Buffer.alloc(0),
      { exifAction: "off", blockQrCode: false },
      AbortSignal.abort(reason),
    ),
  ).rejects.toBe(reason);
});

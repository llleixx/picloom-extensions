import {
  definePlugin,
  isPluginError,
  PluginError,
  withAbortSignal,
} from "@picloom/plugin-sdk";
import jsQR from "jsqr";
import type { Sharp } from "sharp";

const exifHeader = Buffer.from("Exif\0\0");

async function readImageBuffer<T>(
  image: Sharp,
  signal: AbortSignal,
  operation: () => Promise<T>,
) {
  try {
    return await withAbortSignal(image, signal, operation);
  } catch (error) {
    signal.throwIfAborted();
    if (isPluginError(error)) throw error;
    throw new PluginError("INVALID_DATA", "Image cannot be decoded", {
      cause: error,
    });
  }
}

function hasGpsExif(exif?: Buffer): boolean {
  if (!exif) return false;
  // All TIFF offsets are relative to the byte order marker, including in APP1.
  const tiff = exif.subarray(0, 6).equals(exifHeader) ? exif.subarray(6) : exif;
  if (tiff.length < 8) return false;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const byteOrder = view.getUint16(0);
  const littleEndian = byteOrder === 0x4949;
  if (!littleEndian && byteOrder !== 0x4d4d) return false;
  if (view.getUint16(2, littleEndian) !== 42) return false;

  const ifd = view.getUint32(4, littleEndian);
  if (ifd < 8 || ifd + 2 > tiff.length) return false;
  const count = view.getUint16(ifd, littleEndian);
  const end = ifd + 2 + count * 12;
  if (end > tiff.length) return false;

  for (let entry = ifd + 2; entry < end; entry += 12) {
    if (view.getUint16(entry, littleEndian) !== 0x8825) continue;
    // GPSInfoIFDPointer is a single LONG pointing at a directory.
    if (
      view.getUint16(entry + 2, littleEndian) !== 4 ||
      view.getUint32(entry + 4, littleEndian) !== 1
    )
      continue;
    const gps = view.getUint32(entry + 8, littleEndian);
    if (gps >= 8 && gps + 2 <= tiff.length) return true;
  }
  return false;
}

function domainName(entry: string) {
  return entry.replace(/^\*\./, "").toLowerCase();
}

function isAllowedQrContent(
  content: string,
  allowedDomains: readonly string[],
): boolean {
  if (!allowedDomains.length || !URL.canParse(content)) return false;
  const url = new URL(content);
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password
  )
    return false;
  const host = url.hostname.toLowerCase();
  return allowedDomains.some((entry) => {
    const domain = domainName(entry);
    return host === domain || host.endsWith("." + domain);
  });
}

export const privacyGuard = definePlugin({
  id: "picloom.privacy-guard",
  version: "1.0.1",
  kind: "processor",
  author: "Picloom",
  defaultLocale: "en-US",
  messages: {
    "en-US": {
      "package.name": "Privacy Guard",
      "package.description":
        "Remove EXIF metadata or reject uploads containing GPS metadata or disallowed QR codes.",
      "settings.exifAction.label": "EXIF handling",
      "settings.exifAction.description":
        "Choose how to handle embedded camera and location metadata.",
      "settings.exifAction.strip": "Strip EXIF (including GPS)",
      "settings.exifAction.reject": "Reject images with GPS metadata",
      "settings.exifAction.off": "Skip EXIF checks",
      "settings.blockQrCode.label": "Block QR codes",
      "settings.blockQrCode.description":
        "Scan the first frame and reject decoded QR content unless its URL is allowed.",
      "settings.allowedQrDomains.label": "Allowed QR domains",
      "settings.allowedQrDomains.description":
        "Allow HTTP(S) links to these hosts and their subdomains. An empty list blocks every decoded QR code.",
    },
    "zh-CN": {
      "package.name": "隐私守护",
      "package.description":
        "移除 EXIF 元数据，或拒绝含有 GPS 元数据或未获准二维码的上传图片。",
      "settings.exifAction.label": "EXIF 处理方式",
      "settings.exifAction.description":
        "选择如何处理图片内嵌的相机和位置元数据。",
      "settings.exifAction.strip": "移除 EXIF（含 GPS 信息）",
      "settings.exifAction.reject": "拒绝含有 GPS 元数据的图片",
      "settings.exifAction.off": "跳过 EXIF 检查",
      "settings.blockQrCode.label": "拦截二维码",
      "settings.blockQrCode.description":
        "扫描首帧；若解码出的内容不是允许的链接，则拒绝上传。",
      "settings.allowedQrDomains.label": "允许的二维码域名",
      "settings.allowedQrDomains.description":
        "允许指向这些域名及其子域名的 HTTP(S) 链接。列表为空时拦截所有解码出的二维码。",
    },
  },
  stages: {
    upload: {
      configSchemaVersion: 1,
      configSchema: {
        type: "object",
        properties: {
          exifAction: {
            type: "string",
            enum: ["strip", "reject", "off"],
            default: "strip",
            "x-ui": {
              labelKey: "settings.exifAction.label",
              descriptionKey: "settings.exifAction.description",
              enumKeys: [
                "settings.exifAction.strip",
                "settings.exifAction.reject",
                "settings.exifAction.off",
              ],
            },
          },
          blockQrCode: {
            type: "boolean",
            default: true,
            "x-ui": {
              labelKey: "settings.blockQrCode.label",
              descriptionKey: "settings.blockQrCode.description",
            },
          },
          allowedQrDomains: {
            type: "array",
            items: { type: "string", minLength: 1 },
            default: [],
            uniqueItems: true,
            "x-ui": {
              labelKey: "settings.allowedQrDomains.label",
              descriptionKey: "settings.allowedQrDomains.description",
              visibleWhen: { path: "/blockQrCode", equals: true },
            },
          },
        },
        required: ["exifAction", "blockQrCode", "allowedQrDomains"],
        additionalProperties: false,
      },
      async validateConfig(config) {
        const issues = [];
        const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
        for (const [i, entry] of config.allowedQrDomains.entries()) {
          const domain = domainName(entry);
          if (
            domain.length > 253 ||
            !domain.split(".").every((part) => label.test(part))
          )
            issues.push({
              path: "/allowedQrDomains/" + i,
              message: "Enter a hostname, optionally prefixed with *.",
            });
        }
        return issues;
      },
      async createInstance({ config, services }) {
        const { sharp } = services.images;
        return {
          async process(input, ctx) {
            ctx.signal.throwIfAborted();
            if (config.exifAction === "off" && !config.blockQrCode)
              return { status: "pass" };

            const bytes = await input.file.readBytes({ signal: ctx.signal });
            const limitInputPixels = input.limits.maxPixels;
            const firstFrame = { limitInputPixels, pages: 1 };
            let metadata;
            try {
              const image = sharp(bytes, firstFrame);
              metadata = await withAbortSignal(image, ctx.signal, () =>
                image.metadata(),
              );
            } catch (error) {
              ctx.signal.throwIfAborted();
              if (isPluginError(error)) throw error;
              return {
                status: "unsupported",
                reason: "Unsupported image format",
              };
            }
            if (config.exifAction === "reject" && hasGpsExif(metadata.exif))
              return {
                status: "reject",
                reason: "Image contains GPS location metadata",
              };

            if (config.blockQrCode) {
              const image = sharp(bytes, firstFrame)
                .rotate()
                .flatten({ background: "#ffffff" })
                .resize({
                  width: 1600,
                  height: 1600,
                  fit: "inside",
                  withoutEnlargement: true,
                })
                .ensureAlpha()
                .raw();
              const { data, info } = await readImageBuffer(
                image,
                ctx.signal,
                () => image.toBuffer({ resolveWithObject: true }),
              );
              const qr = jsQR(
                new Uint8ClampedArray(
                  data.buffer,
                  data.byteOffset,
                  data.byteLength,
                ),
                info.width,
                info.height,
              );
              if (
                qr?.data &&
                !isAllowedQrContent(qr.data, config.allowedQrDomains)
              )
                return {
                  status: "reject",
                  reason: "Image contains a disallowed QR code",
                };
            }

            if (config.exifAction !== "strip" || !metadata.exif)
              return { status: "pass" };

            const animated = (metadata.pages ?? 1) > 1;
            if (
              animated &&
              metadata.orientation !== undefined &&
              metadata.orientation > 1
            )
              return {
                status: "unsupported",
                reason: "Rotated multi-page images cannot be stripped safely",
              };

            const image = sharp(bytes, { limitInputPixels, animated });
            if (!animated) image.rotate();
            image.keepIccProfile();
            switch (metadata.format) {
              case "jpeg":
              case "png":
              case "webp":
              case "tiff":
              case "gif":
                image.toFormat(metadata.format);
                break;
              case "heif":
                if (metadata.compression !== "av1")
                  return {
                    status: "unsupported",
                    reason: "Image format cannot be stripped safely",
                  };
                image.avif();
                break;
              default:
                return {
                  status: "unsupported",
                  reason: "Image format cannot be stripped safely",
                };
            }
            const strippedBytes = await readImageBuffer(image, ctx.signal, () =>
              image.toBuffer(),
            );
            const output = await input.writeOutput(strippedBytes);
            return { status: "replace", output };
          },
        };
      },
    },
  },
});

export default privacyGuard;

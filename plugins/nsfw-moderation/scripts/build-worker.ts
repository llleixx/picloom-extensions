import { fileURLToPath } from "node:url";

export function buildWorker() {
  return Bun.build({
    entrypoints: [fileURLToPath(new URL("../src/model-worker.ts", import.meta.url))],
    target: "bun",
    format: "esm",
    minify: true,
    metafile: true,
    // TFJS registers CPU kernels and its platform through module side effects.
    ignoreDCEAnnotations: true,
    plugins: [
      {
        name: "cpu-only",
        setup(builder) {
          builder.onResolve(
            { filter: /^@tensorflow\/tfjs-backend-webgl$/ },
            () => ({ path: "webgl", namespace: "disabled" }),
          );
          builder.onLoad({ filter: /.*/, namespace: "disabled" }, () => ({
            contents: 'export const version_webgl = "disabled";',
            loader: "js",
          }));
        },
      },
    ],
  });
}

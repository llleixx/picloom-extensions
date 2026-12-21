export interface MiniPaintWindow extends Window {
  AppConfig: {
    WIDTH: number;
    HEIGHT: number;
    TRANSPARENCY: boolean;
    layer: { name: string };
  };
  FileOpen: {
    SAVE_NAME: string;
    Base_gui: {
      change_theme(theme: "dark" | "light"): void;
      Tools_translate: { translate(lang: "zh" | "en"): void };
      render_canvas_background(id: string): void;
    };
    open_handler(event: { target: { files: File[] } }): Promise<void>;
    file_open_data_url_handler(url: string): void;
    load_json(json: string): Promise<void>;
  };
  FileSave: {
    export_as_json(): string;
    disable_canvas_smooth(ctx: CanvasRenderingContext2D): void;
    fillCanvasBackground(ctx: CanvasRenderingContext2D, color: string): void;
  };
  Layers: {
    convert_layers_to_canvas(
      ctx: CanvasRenderingContext2D,
      layer: null,
      preview: false,
    ): void;
    convert_layer_to_canvas(): HTMLCanvasElement;
  };
}

export const formats = [
  { mime: "image/png", label: "PNG", ext: "png" },
  { mime: "image/webp", label: "WEBP", ext: "webp" },
  { mime: "image/jpeg", label: "JPEG", ext: "jpg" },
] as const;
export type ExportFormat = (typeof formats)[number];
export type ExportScope = "allLayers" | "activeLayer";

export function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function exportFile(
  win: MiniPaintWindow,
  format: ExportFormat,
  scope: ExportScope,
) {
  let canvas = document.createElement("canvas");
  let name = win.FileOpen.SAVE_NAME || "Studio";
  if (scope === "activeLayer") {
    const layer = win.Layers.convert_layer_to_canvas();
    name = win.AppConfig.layer.name || name;
    if (format.mime === "image/jpeg") {
      canvas.width = layer.width;
      canvas.height = layer.height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(layer, 0, 0);
    } else {
      canvas = layer;
    }
  } else {
    canvas.width = win.AppConfig.WIDTH;
    canvas.height = win.AppConfig.HEIGHT;
    const ctx = canvas.getContext("2d")!;
    win.FileSave.disable_canvas_smooth(ctx);
    win.Layers.convert_layers_to_canvas(ctx, null, false);
    if (format.mime === "image/jpeg" || !win.AppConfig.TRANSPARENCY) {
      ctx.globalCompositeOperation = "destination-over";
      win.FileSave.fillCanvasBackground(ctx, "#ffffff");
      ctx.globalCompositeOperation = "source-over";
    }
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, format.mime, 0.92),
  );
  if (blob?.type !== format.mime) throw new Error("Canvas encoding failed");
  return new File([blob], `${name}.${format.ext}`, { type: format.mime });
}

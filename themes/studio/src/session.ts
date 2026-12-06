import type { MiniPaintWindow } from "./miniPaint";

// The host remounts the cached theme module after signing in. Upstream project
// JSON contains the layers and geometry but omits the matte and export name.
let stashedProjectJson: string | undefined;
let transparency: boolean;
let saveName: string;

export function stashProject(win: MiniPaintWindow) {
  stashedProjectJson = win.FileSave.export_as_json();
  transparency = win.AppConfig.TRANSPARENCY;
  saveName = win.FileOpen.SAVE_NAME;
}

export function takeStashedProject() {
  if (stashedProjectJson === undefined) return;
  const project = { json: stashedProjectJson, transparency, saveName };
  stashedProjectJson = undefined;
  return project;
}

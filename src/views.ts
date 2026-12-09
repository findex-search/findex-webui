// Result views: Details (the table) or Thumbnails (a grid of tiles with Live Thumbnails, made by
// the File's Device while it is connected and cached by the Server). The choice is remembered in
// this browser.

import { thumbnailUrl, type SearchHit } from "./api";
import { extension } from "./format";

export type View = "details" | "thumbnails";

const STORAGE_KEY = "findex.view";

export function loadView(): View {
  try {
    return localStorage.getItem(STORAGE_KEY) === "thumbnails" ? "thumbnails" : "details";
  } catch {
    return "details"; // storage blocked
  }
}

export function saveView(view: View): void {
  try {
    localStorage.setItem(STORAGE_KEY, view);
  } catch {
    // storage blocked: the choice lasts for this page only
  }
}

/** Image types the Agents can make Live Thumbnails of. */
const THUMBNAILED = new Set(["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "ico"]);

/** True when a Live Thumbnail can be asked for: an image File on a connected Device. */
export function hasThumbnail(hit: SearchHit): boolean {
  return !hit.folder && hit.availability === "online" && THUMBNAILED.has(extension(hit.name).toLowerCase());
}

/** Tile side in CSS pixels; thumbnails are asked for at twice that for sharp high-DPI screens. */
export const TILE = 128;

/** What a tile does on click, double-click and right-click. */
export interface TileActions {
  select: (tile: HTMLElement) => void;
  open: () => void;
  menu: (x: number, y: number) => void;
}

/** One Result as a tile: thumbnail (or an icon) and name. */
export function tile(hit: SearchHit, actions: TileActions): HTMLElement {
  const fig = document.createElement("figure");
  fig.className = hit.availability === "offline" ? "tile offline" : "tile";
  fig.tabIndex = 0;
  fig.title = hit.availability === "offline" ? `${hit.device} is offline: shown from the last sync` : hit.name;
  const box = document.createElement("div");
  box.className = "thumb";
  const icon = (): HTMLElement => {
    const s = document.createElement("span");
    s.className = "big-icon";
    s.textContent = hit.folder ? "📁" : "📄";
    return s;
  };
  if (hasThumbnail(hit)) {
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.src = thumbnailUrl(hit, TILE * 2);
    img.addEventListener("error", () => { img.replaceWith(icon()); }, { once: true });
    box.append(img);
  } else {
    box.append(icon());
  }
  const caption = document.createElement("figcaption");
  caption.textContent = hit.name;
  fig.append(box, caption);
  fig.addEventListener("click", () => { actions.select(fig); });
  fig.addEventListener("dblclick", () => { actions.open(); });
  fig.addEventListener("keydown", (e) => { if (e.key === "Enter") actions.open(); });
  fig.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    actions.select(fig);
    actions.menu(e.clientX, e.clientY);
  });
  return fig;
}

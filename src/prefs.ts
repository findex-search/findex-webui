// Bookmarks and user-defined Filters, like the Everything app's, stored on the Server per User
// (`/api/v1/prefs/{key}`), so every client of the User sees the same ones.

/** A saved search: the typed Query plus the sidebar Filter and Location it ran with. */
export interface Bookmark {
  name: string;
  query: string;
  filter: string;
  location: string;
}

/** A user-defined Filter: a name and the Query fragment it prepends. */
export interface UserFilter {
  name: string;
  search: string;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** Keeps only well-formed items (the stored JSON is shared with other clients). */
export function parseBookmarks(raw: unknown): Bookmark[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b): b is Record<string, unknown> => typeof b === "object" && b !== null)
    .map((b) => ({ name: str(b.name), query: str(b.query), filter: str(b.filter), location: str(b.location) }))
    .filter((b) => b.name !== "");
}

export function parseFilters(raw: unknown): UserFilter[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null)
    .map((f) => ({ name: str(f.name), search: str(f.search) }))
    .filter((f) => f.name !== "" && f.search !== "");
}

async function load(key: string): Promise<unknown> {
  const res = await fetch(`/api/v1/prefs/${key}`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return (await res.json()) as unknown;
}

async function save(key: string, value: unknown): Promise<void> {
  const res = await fetch(`/api/v1/prefs/${key}`, {
    method: "PUT",
    credentials: "same-origin",
    headers: JSON_HEADERS,
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`saving ${key} failed: HTTP ${String(res.status)}`);
}

export const loadBookmarks = async (): Promise<Bookmark[]> => parseBookmarks(await load("bookmarks"));
export const loadFilters = async (): Promise<UserFilter[]> => parseFilters(await load("filters"));
export const saveBookmarks = (b: Bookmark[]): Promise<void> => save("bookmarks", b);
export const saveFilters = (f: UserFilter[]): Promise<void> => save("filters", f);

/** A sidebar row: a label that picks, and a × that removes (when `remove` is given). */
export function sidebarItem(
  label: string,
  title: string,
  active: boolean,
  pick: () => void,
  remove?: () => void,
): HTMLLIElement {
  const li = document.createElement("li");
  li.className = active ? "active" : "";
  li.title = title;
  li.tabIndex = 0;
  const text = document.createElement("span");
  text.textContent = label;
  li.append(text);
  li.addEventListener("click", pick);
  li.addEventListener("keydown", (e) => {
    if (e.key === "Enter") pick();
    if (e.key === "Delete" && remove) remove();
  });
  if (remove) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "remove";
    x.textContent = "×";
    x.title = `Remove ${label}`;
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      remove();
    });
    li.append(x);
  }
  return li;
}

// The page: login form, or the search view (instant results, sortable columns, paging).
// All text reaches the DOM through `textContent`, so hostile file names can't inject markup.

import debounce from "lodash-es/debounce";

import * as api from "./api";
import { ModulesView } from "./modules";
import { SourcesView } from "./sources";
import { COLUMNS, loadVisible, saveVisible, toggle } from "./columns";
import { formatDate, formatSize, fullPath, nextSort, statusText, volumePath, type SortState } from "./format";
import { loadView, saveView, tile, type View } from "./views";
import { locationTree, renderLocations } from "./locations";
import * as prefs from "./prefs";

/** Quick Filters in the sidebar, as in the Everything app; each prepends a macro or modifier. */
const FILTERS: readonly (readonly [string, string])[] = [
  ["Everything", ""],
  ["Audio", "audio:"],
  ["Compressed", "zip:"],
  ["Document", "doc:"],
  ["Executable", "exe:"],
  ["Folder", "folder:"],
  ["Image", "image:"],
  ["Video", "video:"],
];

const PAGE = 200;
/** Page size while loading everything (the Server's largest). */
const ALL_PAGE = 1000;
/** How long the "Load all" button stays after a page loaded by scrolling. */
const LOAD_ALL_SHOWN_MS = 5000;
const TYPING_DELAY_MS = 150;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== "") node.textContent = text;
  if (cls !== "") node.className = cls;
  return node;
}

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`missing #${id}`);
  return node;
}

export class App {
  private readonly loginView = byId("login", HTMLFormElement);
  private readonly searchView = byId("search", HTMLElement);
  private readonly input = byId("q", HTMLInputElement);
  private readonly rows = byId("rows", HTMLTableSectionElement);
  private readonly status = byId("status", HTMLElement);
  private readonly selected = byId("selected", HTMLElement);
  private readonly totalSize = byId("total-size", HTMLElement);
  private readonly more = byId("more", HTMLElement);
  private readonly loadAllButton = byId("load-all", HTMLButtonElement);
  private total = 0;
  private loading = false;
  private loadingAll = false;
  private hideMore: ReturnType<typeof setTimeout> | undefined;
  private readonly settingsButton = byId("settings-button", HTMLButtonElement);
  private readonly settingsRoot = byId("settings", HTMLElement);
  private readonly modulesRoot = byId("modules", HTMLElement);
  private readonly sourcesRoot = byId("sources", HTMLElement);
  private readonly modulesTab = byId("modules-tab", HTMLButtonElement);
  private readonly sourcesView = new SourcesView(this.sourcesRoot, () => { this.showLogin(); });
  private readonly results = byId("results", HTMLTableElement);
  private readonly modulesView = new ModulesView(this.modulesRoot, () => { this.showLogin(); });
  private readonly head = byId("head", HTMLTableRowElement);
  private readonly columnMenu = byId("column-menu", HTMLElement);
  private readonly grid = byId("grid", HTMLDivElement);
  private readonly viewButton = byId("view-button", HTMLButtonElement);
  private view: View = loadView();
  /** Results on screen in order, for keyboard navigation. */
  private items: { el: HTMLElement; hit: api.SearchHit }[] = [];
  private current = -1;
  private visible = loadVisible();
  private filter = "";
  /** The Folders pane's choice (`device:` / `location:`), or "". */
  private location = "";
  private locations: ReturnType<typeof locationTree> = [];
  private bookmarks: prefs.Bookmark[] = [];
  private userFilters: prefs.UserFilter[] = [];
  private sort: SortState = { sort: "name", descending: false };
  private loaded = 0;
  private inFlight: AbortController | null = null;
  private readonly searchSoon = debounce(() => void this.run(false), TYPING_DELAY_MS);

  start(): void {
    this.loginView.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.submitLogin();
    });
    this.input.addEventListener("input", () => { this.searchSoon(); });
    this.loadAllButton.addEventListener("click", () => void this.loadAll());
    // Reaching the end of the list loads the next page.
    new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void this.loadNext();
    }, { rootMargin: "400px" }).observe(byId("sentinel", HTMLElement));
    byId("logout", HTMLButtonElement).addEventListener("click", () => void this.signOut());
    this.settingsButton.addEventListener("click", () => { this.toggleSettings(); });
    this.input.addEventListener("focus", () => { this.toggleSettings(false); });
    // The banner: back to the search (closes Settings, clears the query and Filter).
    byId("home", HTMLAnchorElement).addEventListener("click", (e) => {
      e.preventDefault();
      this.goHome();
    });
    for (const tab of document.querySelectorAll<HTMLButtonElement>("#settings-tabs [data-tab]")) {
      tab.addEventListener("click", () => { this.showTab(tab.dataset.tab ?? "sources"); });
    }
    this.renderHead();
    this.renderFilters();
    const help = byId("help", HTMLDialogElement);
    byId("help-button", HTMLButtonElement).addEventListener("click", () => { help.showModal(); });
    this.viewButton.addEventListener("click", () => {
      this.view = this.view === "details" ? "thumbnails" : "details";
      saveView(this.view);
      this.applyView();
      void this.run(false);
    });
    this.applyView();
    document.addEventListener("click", () => { this.columnMenu.hidden = true; });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== this.input && !this.loginView.contains(document.activeElement)) {
        e.preventDefault();
        this.input.focus();
        return;
      }
      this.onKey(e);
    });
    this.showSearch();
  }

  private showLogin(message = ""): void {
    this.searchView.hidden = true;
    this.loginView.hidden = false;
    byId("login-error", HTMLElement).textContent = message;
    byId("user", HTMLInputElement).focus();
  }

  private showSearch(): void {
    this.loginView.hidden = true;
    this.searchView.hidden = false;
    this.input.focus();
    // An empty query lists everything, like the Everything app.
    void this.run(false);
    void this.loadMe();
    void this.loadLocations();
    void this.loadPrefs();
  }

  /** Fills the Folders pane from Sources (quietly empty when it can't load). */
  private async loadLocations(): Promise<void> {
    const s = await api.sources().catch(() => null);
    this.locations = s ? locationTree(s.devices) : [];
    this.renderLocationList();
  }

  /** Bookmarks and user Filters from the Server (quietly none when they can't load). */
  private async loadPrefs(): Promise<void> {
    this.bookmarks = await prefs.loadBookmarks().catch(() => []);
    this.userFilters = await prefs.loadFilters().catch(() => []);
    this.renderFilters();
    this.renderBookmarks();
  }

  private savePrefs(what: Promise<void>): void {
    what.catch((e: unknown) => {
      this.status.classList.add("error");
      this.status.textContent = e instanceof Error ? e.message : "saving failed";
    });
  }

  private renderBookmarks(): void {
    const typed = this.input.value.trim();
    const items = this.bookmarks.map((b, i) =>
      prefs.sidebarItem(
        `★ ${b.name}`,
        [b.filter, b.location, b.query].filter((p) => p !== "").join(" ") || "Everything",
        b.query === typed && b.filter === this.filter && b.location === this.location,
        () => {
          this.input.value = b.query;
          this.filter = b.filter;
          this.location = b.location;
          this.renderFilters();
          this.renderLocationList();
          this.renderBookmarks();
          void this.run(false);
        },
        () => {
          this.bookmarks.splice(i, 1);
          this.renderBookmarks();
          this.savePrefs(prefs.saveBookmarks(this.bookmarks));
        },
      ),
    );
    const add = prefs.sidebarItem("＋ Bookmark this search", "Save the current search", false, () => {
      const name = window.prompt("Bookmark name", typed || "Everything")?.trim();
      if (!name) return;
      this.bookmarks.push({ name, query: typed, filter: this.filter, location: this.location });
      this.renderBookmarks();
      this.savePrefs(prefs.saveBookmarks(this.bookmarks));
    });
    add.classList.add("add");
    byId("bookmarks", HTMLUListElement).replaceChildren(...items, add);
  }

  private renderLocationList(): void {
    renderLocations(byId("locations", HTMLUListElement), this.locations, this.location, (fragment) => {
      this.location = fragment;
      this.renderLocationList();
      this.renderBookmarks();
      void this.run(false);
    });
  }

  /** Who is logged in; admins also get the Modules tab in Settings. */
  private async loadMe(): Promise<void> {
    // Logged out (expired session, first visit): show the login form right away.
    const me = await api.me().catch((e: unknown) => {
      if (e instanceof api.UnauthorizedError) this.showLogin();
      return null;
    });
    this.modulesTab.hidden = me?.admin !== true;
    byId("user-line", HTMLElement).textContent = me ? `Logged in as ${me.user}` : "";
  }

  /** Shows the table or the tile grid (neither while Settings are open). */
  private applyView(): void {
    const settings = !this.settingsRoot.hidden;
    this.results.hidden = settings || this.view !== "details";
    this.grid.hidden = settings || this.view !== "thumbnails";
    const next = this.view === "details" ? "thumbnails" : "details";
    this.viewButton.textContent = this.view === "details" ? "▦" : "☰";
    this.viewButton.title = `Switch to ${next}`;
  }

  /** Shows Settings instead of the results, or back (`show` forces a state). */
  /** Back to a fresh search: Settings closed, empty query, no quick Filter. */
  private goHome(): void {
    this.toggleSettings(false);
    this.input.value = "";
    this.filter = "";
    this.location = "";
    this.renderLocationList();
    this.renderFilters();
    void this.run(false);
    this.input.focus();
  }

  private toggleSettings(show = this.settingsRoot.hidden === true): void {
    if (show === !this.settingsRoot.hidden) return;
    this.settingsRoot.hidden = !show;
    this.applyView();
    byId("body", HTMLElement).classList.toggle("settings-open", show);
    this.settingsButton.textContent = show ? "Back to search" : "Settings";
    if (show) {
      this.more.hidden = true;
      this.showTab("sources");
    }
  }

  private showTab(tab: string): void {
    for (const b of document.querySelectorAll<HTMLButtonElement>("#settings-tabs [data-tab]")) {
      b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    }
    this.sourcesRoot.hidden = tab !== "sources";
    this.modulesRoot.hidden = tab !== "modules";
    if (tab === "modules") void this.modulesView.show();
    else void this.sourcesView.show();
  }

  private async submitLogin(): Promise<void> {
    const user = byId("user", HTMLInputElement).value;
    const password = byId("password", HTMLInputElement);
    const ok = await api.login(user, password.value).catch(() => false);
    password.value = "";
    if (ok) this.showSearch();
    else this.showLogin("Wrong user name or password.");
  }

  private async signOut(): Promise<void> {
    await api.logout().catch(() => undefined);
    this.rows.replaceChildren();
    this.grid.replaceChildren();
    this.showLogin();
  }

  private sortBy(clicked: api.Sort): void {
    this.sort = nextSort(this.sort, clicked);
    this.renderHead();
    void this.run(false);
  }

  /** Column headers: click sorts, right-click picks columns. */
  private renderHead(): void {
    this.head.replaceChildren(
      ...this.visible.flatMap((key) => {
        const col = COLUMNS.find((c) => c.key === key);
        if (!col) return [];
        const th = el("th", col.label, col.cls);
        const sort = col.sort;
        if (sort) {
          th.dataset.sort = sort;
          th.addEventListener("click", () => { this.sortBy(sort); });
          if (this.sort.sort === sort) th.setAttribute("aria-sort", this.sort.descending ? "descending" : "ascending");
        }
        th.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          this.showColumnMenu(e.clientX, e.clientY);
        });
        return [th];
      }),
    );
  }

  private showColumnMenu(x: number, y: number): void {
    this.columnMenu.replaceChildren(
      ...COLUMNS.map((col) => {
        const item = el("label", "", "menu-item");
        const box = el("input");
        box.type = "checkbox";
        box.checked = this.visible.includes(col.key);
        box.disabled = col.key === "name";
        box.addEventListener("change", () => {
          this.visible = toggle(this.visible, col.key);
          saveVisible(this.visible);
          this.renderHead();
          void this.run(false);
        });
        item.append(box, el("span", col.label));
        return item;
      }),
    );
    this.columnMenu.style.left = `${String(x)}px`;
    this.columnMenu.style.top = `${String(y)}px`;
    this.columnMenu.hidden = false;
    this.columnMenu.addEventListener("click", (e) => { e.stopPropagation(); }, { once: true });
  }

  private renderFilters(): void {
    const pick = (prefix: string) => (): void => {
      this.filter = prefix;
      this.renderFilters();
      this.renderBookmarks();
      void this.run(false);
    };
    const builtIn = FILTERS.map(([label, prefix]) =>
      prefs.sidebarItem(label, prefix || "Everything", prefix === this.filter, pick(prefix)),
    );
    const own = this.userFilters.map((f, i) =>
      prefs.sidebarItem(f.name, f.search, f.search === this.filter, pick(f.search), () => {
        this.userFilters.splice(i, 1);
        if (this.filter === f.search) pick("")();
        else this.renderFilters();
        this.savePrefs(prefs.saveFilters(this.userFilters));
      }),
    );
    const add = prefs.sidebarItem("＋ New filter…", "Add a Filter of your own", false, () => {
      const name = window.prompt("Filter name")?.trim();
      if (!name) return;
      const search = window.prompt(`Search for "${name}" (for example ext:psd;ai or size:>1gb)`)?.trim();
      if (!search) return;
      this.userFilters.push({ name, search });
      this.renderFilters();
      this.savePrefs(prefs.saveFilters(this.userFilters));
    });
    add.classList.add("add");
    byId("filters", HTMLUListElement).replaceChildren(...builtIn, ...own, add);
  }

  /** Next page when scrolled to the end; then offers "Load all" for a few seconds. */
  private async loadNext(): Promise<void> {
    if (this.loading || this.loadingAll || this.loaded === 0 || this.loaded >= this.total) return;
    if (!this.settingsRoot.hidden) return;
    await this.run(true);
    if (this.loaded >= this.total) return;
    this.loadAllButton.textContent = `Load all (${(this.total - this.loaded).toLocaleString()} more)`;
    this.more.hidden = false;
    clearTimeout(this.hideMore);
    this.hideMore = setTimeout(() => { if (!this.loadingAll) this.more.hidden = true; }, LOAD_ALL_SHOWN_MS);
  }

  /** Loads every remaining Result, a large page at a time; a new search stops it. */
  private async loadAll(): Promise<void> {
    if (this.loadingAll) return;
    this.loadingAll = true;
    clearTimeout(this.hideMore);
    this.loadAllButton.disabled = true;
    try {
      while (this.loaded < this.total) {
        this.loadAllButton.textContent = `Loading… ${this.loaded.toLocaleString()} of ${this.total.toLocaleString()}`;
        const before = this.loaded;
        if (!(await this.run(true, ALL_PAGE)) || this.loaded === before) break;
      }
    } finally {
      this.loadingAll = false;
      this.loadAllButton.disabled = false;
      this.more.hidden = true;
    }
  }

  /** Runs the current query; `append` loads the next page. Older requests are cancelled.
   * Returns false when it failed or was replaced by a newer one. */
  private async run(append: boolean, count = PAGE): Promise<boolean> {
    const typed = this.input.value.trim();
    // The sidebar Filter narrows the typed Query (AND is the loosest operator).
    const query = `${this.filter} ${this.location} ${typed}`.trim();
    if (!append) this.renderBookmarks();
    this.inFlight?.abort();
    const ctl = new AbortController();
    this.inFlight = ctl;
    const offset = append ? this.loaded : 0;
    const started = performance.now();
    this.loading = true;
    if (!append) {
      this.more.hidden = true;
      this.loadingAll = false;
    }
    try {
      const res = await api.search({ query, ...this.sort, offset, count }, ctl.signal);
      if (ctl.signal.aborted) return false;
      if (!append) {
        this.rows.replaceChildren();
        this.grid.replaceChildren();
        this.items = [];
        this.current = -1;
      }
      const made = res.results.map((hit) => ({
        el:
          this.view === "thumbnails"
            ? tile(hit, {
                select: (t) => { this.select(t, hit); },
                open: () => { this.open(hit); },
                menu: (x, y) => { this.showResultMenu(x, y, hit); },
              })
            : this.row(hit),
        hit,
      }));
      this.items.push(...made);
      (this.view === "thumbnails" ? this.grid : this.rows).append(...made.map((m) => m.el));
      this.loaded = offset + res.results.length;
      const ms = Math.round(performance.now() - started);
      if (!append) this.selected.textContent = "";
      if (res.matched) {
        const text = statusText(query, res.matched, res.indexed);
        this.status.classList.remove("error");
        this.status.textContent = text.count;
        this.totalSize.textContent = text.size;
      } else {
        this.status.textContent = `${res.total.toLocaleString()} results`;
        this.totalSize.textContent = "";
      }
      this.status.title = `${String(ms)} ms`;
      this.total = res.total;
      return true;
    } catch (e) {
      if (ctl.signal.aborted) return false;
      if (e instanceof api.UnauthorizedError) {
        this.showLogin();
        return false;
      }
      this.rows.replaceChildren();
      this.totalSize.textContent = "";
      this.more.hidden = true;
      this.status.classList.add("error");
      this.status.textContent = e instanceof Error ? e.message : "search failed";
      return false;
    } finally {
      if (this.inFlight === ctl) this.loading = false;
    }
  }

  /** Keyboard in the results, like the Everything app: arrows move the selection (also from the
   * search box), Enter opens, Ctrl+C copies the full path, Esc closes the menu. */
  private onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      this.columnMenu.hidden = true;
      return;
    }
    if (this.items.length === 0 || !this.loginView.hidden || !this.settingsRoot.hidden) return;
    const inInput = document.activeElement === this.input;
    const grid = this.view === "thumbnails";
    const perRow = grid ? Math.max(1, getComputedStyle(this.grid).gridTemplateColumns.split(" ").length) : 1;
    const step: Record<string, number> = { ArrowDown: perRow, ArrowUp: -perRow, PageDown: 10 * perRow, PageUp: -10 * perRow };
    if (grid && !inInput) Object.assign(step, { ArrowRight: 1, ArrowLeft: -1 });
    const by = step[e.key];
    if (by !== undefined) {
      // From the search box only Down (and Page Down) enter the results.
      if (inInput && this.current < 0 && by < 0) return;
      e.preventDefault();
      const next = Math.min(this.items.length - 1, Math.max(0, this.current < 0 ? 0 : this.current + by));
      const item = this.items[next];
      if (item) {
        this.select(item.el, item.hit);
        item.el.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    const picked = this.items[this.current];
    if (!picked) return;
    if (e.key === "Enter") {
      e.preventDefault();
      this.open(picked.hit);
    } else if (e.key === "c" && (e.ctrlKey || e.metaKey) && !inInput && (window.getSelection()?.toString() ?? "") === "") {
      e.preventDefault();
      this.copy(fullPath(picked.hit));
    }
  }

  private copy(text: string): void {
    void navigator.clipboard.writeText(text).then(
      () => { this.status.textContent = `Copied ${text}`; },
      () => { this.status.textContent = "Copying isn't allowed here"; },
    );
  }

  /** Lists a folder's contents: searches for everything under `path`. */
  private browse(path: string): void {
    this.input.value = `"${path}${path.includes("\\") ? "\\" : "/"}"`;
    void this.run(false);
  }

  /** Opens a File from its Device in a new tab (preview or download, as the Server decides). */
  private open(hit: api.SearchHit, download = false): void {
    if (hit.folder) {
      this.browse(fullPath(hit));
      return;
    }
    if (hit.availability === "offline") {
      this.status.textContent = `${hit.device} is offline: files open only while their Device is connected`;
      return;
    }
    window.open(api.contentUrl(hit, download), "_blank", "noopener");
  }

  /** Right-click menu of a Result. */
  private showResultMenu(x: number, y: number, hit: api.SearchHit): void {
    const item = (label: string, act: () => void, disabled = false): HTMLElement => {
      const b = el("button", label, "menu-item");
      b.type = "button";
      b.disabled = disabled;
      b.addEventListener("click", () => {
        this.columnMenu.hidden = true;
        act();
      });
      return b;
    };
    const copy = (text: string): void => { this.copy(text); };
    const offline = hit.availability === "offline";
    const guid = volumePath(hit);
    this.columnMenu.replaceChildren(
      item(hit.folder ? "Open folder" : "Open", () => { this.open(hit); }, !hit.folder && offline),
      ...(hit.folder ? [] : [item("Download", () => { this.open(hit, true); }, offline)]),
      item("Open containing folder", () => { this.browse(hit.parent_path); }, hit.parent_path === ""),
      item("Copy full path", () => { copy(fullPath(hit)); }),
      item("Copy folder path", () => { copy(hit.parent_path); }, hit.parent_path === ""),
      ...(guid === null ? [] : [item("Copy volume GUID path", () => { copy(guid); })]),
      item("Copy name", () => { copy(hit.name); }),
    );
    this.columnMenu.style.left = `${String(x)}px`;
    this.columnMenu.style.top = `${String(y)}px`;
    this.columnMenu.hidden = false;
    this.columnMenu.addEventListener("click", (e) => { e.stopPropagation(); }, { once: true });
  }

  /** Highlights a Result and shows its details in the status bar, like the Everything app. */
  private select(item: HTMLElement, hit: api.SearchHit): void {
    for (const r of [...this.rows.querySelectorAll(".selected"), ...this.grid.querySelectorAll(".selected")]) {
      r.classList.remove("selected");
    }
    item.classList.add("selected");
    this.current = this.items.findIndex((i) => i.el === item);
    const parts = [
      hit.folder ? "" : `Size: ${formatSize(hit.size, false)}`,
      hit.date_modified_ns === null ? "" : `Date modified: ${formatDate(hit.date_modified_ns)}`,
      `Path: ${hit.parent_path}`,
      hit.volume_parent_path === null ? "" : `Volume path: ${hit.volume_parent_path}`,
      `Device: ${hit.device}`,
    ];
    this.selected.textContent = parts.filter((p) => p !== "").join("  |  ");
  }

  private row(hit: api.SearchHit): HTMLTableRowElement {
    const tr = el("tr", "", hit.availability === "offline" ? "offline" : "");
    if (hit.availability === "offline") tr.title = `${hit.device} is offline: shown from the last sync`;
    tr.addEventListener("click", () => { this.select(tr, hit); });
    tr.addEventListener("dblclick", () => { this.open(hit); });
    tr.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.select(tr, hit);
      this.showResultMenu(e.clientX, e.clientY, hit);
    });
    for (const key of this.visible) {
      const col = COLUMNS.find((c) => c.key === key);
      if (!col) continue;
      const td = el("td", "", col.cls);
      if (key === "name") td.append(el("span", hit.folder ? "📁" : "📄", "icon"), el("span", hit.name));
      else td.textContent = col.text(hit);
      if (key === "path") td.title = fullPath(hit);
      tr.append(td);
    }
    return tr;
  }
}

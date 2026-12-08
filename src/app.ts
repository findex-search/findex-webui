// The page: login form, or the search view (instant results, sortable columns, paging).
// All text reaches the DOM through `textContent`, so hostile file names can't inject markup.

import debounce from "lodash-es/debounce";

import * as api from "./api";
import { ModulesView } from "./modules";
import { formatDate, formatSize, fullPath, nextSort, type SortState } from "./format";

const PAGE = 200;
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
  private readonly more = byId("more", HTMLButtonElement);
  private readonly modulesButton = byId("modules-button", HTMLButtonElement);
  private readonly modulesRoot = byId("modules", HTMLElement);
  private readonly results = byId("results", HTMLTableElement);
  private readonly modulesView = new ModulesView(this.modulesRoot, () => { this.showLogin(); });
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
    this.more.addEventListener("click", () => void this.run(true));
    byId("logout", HTMLButtonElement).addEventListener("click", () => void this.signOut());
    this.modulesButton.addEventListener("click", () => { this.toggleModules(); });
    this.input.addEventListener("focus", () => { this.toggleModules(false); });
    for (const th of document.querySelectorAll<HTMLElement>("th[data-sort]")) {
      th.addEventListener("click", () => { this.sortBy(th); });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== this.input && !this.loginView.contains(document.activeElement)) {
        e.preventDefault();
        this.input.focus();
      }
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
    if (this.input.value.trim() !== "") void this.run(false);
    void this.loadMe();
  }

  /** Who is logged in; admins get the Modules button. */
  private async loadMe(): Promise<void> {
    // Logged out (expired session, first visit): show the login form right away.
    const me = await api.me().catch((e: unknown) => {
      if (e instanceof api.UnauthorizedError) this.showLogin();
      return null;
    });
    this.modulesButton.hidden = me?.admin !== true;
    byId("user-line", HTMLElement).textContent = me ? `Logged in as ${me.user}` : "";
  }

  /** Shows the Modules page instead of the results, or back (`show` forces a state). */
  private toggleModules(show = this.modulesRoot.hidden): void {
    if (show === !this.modulesRoot.hidden) return;
    this.modulesRoot.hidden = !show;
    this.results.hidden = show;
    this.modulesButton.textContent = show ? "Back to search" : "Modules";
    if (show) {
      this.more.hidden = true;
      void this.modulesView.show();
    }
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
    this.showLogin();
  }

  private sortBy(th: HTMLElement): void {
    const clicked = th.dataset.sort;
    if (clicked !== "name" && clicked !== "size" && clicked !== "date_modified") return;
    this.sort = nextSort(this.sort, clicked);
    for (const h of document.querySelectorAll<HTMLElement>("th[data-sort]")) {
      h.removeAttribute("aria-sort");
    }
    th.setAttribute("aria-sort", this.sort.descending ? "descending" : "ascending");
    void this.run(false);
  }

  /** Runs the current query; `append` loads the next page. Older requests are cancelled. */
  private async run(append: boolean): Promise<void> {
    const query = this.input.value.trim();
    this.inFlight?.abort();
    if (query === "") {
      this.rows.replaceChildren();
      this.status.textContent = "";
      this.more.hidden = true;
      return;
    }
    const ctl = new AbortController();
    this.inFlight = ctl;
    const offset = append ? this.loaded : 0;
    const started = performance.now();
    try {
      const res = await api.search({ query, ...this.sort, offset, count: PAGE }, ctl.signal);
      if (!append) this.rows.replaceChildren();
      this.rows.append(...res.results.map((hit) => this.row(hit)));
      this.loaded = offset + res.results.length;
      const ms = Math.round(performance.now() - started);
      this.status.textContent = `${res.total.toLocaleString()} results · ${String(ms)} ms`;
      this.more.hidden = this.loaded >= res.total;
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (e instanceof api.UnauthorizedError) this.showLogin();
      else this.status.textContent = e instanceof Error ? e.message : "search failed";
    }
  }

  private row(hit: api.SearchHit): HTMLTableRowElement {
    const tr = el("tr", "", hit.availability === "offline" ? "offline" : "");
    if (hit.availability === "offline") tr.title = `${hit.device} is offline: shown from the last sync`;
    const name = el("td", "", "name");
    name.append(el("span", hit.folder ? "📁" : "📄", "icon"), el("span", hit.name));
    const path = el("td", fullPath(hit), "path");
    path.title = fullPath(hit);
    tr.append(
      name,
      path,
      el("td", hit.device, "device"),
      el("td", formatSize(hit.size, hit.folder), "size"),
      el("td", formatDate(hit.date_modified_ns), "date"),
    );
    return tr;
  }
}

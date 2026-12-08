// The Modules page (admins only): installed Modules, the permissions they ask for, enable and
// disable, and a Settings form rendered from each Module's schema. Text goes through
// `textContent` only: Module-supplied strings can't inject markup.

import * as api from "./api";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== "") node.textContent = text;
  if (cls !== "") node.className = cls;
  return node;
}

/** The input for one Setting; reads back as a string value. */
function field(s: api.ModuleSetting): { node: HTMLElement; read: () => string | null } {
  const current = s.value ?? s.default;
  const k = s.kind;
  if (k.type === "boolean") {
    const box = el("input");
    box.type = "checkbox";
    box.checked = current === "true";
    return { node: box, read: () => String(box.checked) };
  }
  if (k.type === "choice") {
    const select = el("select");
    for (const c of k.choices) {
      const o = el("option", c.label);
      o.value = c.value;
      o.selected = c.value === current;
      select.append(o);
    }
    return { node: select, read: () => select.value };
  }
  if (s.key === "folders") {
    const area = el("textarea");
    area.rows = 3;
    area.value = current;
    return { node: area, read: () => area.value };
  }
  const input = el("input");
  if (k.type === "integer") {
    input.type = "number";
    input.min = String(k.min);
    input.max = String(k.max);
  } else {
    input.maxLength = k.max_length;
  }
  if (k.type === "secret") {
    // Write-only: empty means "keep the stored secret".
    input.type = "password";
    input.placeholder = "unchanged";
    input.autocomplete = "new-password";
    return { node: input, read: () => (input.value === "" ? null : input.value) };
  }
  input.value = current;
  return { node: input, read: () => input.value };
}

export class ModulesView {
  constructor(
    private readonly root: HTMLElement,
    private readonly onUnauthorized: () => void,
  ) {}

  async show(): Promise<void> {
    this.root.replaceChildren(el("p", "Loading…", "muted"));
    try {
      const list = await api.modules();
      this.root.replaceChildren(el("h2", "Modules"));
      if (list.length === 0) {
        this.root.append(el("p", "No Modules installed. Copy a .wasm file into the data folder's modules folder and restart the server.", "muted"));
      }
      for (const m of list) this.root.append(this.card(m));
    } catch (e) {
      this.fail(e);
    }
  }

  private fail(e: unknown): void {
    if (e instanceof api.UnauthorizedError) this.onUnauthorized();
    else this.root.replaceChildren(el("p", e instanceof Error ? e.message : "failed", "error"));
  }

  private card(m: api.ModuleInfo): HTMLElement {
    const card = el("section", "", "module");
    const head = el("div", "", "module-head");
    head.append(el("h3", `${m.name} ${m.version}`), el("span", m.enabled ? "enabled" : "disabled", m.enabled ? "on" : "off"));
    card.append(head, el("p", m.description));
    if (m.link !== "") card.append(el("p", m.link, "muted"));

    card.append(el("h4", m.unapproved.length > 0 ? "Asks for (needs your approval)" : "Permissions"));
    const perms = el("ul");
    for (const p of m.permissions) perms.append(el("li", p, m.unapproved.includes(p) ? "new" : ""));
    card.append(perms);

    const toggle = el("button", m.enabled ? "Disable" : "Approve and enable");
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      const on = !m.enabled;
      if (on && !window.confirm(`Allow ${m.name} to:\n\n- ${m.permissions.join("\n- ")}`)) return;
      api.setEnabled(m.name, on).then(() => this.show(), (e: unknown) => { this.fail(e); });
    });
    card.append(toggle);

    if (m.settings.length > 0) card.append(this.form(m));
    return card;
  }

  private form(m: api.ModuleInfo): HTMLFormElement {
    const form = el("form", "", "settings");
    const readers = new Map<string, () => string | null>();
    const errors = new Map<string, HTMLElement>();
    let group = "";
    for (const s of m.settings) {
      if (s.group !== group) {
        group = s.group;
        form.append(el("h4", group));
      }
      const { node, read } = field(s);
      readers.set(s.key, read);
      const label = el("label");
      label.append(el("span", s.label), node);
      const err = el("span", "", "error");
      errors.set(s.key, err);
      form.append(label, el("small", s.help, "muted"), err);
    }
    const save = el("button", "Save settings");
    save.type = "submit";
    const result = el("span", "", "muted");
    form.append(save, result);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const values: Record<string, string> = {};
      for (const [k, read] of readers) {
        const v = read();
        if (v !== null) values[k] = v;
      }
      for (const err of errors.values()) err.textContent = "";
      api.saveSettings(m.name, values).then((problems) => {
        for (const p of problems) {
          const err = errors.get(p.key);
          if (err) err.textContent = p.message;
        }
        result.textContent = problems.length === 0 ? "Saved." : "Not saved: see the fields above.";
      }, (e: unknown) => { this.fail(e); });
    });
    return form;
  }
}

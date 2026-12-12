// Typed access to the core server's HTTP API (same origin, through the web container's proxy).

export type Sort = "name" | "size" | "date_modified";

/** One Result, as `GET /api/v1/search` returns it. */
export interface SearchHit {
  device: string;
  parent_path: string;
  name: string;
  folder: boolean;
  size: number | null;
  date_modified_ns: number | null;
  availability: "online" | "offline";
  /** Device, Volume and Local ID: names the Entry for opening it. */
  id: [number, number, number];
  /** The parent path in volume GUID form (`\\?\Volume{GUID}\folder`), when the Volume has one. */
  volume_parent_path: string | null;
}

/**
 * URL of a File's content, relayed from its Device while it is connected. Images, audio, video
 * and plain text open in the browser; everything else (and `download`) downloads.
 */
export function contentUrl(hit: SearchHit, download = false): string {
  const [device, volume, local] = hit.id;
  const url = `/api/v1/entries/${String(device)}/${String(volume)}/${String(local)}/content`;
  return download ? `${url}?download=1` : url;
}

/** URL of a Live Thumbnail at most `size` pixels on its longest side. */
export function thumbnailUrl(hit: SearchHit, size: number): string {
  const [device, volume, local] = hit.id;
  return `/api/v1/entries/${String(device)}/${String(volume)}/${String(local)}/thumbnail?size=${String(size)}`;
}

/** Item, Folder and size totals (`size` in bytes, Files only). */
export interface Counts {
  items: number;
  folders: number;
  size: number;
}

export interface SearchResponse {
  total: number;
  results: SearchHit[];
  /** Totals over all matches (older servers omit them). */
  matched?: Counts;
  /** Totals over everything the caller may search. */
  indexed?: Counts;
}

export interface SearchRequest {
  query: string;
  sort: Sort;
  descending: boolean;
  offset: number;
  count: number;
}

/** The session expired or never existed: the UI shows the login form. */
export class UnauthorizedError extends Error {
  constructor() {
    super("not logged in");
    this.name = "UnauthorizedError";
  }
}

/** The server couldn't run the Query (unsupported Filter, bad value); `message` says why. */
export class QueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueryError";
  }
}

function isSearchResponse(v: unknown): v is SearchResponse {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.total === "number" && Array.isArray(r.results);
}

/** Query string for a search request (exported for tests). */
export function searchParams(req: SearchRequest): URLSearchParams {
  return new URLSearchParams({
    q: req.query,
    sort: req.sort,
    desc: req.descending ? "1" : "0",
    offset: String(req.offset),
    count: String(req.count),
  });
}

export async function search(req: SearchRequest, signal: AbortSignal): Promise<SearchResponse> {
  const res = await fetch(`/api/v1/search?${searchParams(req).toString()}`, {
    credentials: "same-origin",
    signal,
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (res.status === 400) {
    const err: unknown = await res.json().catch(() => null);
    const msg = typeof err === "object" && err !== null ? (err as Record<string, unknown>).error : null;
    throw new QueryError(typeof msg === "string" ? msg : "invalid search");
  }
  if (!res.ok) throw new Error(`search failed: HTTP ${String(res.status)}`);
  const body: unknown = await res.json();
  if (!isSearchResponse(body)) throw new Error("search failed: unexpected response");
  return body;
}

export async function login(user: string, password: string): Promise<boolean> {
  const res = await fetch("/api/v1/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user, password }),
  });
  return res.status === 204;
}

export async function logout(): Promise<void> {
  await fetch("/api/v1/logout", { method: "POST", credentials: "same-origin" });
}

/** The logged-in User; `admin` means the Modules page is offered. */
export interface Me {
  user: string;
  admin: boolean;
}

export async function me(): Promise<Me | null> {
  const res = await fetch("/api/v1/me", { credentials: "same-origin" });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<Me>;
  return typeof body.user === "string" ? { user: body.user, admin: body.admin === true } : null;
}

export type SettingKind =
  | { type: "boolean" }
  | { type: "integer"; min: number; max: number }
  | { type: "text" | "secret"; max_length: number; required: boolean }
  | { type: "choice"; choices: { value: string; label: string }[] };

export interface ModuleSetting {
  key: string;
  label: string;
  help: string;
  kind: SettingKind;
  default: string;
  group: string;
  enabled_when: string | null;
  /** `null` for secrets: write-only. */
  value: string | null;
}

export interface ModuleInfo {
  name: string;
  version: string;
  description: string;
  author: string;
  link: string;
  enabled: boolean;
  permissions: string[];
  unapproved: string[];
  http_routes: string[];
  settings: ModuleSetting[];
}

export interface FieldError {
  key: string;
  message: string;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

function checked(res: Response): Response {
  if (res.status === 401) throw new UnauthorizedError();
  if (res.status === 403) throw new Error("only admins can manage Modules");
  return res;
}

export async function modules(): Promise<ModuleInfo[]> {
  const res = checked(await fetch("/api/v1/modules", { credentials: "same-origin" }));
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return ((await res.json()) as { modules: ModuleInfo[] }).modules;
}

export async function setEnabled(name: string, on: boolean): Promise<ModuleInfo> {
  const res = checked(
    await fetch(`/api/v1/modules/${encodeURIComponent(name)}/${on ? "enable" : "disable"}`, {
      method: "POST",
      credentials: "same-origin",
      headers: JSON_HEADERS,
      body: "{}",
    }),
  );
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return (await res.json()) as ModuleInfo;
}

/** Saves Settings; returns the field errors (empty when saved). */
export async function saveSettings(name: string, values: Record<string, string>): Promise<FieldError[]> {
  const res = checked(
    await fetch(`/api/v1/modules/${encodeURIComponent(name)}/settings`, {
      method: "PUT",
      credentials: "same-origin",
      headers: JSON_HEADERS,
      body: JSON.stringify(values),
    }),
  );
  if (res.status === 422) return ((await res.json()) as { errors: FieldError[] }).errors;
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return [];
}

/** One Volume of a Source Device, with its Entry totals. */
export interface SourceVolume {
  volume_id: number;
  mount_point: string;
  filesystem: string | null;
  last_seq: number;
  items: number;
  folders: number;
  size: number;
  /** Hidden from search (still indexed by its Agent). */
  hidden: boolean;
  /** Windows volume GUID path (`\\?\Volume{GUID}\`), when the Agent reported one. */
  volume_path: string | null;
  /** The folders indexed on this Volume (an SD card's own folder, not just its Mount Point). */
  index_roots: string[];
  /** Volume Properties as the Agent reported them (docs/volume-properties.md); absent keys are
   *  unknown. */
  properties: Properties;
  /** When the Server last applied a Batch for this Volume. */
  last_synced_ns: number | null;
}

/** One raw Volume Property value with its type (`time` is Unix ns). */
export type PropertyValue =
  | { type: "int" | "float" | "time"; value: number }
  | { type: "text"; value: string }
  | { type: "flag"; value: boolean };

/** Volume Properties by key (`partition.free_bytes`, `smart.temperature_c` …). */
export type Properties = Record<string, PropertyValue>;

/** A Device with its owner and Volumes (`GET /api/v1/sources`). */
export interface SourceDevice {
  id: number;
  name: string;
  owner: string;
  availability: "online" | "offline";
  /** What it's doing now: offline, standby (checked in recently, not connected), online (idle),
   *  syncing, sending (a file, at rate_bps). */
  state: "offline" | "standby" | "online" | "syncing" | "sending";
  rate_bps: number | null;
  revoked: boolean;
  created_ns: number;
  last_seen_ns: number | null;
  /** The newest sync of any of its Volumes. */
  last_synced_ns: number | null;
  volumes: SourceVolume[];
}

export async function sources(): Promise<{ admin: boolean; devices: SourceDevice[] }> {
  const res = await fetch("/api/v1/sources", { credentials: "same-origin" });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return (await res.json()) as { admin: boolean; devices: SourceDevice[] };
}

/** Hides a Volume from search or shows it again (owner or admin). */
export async function setVolumeHidden(deviceId: number, volumeId: number, hidden: boolean): Promise<void> {
  const res = await fetch("/api/v1/sources/hidden", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device_id: deviceId, volume_id: volumeId, hidden }),
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
}

/**
 * Forgets a Volume (owner or admin): its Entries and Volume Properties leave the Server. An Agent
 * that still announces the Volume brings it back on its next sync.
 */
export async function forgetVolume(deviceId: number, volumeId: number): Promise<void> {
  const res = await fetch(`/api/v1/sources/${String(deviceId)}/${String(volumeId)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
}

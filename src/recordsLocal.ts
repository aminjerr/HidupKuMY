/* Adapter rekod tempatan untuk repo standalone HidupKuMY 1.0.0.
   Kontrak sama seperti api("records.*") dalam App.tsx:
   get -> {id,value}|null, list -> {records:[{id,value}]},
   put/replace/create -> {id,value}, delete -> {deleted}. */

type Rec = { id: string; value: any };
type Store = Record<string, Record<string, Rec>>;
type Idem = Record<string, string>;

const STORE_KEY = "hidupku-my:records:v1";
const IDEM_KEY = "hidupku-my:records-idempotency:v1";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertSafeKey(value: unknown, label: string): string {
  if (value === undefined || value === null || value === "") {
    throw new Error(`Invalid ${label}`);
  }
  const key = String(value);
  if (FORBIDDEN_KEYS.has(key)) {
    throw new Error(`Forbidden ${label}`);
  }
  return key;
}

function readJson<T extends Record<string, any>>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* In-memory cache + coalesced flush so multi-chunk saves perform one
   JSON.stringify/localStorage.setItem instead of one per chunk. */
let cachedStore: Store | null = null;
let storeDirty = false;
let flushScheduled = false;
let lifecycleBound = false;

function flushStoreSync(): void {
  if (!storeDirty || !cachedStore) return;
  try {
    writeJson(STORE_KEY, cachedStore);
    storeDirty = false;
  } catch {
    /* keep storeDirty = true so the next flush or action retries */
  }
}

export function flushLocalRecords(): void {
  flushScheduled = false;
  flushStoreSync();
}

function scheduleFlush(): void {
  storeDirty = true;
  if (flushScheduled) return;
  flushScheduled = true;
  const run = () => {
    flushScheduled = false;
    flushStoreSync();
  };
  if (typeof queueMicrotask === "function") queueMicrotask(run);
  else Promise.resolve().then(run);
}

function bindLifecycle(): void {
  if (lifecycleBound || typeof window === "undefined") return;
  lifecycleBound = true;
  try {
    const onFlush = () => flushStoreSync();
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        flushStoreSync();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY && !storeDirty) {
        cachedStore = null;
      }
    };
    window.addEventListener("pagehide", onFlush);
    window.addEventListener("beforeunload", onFlush);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
  } catch {
    /* ignore in non-browser/restricted environments */
  }
}

function loadStore(): Store {
  bindLifecycle();
  if (!cachedStore) {
    cachedStore = readJson<Store>(STORE_KEY, {});
  }
  return cachedStore;
}

function saveStore(store: Store) {
  cachedStore = store;
  scheduleFlush();
}

function collectionOf(store: Store, name: string): Record<string, Rec> {
  const safeName = assertSafeKey(name, "collection");
  if (!Object.hasOwn(store, safeName) || !isPlainObject(store[safeName])) {
    store[safeName] = {};
  }
  return store[safeName];
}

export async function localRecordsApi(action: string, args: any): Promise<any> {
  const store = loadStore();
  const collection = assertSafeKey(
    args?.collection === undefined ? "items" : args.collection,
    "collection"
  );
  const col = collectionOf(store, collection);

  if (action === "records.get") {
    if (args?.id === undefined || args?.id === null || args?.id === "") return null;
    const id = assertSafeKey(args.id, "id");
    return Object.hasOwn(col, id) ? col[id] : null;
  }

  if (action === "records.list") {
    const limit = Math.max(1, Math.min(100, Number(args?.limit) || 50));
    const all = Object.values(col);
    const parsedCursor = Number.parseInt(String(args?.cursor ?? "0"), 10);
    const offset = Number.isFinite(parsedCursor)
      ? Math.max(0, Math.min(all.length, parsedCursor))
      : 0;
    const records = all.slice(offset, offset + limit);
    const nextOffset = offset + records.length;
    return nextOffset < all.length
      ? { records, next_cursor: String(nextOffset) }
      : { records };
  }

  if (action === "records.put") {
    const id = assertSafeKey(args?.id, "id");
    const rec: Rec = { id, value: args?.value };
    col[id] = rec;
    saveStore(store);
    return rec;
  }

  if (action === "records.replace") {
    const id = assertSafeKey(args?.id, "id");
    if (!Object.hasOwn(col, id)) throw new Error("record not found");
    const rec: Rec = { id, value: args?.value };
    col[id] = rec;
    saveStore(store);
    return rec;
  }

  if (action === "records.create") {
    const idem = readJson<Idem>(IDEM_KEY, {});
    const key = args?.idempotency_key ? String(args.idempotency_key) : "";
    const idemId = key ? `${collection}:${key}` : "";
    if (
      idemId &&
      !FORBIDDEN_KEYS.has(idemId) &&
      Object.hasOwn(idem, idemId) &&
      Object.hasOwn(col, idem[idemId])
    ) {
      return col[idem[idemId]];
    }
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `rec-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const rec: Rec = { id, value: args?.value };
    col[id] = rec;
    saveStore(store);
    if (idemId && !FORBIDDEN_KEYS.has(idemId)) {
      idem[idemId] = id;
      writeJson(IDEM_KEY, idem);
    }
    return rec;
  }

  if (action === "records.delete") {
    const id = assertSafeKey(args?.id, "id");
    const existed = Object.hasOwn(col, id);
    if (existed) {
      delete col[id];
      saveStore(store);
    }
    return { deleted: existed };
  }

  throw new Error(`Unsupported local records action: ${action}`);
}

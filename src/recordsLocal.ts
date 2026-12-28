/* Adapter rekod tempatan untuk repo standalone HidupKuMY 1.0.0.
   Kontrak sama seperti api("records.*") dalam App.tsx:
   get -> {id,value}|null, list -> {records:[{id,value}]},
   put/replace/create -> {id,value}, delete -> {deleted}. */

type Rec = { id: string; value: any };
type Store = Record<string, Record<string, Rec>>;
type Idem = Record<string, string>;

const STORE_KEY = "hidupku-my:records:v1";
const IDEM_KEY = "hidupku-my:records-idempotency:v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

function loadStore(): Store {
  return readJson<Store>(STORE_KEY, {});
}

function saveStore(store: Store) {
  writeJson(STORE_KEY, store);
}

function collectionOf(store: Store, name: string) {
  if (!store[name]) store[name] = {};
  return store[name];
}

export async function localRecordsApi(action: string, args: any): Promise<any> {
  const store = loadStore();
  const collection = String(args?.collection || "items");
  const col = collectionOf(store, collection);

  if (action === "records.get") {
    return col[String(args.id)] ?? null;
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
    const rec: Rec = { id: String(args.id), value: args.value };
    col[rec.id] = rec;
    saveStore(store);
    return rec;
  }

  if (action === "records.replace") {
    const id = String(args.id);
    if (!col[id]) throw new Error("record not found");
    const rec: Rec = { id, value: args.value };
    col[id] = rec;
    saveStore(store);
    return rec;
  }

  if (action === "records.create") {
    const idem = readJson<Idem>(IDEM_KEY, {});
    const key = args?.idempotency_key ? String(args.idempotency_key) : "";
    const idemId = key ? `${collection}:${key}` : "";
    if (idemId && idem[idemId] && col[idem[idemId]]) {
      return col[idem[idemId]];
    }
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `rec-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const rec: Rec = { id, value: args.value };
    col[id] = rec;
    saveStore(store);
    if (idemId) {
      idem[idemId] = id;
      writeJson(IDEM_KEY, idem);
    }
    return rec;
  }

  if (action === "records.delete") {
    const id = String(args.id);
    const existed = Boolean(col[id]);
    delete col[id];
    saveStore(store);
    return { deleted: existed };
  }

  throw new Error(`Unsupported local records action: ${action}`);
}

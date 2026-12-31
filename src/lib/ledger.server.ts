import { db } from "./gate.server";
import { DEFAULT_DRIVE_FOLDERS, parseDispatchMeta, type DriveFolder, type TxnRow } from "./txn";

export const TXN_SELECT =
  "id, ref, type, occurred_on, qty, unit, unit_price, order_number, order_date, condition, notes, reason, reversal_of, edited, voided, created_at, invoice_item, delivered_by, delivery_ref_no, dispatch_number, tick_item_photo, tick_send_tracking, tick_send_invoice, added_by, product:products(id,name,sku), material:materials(id,name), channel:channels(id,name), customer:customers(id,name), operator:operators!transactions_added_by_fkey(id,name)";

export type EntryInput = {
  type: "received" | "used" | "printed" | "sold" | "return";
  typology?: "lamps" | "print_parts" | string | null;
  occurred_on?: string | null;
  product_id?: string | null;
  material_id?: string | null;
  consumable_id?: string | null;
  print_part_category_id?: string | null;
  delivery_partner_id?: string | null;
  payment_channel_id?: string | null;
  qty: number | string;
  unit?: string | null;
  unit_price?: number | null;
  channel_id?: string | null;
  customer_id?: string | null;
  other_customer_name?: string | null;
  order_number?: string | null;
  order_date?: string | null;
  condition?: string | null;
  notes?: string | null;
  invoice_item?: string | null;
  lr_number?: string | null;
  delivered_by?: string | null;
  delivery_ref_no?: string | null;
  dispatch_number?: string | null;
  paid_by?: string | null;
  parts_file_url?: string | null;
  parts_file_confirmed?: boolean | null;
  added_by?: string | null;
};

function pad(n: number) {
  return String(n).padStart(5, "0");
}

export async function nextRef(prefix: "TXN" | "REV") {
  const client = await db();
  const year = new Date().getUTCFullYear();
  const { data } = await client
    .from("transactions")
    .select("ref")
    .like("ref", `${prefix}-%`)
    .order("ref", { ascending: false })
    .limit(1);
  const last = data?.[0]?.ref;
  const n = last ? Number(last.split("-").pop()) + 1 : 1;
  return `${prefix}-${year}-${pad(Number.isFinite(n) ? n : 1)}`;
}

export async function logAudit(
  action: string,
  entity: string,
  entityId: string | null,
  detail: Record<string, unknown>,
) {
  const client = await db();
  await client.from("audit_log").insert({ action, entity, entity_id: entityId, detail: detail as never });
}

export function todayISO() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function monthOf(dateISO: string) {
  return dateISO.slice(0, 7);
}

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const endDate = new Date(Date.UTC(y!, m!, 0));
  const end = `${month}-${String(endDate.getUTCDate()).padStart(2, "0")}`;
  return { start, end };
}

export function yearRange(year: string) {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

export function hydrateTxnRows(rows: TxnRow[], includePhotoUrl = false) {
  return rows.map((r) => {
    const meta = parseDispatchMeta(r);
    return {
      ...r,
      reason: null,
      typology: meta.typology || r.typology || "lamps",
      lr_number: meta.lr_number || null,
      tick_sent: meta.tick_sent,
      tick_return: meta.tick_return,
      photo_url: includePhotoUrl ? meta.photo_url : null,
      other_customer_name: meta.other_customer_name,
      delivered_by: meta.delivered_by || r.delivered_by,
      paid_by: meta.paid_by,
      parts_file_url: meta.parts_file_url,
      parts_file_confirmed: meta.parts_file_confirmed,
    };
  });
}

export async function getStoredDriveFolders(): Promise<DriveFolder[]> {
  try {
    const client = await db();
    const { data } = await client
      .from("audit_log")
      .select("detail")
      .eq("action", "drive_folders_set")
      .eq("entity", "system")
      .eq("entity_id", "drive_folders")
      .order("created_at", { ascending: false })
      .limit(1);
    const folders = (data?.[0]?.detail as Record<string, unknown> | null)?.["folders"];
    if (Array.isArray(folders)) {
      return folders.filter(
        (f): f is DriveFolder =>
          !!f && typeof f === "object" && typeof (f as any).id === "string" && typeof (f as any).name === "string" && typeof (f as any).url === "string",
      );
    }
  } catch {
    // ignore and use default
  }
  return DEFAULT_DRIVE_FOLDERS;
}

export async function saveStoredDriveFolders(folders: DriveFolder[]): Promise<void> {
  const client = await db();
  const { error } = await client.from("audit_log").insert({
    action: "drive_folders_set",
    entity: "system",
    entity_id: "drive_folders",
    detail: { folders } as never,
  });
  if (error) throw new Error(error.message);
}

export async function getPrintPartDriveLinks(): Promise<Record<string, string>> {
  try {
    const client = await db();
    const { data } = await client
      .from("audit_log")
      .select("detail")
      .eq("action", "print_part_drive_links_set")
      .eq("entity", "system")
      .eq("entity_id", "print_part_drive_links")
      .order("created_at", { ascending: false })
      .limit(1);
    const links = (data?.[0]?.detail as Record<string, unknown> | null)?.["links"];
    if (links && typeof links === "object" && !Array.isArray(links)) {
      return links as Record<string, string>;
    }
  } catch {
    // ignore
  }
  return {};
}

export type CatalogItem = {
  id: string;
  name: string;
  default_unit?: string;
  active?: boolean;
};

export function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return err.code === "PGRST205" || err.code === "42P01" || msg.includes("schema cache") || msg.includes("does not exist");
}

export async function getStoredCatalog(table: string, defaults: CatalogItem[]): Promise<CatalogItem[]> {
  try {
    const client = await db();
    const { data } = await client
      .from("audit_log")
      .select("detail")
      .eq("action", "master_catalog_set")
      .eq("entity", "system")
      .eq("entity_id", table)
      .order("created_at", { ascending: false })
      .limit(1);
    const items = (data?.[0]?.detail as Record<string, unknown> | null)?.["items"];
    if (Array.isArray(items)) {
      return items as CatalogItem[];
    }
  } catch {
    // ignore
  }
  return defaults;
}

export async function saveStoredCatalog(table: string, items: CatalogItem[]): Promise<void> {
  const client = await db();
  const { error } = await client.from("audit_log").insert({
    action: "master_catalog_set",
    entity: "system",
    entity_id: table,
    detail: { items } as never,
  });
  if (error) throw new Error(error.message);
}

export async function savePrintPartDriveLink(
  keys: string[],
  url: string | null,
): Promise<void> {
  const existing = await getPrintPartDriveLinks();
  const next = { ...existing };
  for (const k of keys) {
    if (!k) continue;
    if (url && url.trim()) {
      next[k] = url.trim();
    } else {
      delete next[k];
    }
  }
  const client = await db();
  const { error } = await client.from("audit_log").insert({
    action: "print_part_drive_links_set",
    entity: "system",
    entity_id: "print_part_drive_links",
    detail: { links: next } as never,
  });
  if (error) throw new Error(error.message);
}

export async function fetchRange(start: string, end: string) {
  const client = await db();
  const { data, error } = await client
    .from("transactions")
    .select(TXN_SELECT)
    .gte("occurred_on", start)
    .lte("occurred_on", end)
    .eq("voided", false)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) throw new Error(error.message);
  return hydrateTxnRows((data ?? []) as TxnRow[]);
}

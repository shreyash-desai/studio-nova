export type Named = { id: string; name: string } | null;

export type TxnRow = {
  id: string;
  ref: string;
  type: "received" | "used" | "printed" | "sold" | "return";
  typology?: "lamps" | "print_parts" | string | null;
  occurred_on: string;
  qty: number;
  order_number: string | null;
  order_date?: string | null;
  condition: string | null;
  notes: string | null;
  reason?: string | null;
  reversal_of: string | null;
  edited: boolean;
  created_at: string;
  invoice_item: string | null;
  lr_number?: string | null;
  other_customer_name?: string | null;
  delivered_by: string | null;
  delivery_ref_no: string | null;
  dispatch_number: string | null;
  paid_by?: string | null;
  parts_file_url?: string | null;
  parts_file_confirmed?: boolean | null;
  tick_item_photo: boolean;
  tick_send_tracking: boolean;
  tick_send_invoice: boolean | null;
  tick_sent?: boolean | null;
  tick_return?: boolean | null;
  photo_url?: string | null;
  added_by: string | null;
  unit: string | null;
  unit_price: number | null;
  product: { id: string; name: string; sku: string | null } | null;
  material: { id: string; name: string } | null;
  consumable?: { id: string; name: string } | null;
  print_part_category?: { id: string; name: string } | null;
  delivery_partner?: { id: string; name: string } | null;
  payment_channel?: { id: string; name: string } | null;
  channel: { id: string; name: string } | null;
  customer: { id: string; name: string } | null;
  operator: { id: string; name: string } | null;
};

export const TYPES = ["received", "used", "printed", "sold", "return"] as const;

export const TYPE_LABEL: Record<string, string> = {
  received: "Received",
  used: "Used",
  printed: "Printed",
  sold: "Sold",
  return: "Return",
};

export const TYPE_SWATCH: Record<string, string> = {
  received: "bg-received",
  used: "bg-used",
  printed: "bg-printed",
  sold: "bg-sold",
  return: "bg-return",
};

export const CONDITIONS = ["Resellable", "Damaged", "Repairable"];

// The 5 official online marketplace categories
export const ONLINE_CATEGORIES = ["Amazon", "Pepperfry", "Flipkart", "Claymango", "Website"] as const;

export type DriveFolder = {
  id: string;
  name: string;
  url: string;
};

export const DEFAULT_DRIVE_FOLDERS: DriveFolder[] = [
  {
    id: "print-part-default-0",
    name: "Custom 3D Parts",
    url: "https://drive.google.com/drive/folders/1qsn-EafXAocsohuRp3QTqyq0l_nPFIzv",
  },
  {
    id: "print-part-default-1",
    name: "Lithophanes",
    url: "https://drive.google.com/drive/folders/1tDoU-8kZe1ec6FB7_u3XciIByiXjzc8y",
  },
  {
    id: "print-part-default-2",
    name: "Lamp Base & Bracket Mounts",
    url: "https://drive.google.com/drive/folders/1G-pqJaubabWeBbmba1ecvkufWJ_5bJMv",
  },
  {
    id: "print-part-default-3",
    name: "Architectural Scale Models",
    url: "https://drive.google.com/drive/folders/16t97WiblsWkU3ri2YDXHM56Bh40-hZkf",
  },
  {
    id: "print-part-default-4",
    name: "Industrial Prototyping Parts",
    url: "https://drive.google.com/drive/folders/1-DAI9_pH8Hp9up3tPiYDhwRQ--SvKyy2",
  },
  {
    id: "print-part-default-5",
    name: "Replacement Mechanical Components",
    url: "https://drive.google.com/drive/folders/1ETi92auE7TF8D9b7GALzLUOGZaMnnoAn",
  },
];

export function isOnlineChannel(channelName?: string | null): boolean {
  if (!channelName) return false;
  const clean = channelName.trim().toLowerCase();
  return (
    clean === "amazon" ||
    clean.includes("pepperfry") ||
    clean === "flipkart" ||
    clean === "claymango" ||
    clean === "website"
  );
}

export function isCustom3D(
  row:
    | {
        typology?: string | null;
        print_part_category?: { name?: string | null } | null;
        product?: { name?: string | null; sku?: string | null } | null;
      }
    | null
    | undefined,
): boolean {
  if (!row) return false;
  if (row.typology === "print_parts") return true;
  if (row.print_part_category) return true;
  if (!row.product) return false;
  const name = (row.product.name ?? "").toLowerCase();
  const sku = (row.product.sku ?? "").toLowerCase();
  return name.includes("custom 3d") || name.includes("custom-3d") || sku.includes("custom-3d");
}

const NON_LR_VALUES = new Set([
  "DELHIVERY",
  "LOCAL",
  "ABC",
  "THEIR VEHICLE",
  "SELF",
  "DTDC",
  "BLUEDART",
  "PORTER",
  "SPEED POST",
  "SHIPROCKET",
  "HAND DELIVERY",
  "COURIER",
  "BY HAND",
]);

export function isNonLrCarrier(val?: string | null): boolean {
  if (!val) return false;
  return NON_LR_VALUES.has(val.trim().toUpperCase());
}

export function parseDispatchMeta(row: TxnRow) {
  let meta: {
    tick_sent?: boolean;
    tick_return?: boolean;
    photo_url?: string | null;
    typology?: string;
    lr_number?: string | null;
    delivered_by?: string | null;
    paid_by?: string | null;
    other_customer_name?: string | null;
    parts_file_url?: string | null;
    parts_file_confirmed?: boolean;
  } = {};
  if (row.reason && row.reason.startsWith("{") && row.reason.endsWith("}")) {
    try {
      meta = JSON.parse(row.reason);
    } catch {
      // ignore JSON parse errors
    }
  }

  // Strictly genuine LR Number: never accept carrier names like DELHIVERY, LOCAL, ABC, etc.
  let resolvedLr: string | null = null;
  if (row.lr_number && !isNonLrCarrier(row.lr_number)) {
    resolvedLr = row.lr_number.trim();
  } else if (meta.lr_number && !isNonLrCarrier(meta.lr_number)) {
    resolvedLr = meta.lr_number.trim();
  } else if (row.delivery_ref_no && !isNonLrCarrier(row.delivery_ref_no)) {
    resolvedLr = row.delivery_ref_no.trim();
  }

  // Delivered By: if row.delivered_by / meta.delivered_by is set, use it.
  // Otherwise, if delivery_ref_no was a carrier name ("DELHIVERY", "LOCAL", "ABC"), map it to delivered_by!
  let resolvedDeliveredBy: string | null = null;
  if (row.delivered_by) {
    resolvedDeliveredBy = row.delivered_by.trim();
  } else if (meta.delivered_by) {
    resolvedDeliveredBy = meta.delivered_by.trim();
  } else if (row.delivery_ref_no && isNonLrCarrier(row.delivery_ref_no)) {
    resolvedDeliveredBy = row.delivery_ref_no.trim();
  }

  return {
    tick_sent: row.tick_sent ?? meta.tick_sent ?? false,
    tick_return: row.tick_return ?? meta.tick_return ?? false,
    photo_url: row.photo_url ?? meta.photo_url ?? null,
    typology: (row.typology || meta.typology || "lamps") as "lamps" | "print_parts",
    lr_number: resolvedLr,
    delivered_by: resolvedDeliveredBy,
    paid_by: row.paid_by ?? meta.paid_by ?? null,
    other_customer_name: row.other_customer_name ?? meta.other_customer_name ?? null,
    parts_file_url: row.parts_file_url ?? meta.parts_file_url ?? null,
    parts_file_confirmed: row.parts_file_confirmed ?? meta.parts_file_confirmed ?? false,
  };
}

export function todayISO() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

const MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTHS_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

// Formatted by hand: Intl output differs between the server runtime and the
// browser (ICU data), which breaks hydration.
export function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTHS_SHORT[m! - 1]} ${y}`;
}

export function fmtDayLong(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()];
  return `${weekday}, ${d} ${MONTHS_LONG[m! - 1]} ${y}`;
}

export function fmtQty(n: number) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
}

function groupIN(n: number) {
  const neg = n < 0;
  const s = String(Math.abs(n));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  return (neg ? "-" : "") + grouped;
}

export function fmtMoney(n: number) {
  return "₹" + groupIN(Math.round(n));
}

export function label(row: TxnRow) {
  return (
    row.product?.name ??
    row.print_part_category?.name ??
    row.consumable?.name ??
    row.material?.name ??
    row.notes ??
    "—"
  );
}

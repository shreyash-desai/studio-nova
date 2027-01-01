import { gatedLoad } from "@/lib/gated";
import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, useRef } from "react";
import { getDispatches, updateDispatch, bulkUpdateDispatch, deleteDispatch } from "@/lib/api.functions";
import { AppShell } from "@/components/AppShell";
import { fmtDate, fmtQty, label, isOnlineChannel, parseDispatchMeta, type DriveFolder, type TxnRow } from "@/lib/txn";
import { Camera, Check, ExternalLink, FileText, FolderOpen, Image as ImageIcon, Trash2, X } from "lucide-react";

export const Route = createFileRoute("/dispatches")({
  head: () => ({
    meta: [
      { title: "Dispatch Dashboard · Studio Nova" },
      { name: "description", content: "B2B, Other, and Online marketplace dispatch fulfillment boards." },
    ],
  }),
  loader: () => gatedLoad(getDispatches()),
  errorComponent: ({ error }) => (
    <div className="px-5 py-24 text-center text-sm text-muted-foreground">{(error as any)?.message || String(error)}</div>
  ),
  component: Dispatches,
});

type InvoiceGroup = {
  invoice_item: string;
  rep: TxnRow;
  rows: TxnRow[];
  meta: ReturnType<typeof parseDispatchMeta>;
};

type OnlineOrderGroup = {
  key: string;
  order_number: string;
  channel_name: string;
  rep: TxnRow;
  rows: TxnRow[];
  meta: ReturnType<typeof parseDispatchMeta>;
};

function groupB2BInvoices(rows: TxnRow[]): InvoiceGroup[] {
  const map = new Map<string, TxnRow[]>();

  for (const row of rows) {
    const ch = row.channel?.name || "";
    if (isOnlineChannel(ch)) continue; // Online goes to Board 2
    const key = row.invoice_item?.trim() || `NO-INV-${row.id}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(row);
  }

  return [...map.entries()]
    .map(([invoice_item, groupRows]) => ({
      invoice_item,
      rep: groupRows[0]!,
      rows: groupRows,
      meta: parseDispatchMeta(groupRows[0]!),
    }))
    .sort((a, b) =>
      b.rep.occurred_on !== a.rep.occurred_on
        ? b.rep.occurred_on > a.rep.occurred_on
          ? 1
          : -1
        : a.invoice_item.localeCompare(b.invoice_item),
    );
}

function groupOnlineOrders(rows: TxnRow[]): OnlineOrderGroup[] {
  const map = new Map<string, TxnRow[]>();

  for (const row of rows) {
    const ch = row.channel?.name || "";
    if (!isOnlineChannel(ch)) continue; // B2B goes to Board 1
    const key = row.order_number?.trim() || row.invoice_item?.trim() || `ORDER-${row.id}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(row);
  }

  return [...map.entries()]
    .map(([key, groupRows]) => ({
      key,
      order_number: groupRows[0]!.order_number || key,
      channel_name: groupRows[0]!.channel?.name || "Online",
      rep: groupRows[0]!,
      rows: groupRows,
      meta: parseDispatchMeta(groupRows[0]!),
    }))
    .sort((a, b) =>
      b.rep.occurred_on !== a.rep.occurred_on
        ? b.rep.occurred_on > a.rep.occurred_on
          ? 1
          : -1
        : b.key.localeCompare(a.key),
    );
}

function compressImageFile(file: File, callback: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = (event) => {
    const raw = event.target?.result as string;
    if (!raw) return;
    const img = new Image();
    img.onload = () => {
      const maxDim = 1000;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return callback(raw);
      ctx.drawImage(img, 0, 0, width, height);
      callback(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = () => callback(raw);
    img.src = raw;
  };
  reader.readAsDataURL(file);
}

// Interactive Box Photo Upload Cell with Lightbox preview
function PhotoCell({
  photoUrl,
  onUpload,
  disabled,
}: {
  photoUrl?: string | null;
  onUpload: (dataUrl: string) => void;
  disabled?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showModal, setShowModal] = useState(false);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageFile(file, onUpload);
  }

  return (
    <div className="flex items-center justify-center">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFile}
        className="hidden"
      />

      {photoUrl ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="group relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-md border border-border shadow-xs hover:border-foreground"
          >
            <img src={photoUrl} alt="Parcel" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              <ImageIcon className="h-3 w-3 text-white" />
            </div>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            className="text-[10px] text-muted-foreground hover:text-foreground underline"
          >
            Change
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-input px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
        >
          <Camera className="h-3 w-3" />
          <span>Upload</span>
        </button>
      )}

      {/* Lightbox Modal */}
      {showModal && photoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setShowModal(false)}
        >
          <div className="relative max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl bg-card p-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowModal(false)}
              className="absolute right-4 top-4 rounded-full bg-background/80 p-1.5 text-foreground hover:bg-background"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={photoUrl} alt="Full size box photo" className="max-h-[75vh] w-auto rounded-xl object-contain mx-auto" />
            <p className="mt-2 text-center text-xs text-muted-foreground font-mono">
              Box Photo
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function Dispatches() {
  const { rows, driveFolders = [], isAdmin = false } = Route.useLoaderData() as {
    rows: TxnRow[];
    driveFolders?: DriveFolder[];
    isAdmin?: boolean;
  };
  const router = useRouter();
  const save = useServerFn(updateDispatch);
  const bulkSave = useServerFn(bulkUpdateDispatch);
  const remove = useServerFn(deleteDispatch);

  // Board 1: B2B & Others
  // Board 2: Online Dispatches
  const [board, setBoard] = useState<"b2b" | "online">("b2b");
  const [statusFilter, setStatusFilter] = useState<"pending" | "sent" | "return" | "all">("pending");
  const [onlineChannelFilter, setOnlineChannelFilter] = useState<string>("all");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  // Parts Link Modal state
  const [partsModalGroup, setPartsModalGroup] = useState<InvoiceGroup | null>(null);
  const [partsFileUrlInput, setPartsFileUrlInput] = useState("");

  const b2bGroups = useMemo(() => groupB2BInvoices(rows), [rows]);
  const onlineGroups = useMemo(() => groupOnlineOrders(rows), [rows]);

  // Filter B2B
  const visibleB2B = useMemo(() => {
    return b2bGroups.filter((g) => {
      const isSent = g.meta.tick_sent;
      const isReturn = g.meta.tick_return;
      if (statusFilter === "pending") return !isSent && !isReturn;
      if (statusFilter === "sent") return isSent && !isReturn;
      if (statusFilter === "return") return isReturn;
      return true;
    });
  }, [b2bGroups, statusFilter]);

  // Filter Online
  const visibleOnline = useMemo(() => {
    return onlineGroups.filter((g) => {
      const isSent = g.meta.tick_sent;
      const isReturn = g.meta.tick_return;
      const matchesStatus =
        statusFilter === "pending"
          ? !isSent && !isReturn
          : statusFilter === "sent"
          ? isSent && !isReturn
          : statusFilter === "return"
          ? isReturn
          : true;

      const ch = g.channel_name.toLowerCase();
      const matchesChannel =
        onlineChannelFilter === "all" ? true : ch.includes(onlineChannelFilter.toLowerCase());

      return matchesStatus && matchesChannel;
    });
  }, [onlineGroups, statusFilter, onlineChannelFilter]);

  async function updateField(
    target: { ids?: string[]; invoice_item?: string; id?: string; order_number?: string },
    field: string,
    value: unknown,
  ) {
    const key = target.invoice_item || target.id || target.order_number || "target";
    setSavingKey(key);
    try {
      const payload: Record<string, unknown> = { ...target };
      payload[field] = value;
      if (field === "photo_url") {
        payload["tick_item_photo"] = !!value;
      }
      await save({ data: payload as Parameters<typeof save>[0]["data"] });
      router.invalidate();
    } catch {
      alert("Failed to save dispatch change. Please retry.");
    } finally {
      setSavingKey(null);
    }
  }

  function toggleSelect(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleSelectAll(keys: string[]) {
    setSelectedKeys((prev) => {
      const allSelected = keys.length > 0 && keys.every((k) => prev.has(k));
      if (allSelected) return new Set();
      return new Set(keys);
    });
  }

  async function runBulkTick(patch: {
    tick_sent?: boolean;
    tick_return?: boolean;
    tick_send_invoice?: boolean;
    tick_send_tracking?: boolean;
  }) {
    const targetIds =
      board === "b2b"
        ? visibleB2B.filter((g) => selectedKeys.has(g.invoice_item)).flatMap((g) => g.rows.map((r) => r.id))
        : visibleOnline.filter((o) => selectedKeys.has(o.key)).flatMap((o) => o.rows.map((r) => r.id));

    if (!targetIds.length) return;
    setBulkBusy(true);
    try {
      await bulkSave({ data: { ids: targetIds, ...patch } });
      setSelectedKeys(new Set());
      await router.invalidate();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to bulk update dispatches.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function removeDispatchRow(
    target: { invoice_item?: string; id?: string; order_number?: string },
    labelText: string,
  ) {
    if (!isAdmin) return;
    if (!confirm(`Delete dispatch "${labelText}" permanently? This will completely remove it from Dispatches, Ledger, and Sales.`)) {
      return;
    }
    const key = target.invoice_item || target.id || target.order_number || "target";
    setSavingKey(key);
    try {
      await remove({ data: target });
      await router.invalidate();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete dispatch.");
    } finally {
      setSavingKey(null);
    }
  }

  const onlineCategoriesList = ["Amazon", "Pepperfry", "Flipkart", "Claymango", "Website"];

  return (
    <AppShell
      title="Dispatch Fulfillment Board"
      subtitle="Operational shipping checklists for B2B client consignments and marketplace dispatches."
    >
      {/* Primary Board Switcher */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex rounded-full border border-border p-1 bg-secondary/50 w-fit shadow-xs">
          <button
            type="button"
            onClick={() => {
              setBoard("b2b");
              setSelectedKeys(new Set());
            }}
            className={`flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold transition-all ${
              board === "b2b"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>Dispatches 1: B2B &amp; Others</span>
            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] text-foreground">
              {b2bGroups.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBoard("online");
              setSelectedKeys(new Set());
            }}
            className={`flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold transition-all ${
              board === "online"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>Dispatches 2: Online Dispatches</span>
            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] text-foreground">
              {onlineGroups.length}
            </span>
          </button>
        </div>

        {/* Status Filter Badges */}
        <div className="flex flex-wrap items-center gap-1.5 bg-secondary/40 p-1 rounded-full border border-border/80">
          <button
            type="button"
            onClick={() => setStatusFilter("pending")}
            className={`rounded-full px-3.5 py-1 text-xs font-bold transition-all ${
              statusFilter === "pending"
                ? "bg-amber-500 text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Pending
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("sent")}
            className={`rounded-full px-3.5 py-1 text-xs font-bold transition-all ${
              statusFilter === "sent"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Sent ✓
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("return")}
            className={`rounded-full px-3.5 py-1 text-xs font-bold transition-all ${
              statusFilter === "return"
                ? "bg-rose-600 text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Returns ✗
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`rounded-full px-3.5 py-1 text-xs font-bold transition-all ${
              statusFilter === "all"
                ? "bg-foreground text-background shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All
          </button>
        </div>
      </div>

      {/* Online Category Filter Pills (Board 2) */}
      {board === "online" && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-muted-foreground mr-1">Marketplaces:</span>
          <button
            type="button"
            onClick={() => setOnlineChannelFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-bold transition-all ${
              onlineChannelFilter === "all"
                ? "border-foreground bg-foreground text-background"
                : "border-input text-muted-foreground hover:bg-secondary"
            }`}
          >
            All Channels
          </button>
          {onlineCategoriesList.map((cat) => {
            const active = cat.toLowerCase() === onlineChannelFilter.toLowerCase();
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setOnlineChannelFilter(cat.toLowerCase())}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition-all ${
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-input text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Bulk Tick Actions Bar */}
      {selectedKeys.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground/20 bg-foreground/5 px-4 py-3 shadow-xs">
          <span className="text-xs font-bold text-foreground">
            {selectedKeys.size} {board === "b2b" ? "invoice" : "order"}
            {selectedKeys.size > 1 ? "s" : ""} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {board === "b2b" ? (
              <>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkTick({ tick_sent: true })}
                  className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Mark Product Sent ✓
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkTick({ tick_send_invoice: true })}
                  className="rounded-full bg-foreground px-3.5 py-1.5 text-xs font-bold text-background hover:opacity-90 disabled:opacity-50"
                >
                  Mark Inv Sent ✓
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkTick({ tick_send_tracking: true })}
                  className="rounded-full bg-foreground px-3.5 py-1.5 text-xs font-bold text-background hover:opacity-90 disabled:opacity-50"
                >
                  Mark Trak ID Sent ✓
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkTick({ tick_sent: true })}
                  className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Mark Sent ✓
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkTick({ tick_return: true })}
                  className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Mark Return ✗
                </button>
              </>
            )}
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setSelectedKeys(new Set())}
              className="rounded-full border border-input px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-secondary"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* BOARD 1: B2B & OTHERS (MATCHES IMAGE 2 SPEC) */}
      {board === "b2b" && (
        <div className="panel overflow-x-auto rounded-2xl bg-card border border-border shadow-sm">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-border text-left bg-muted/30">
                <th className="px-3 py-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={
                      visibleB2B.length > 0 &&
                      visibleB2B.every((g) => selectedKeys.has(g.invoice_item))
                    }
                    onChange={() =>
                      toggleSelectAll(visibleB2B.map((g) => g.invoice_item))
                    }
                    title="Select all visible"
                    className="h-4 w-4 cursor-pointer rounded border-input"
                  />
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Typology
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Invoice &amp; Date
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Customer &amp; Delivery Partner
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Products
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  LR Number
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Product Sent
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Inv Sent
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Trak ID Sent
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Box Photo
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Part Photo
                </th>
                <th className="px-4 py-3 text-right" />
              </tr>
            </thead>
            <tbody>
              {visibleB2B.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-16 text-center text-xs text-muted-foreground">
                    No {statusFilter} B2B dispatches found.
                  </td>
                </tr>
              ) : (
                visibleB2B.map((group) => {
                  const rowIds = group.rows.map((r) => r.id);
                  const saving = savingKey === group.invoice_item;
                  const isSent = group.meta.tick_sent;
                  const isReturn = group.meta.tick_return;
                  const isParts = group.meta.typology === "print_parts";

                  return (
                    <tr
                      key={group.invoice_item}
                      className={`border-b border-border/50 hover:bg-secondary/40 transition-colors ${
                        isReturn ? "bg-rose-500/5" : isSent ? "bg-emerald-500/5" : ""
                      }`}
                    >
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedKeys.has(group.invoice_item)}
                          onChange={() => toggleSelect(group.invoice_item)}
                          className="h-4 w-4 cursor-pointer rounded border-input"
                        />
                      </td>
                      {/* Typology Badge: Lamp vs Print Parts */}
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                            isParts
                              ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                              : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                          }`}
                        >
                          {isParts ? "Print Parts" : "Lamps"}
                        </span>
                      </td>

                      {/* Invoice & Date */}
                      <td className="px-4 py-3">
                        <div className="font-semibold font-mono text-xs">{group.invoice_item}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {fmtDate(group.rep.occurred_on)}
                        </div>
                      </td>

                      {/* Customer (via Delivery Partner) */}
                      <td className="px-4 py-3">
                        <div className="font-semibold text-sm">
                          {group.meta.other_customer_name ||
                            group.rep.customer?.name ||
                            group.rep.channel?.name ||
                            "—"}
                        </div>
                        {group.meta.delivered_by || group.rep.delivered_by ? (
                          <div className="text-xs text-muted-foreground mt-0.5">
                            Via: <strong>{group.meta.delivered_by || group.rep.delivered_by}</strong>
                          </div>
                        ) : null}
                        {group.meta.paid_by ? (
                          <div className="text-[11px] text-muted-foreground">Paid: {group.meta.paid_by}</div>
                        ) : null}
                      </td>

                      {/* Products */}
                      <td className="px-4 py-3">
                        <ul className="space-y-0.5">
                          {group.rows.map((r) => (
                            <li key={r.id} className="text-xs">
                              <span className="font-medium">{label(r)}</span>
                              <span className="text-muted-foreground"> × {fmtQty(r.qty)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      {/* LR Number: FETCHED, READ-ONLY, STRICTLY LR NUMBER ONLY */}
                      <td className="px-4 py-3">
                        {group.meta.lr_number ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md font-mono font-bold text-xs bg-secondary/80 border border-border text-foreground shadow-2xs">
                            {group.meta.lr_number}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/50 font-mono text-xs">—</span>
                        )}
                      </td>

                      {/* Product Sent [✓] */}
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSent}
                          onChange={(e) =>
                            updateField({ ids: rowIds, invoice_item: group.invoice_item }, "tick_sent", e.target.checked)
                          }
                          disabled={saving}
                          className="h-4 w-4 cursor-pointer rounded border-input accent-emerald-600"
                        />
                      </td>

                      {/* Inv Sent [✓] */}
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={group.rep.tick_send_invoice || false}
                          onChange={(e) =>
                            updateField(
                              { ids: rowIds, invoice_item: group.invoice_item },
                              "tick_send_invoice",
                              e.target.checked,
                            )
                          }
                          disabled={saving}
                          className="h-4 w-4 cursor-pointer rounded border-input"
                        />
                      </td>

                      {/* Trak ID Sent [✓] */}
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={group.rep.tick_send_tracking || false}
                          onChange={(e) =>
                            updateField(
                              { ids: rowIds, invoice_item: group.invoice_item },
                              "tick_send_tracking",
                              e.target.checked,
                            )
                          }
                          disabled={saving}
                          className="h-4 w-4 cursor-pointer rounded border-input"
                        />
                      </td>

                      {/* Box Photo [✓] */}
                      <td className="px-4 py-3 text-center">
                        <PhotoCell
                          photoUrl={group.meta.photo_url}
                          onUpload={(url) =>
                            updateField({ ids: rowIds, invoice_item: group.invoice_item }, "photo_url", url)
                          }
                          disabled={saving}
                        />
                      </td>

                      {/* ONLY FOR PARTS: Link / File upload & Confirmation Tickbox */}
                      <td className="px-4 py-3 text-center">
                        {isParts ? (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setPartsModalGroup(group);
                                setPartsFileUrlInput(group.meta.parts_file_url || "");
                              }}
                              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold border transition-all ${
                                group.meta.parts_file_url
                                  ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30"
                                  : "border-input text-muted-foreground hover:bg-secondary"
                              }`}
                            >
                              <FileText className="h-3 w-3" />
                              <span>{group.meta.parts_file_url ? "Part Linked" : "Part Photo"}</span>
                            </button>

                            <input
                              type="checkbox"
                              checked={group.meta.parts_file_confirmed || false}
                              onChange={(e) =>
                                updateField(
                                  { invoice_item: group.invoice_item },
                                  "parts_file_confirmed",
                                  e.target.checked,
                                )
                              }
                              disabled={saving}
                              title="Part photo verified checkbox"
                              className="h-4 w-4 cursor-pointer rounded border-input accent-purple-600"
                            />
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Details & Admin Delete */}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to="/dispatch/$invoiceItem"
                            params={{ invoiceItem: encodeURIComponent(group.invoice_item) }}
                            className="rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-foreground hover:text-background transition-all"
                          >
                            Details →
                          </Link>
                          {isAdmin ? (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                removeDispatchRow(
                                  group.invoice_item.startsWith("NO-INV-")
                                    ? { id: group.rep.id }
                                    : { invoice_item: group.invoice_item },
                                  group.invoice_item,
                                )
                              }
                              title="Delete entry permanently (Admin only)"
                              className="rounded-full border border-destructive/30 p-1.5 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-all disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* BOARD 2: ONLINE DISPATCHES (MATCHES IMAGE 2 SPEC) */}
      {board === "online" && (
        <div className="panel overflow-x-auto rounded-2xl bg-card border border-border shadow-sm">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b border-border text-left bg-muted/30">
                <th className="px-3 py-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={
                      visibleOnline.length > 0 &&
                      visibleOnline.every((o) => selectedKeys.has(o.key))
                    }
                    onChange={() =>
                      toggleSelectAll(visibleOnline.map((o) => o.key))
                    }
                    title="Select all visible"
                    className="h-4 w-4 cursor-pointer rounded border-input"
                  />
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Channel ③
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Order No &amp; Date
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Item &amp; Qty
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Tracking ID / AWB
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Box Photo
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Sent ✓
                </th>
                <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                  Return ✗
                </th>
                {isAdmin ? <th className="px-4 py-3 text-right" /> : null}
              </tr>
            </thead>
            <tbody>
              {visibleOnline.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="px-4 py-16 text-center text-xs text-muted-foreground">
                    No online orders found for this filter.
                  </td>
                </tr>
              ) : (
                visibleOnline.map((order) => {
                  const rowIds = order.rows.map((r) => r.id);
                  const saving = savingKey === order.key;
                  const isSent = order.meta.tick_sent;
                  const isReturn = order.meta.tick_return;

                  return (
                    <tr
                      key={order.key}
                      className={`border-b border-border/50 hover:bg-secondary/40 transition-colors ${
                        isReturn ? "bg-rose-500/5" : isSent ? "bg-emerald-500/5" : ""
                      }`}
                    >
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedKeys.has(order.key)}
                          onChange={() => toggleSelect(order.key)}
                          className="h-4 w-4 cursor-pointer rounded border-input"
                        />
                      </td>
                      {/* Marketplace Channel Badge */}
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md bg-foreground px-2.5 py-1 text-xs font-bold text-background shadow-xs">
                          {order.channel_name}
                        </span>
                      </td>

                      {/* Order No & Date */}
                      <td className="px-4 py-3">
                        <div className="font-semibold font-mono text-xs">{order.order_number}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {fmtDate(order.rep.occurred_on)}
                        </div>
                      </td>

                      {/* Item & Qty */}
                      <td className="px-4 py-3">
                        <ul className="space-y-0.5">
                          {order.rows.map((r) => (
                            <li key={r.id} className="text-xs">
                              <span className="font-medium">{label(r)}</span>
                              <span className="text-muted-foreground"> × {fmtQty(r.qty)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      {/* Tracking ID / AWB */}
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          defaultValue={order.rep.dispatch_number || ""}
                          onBlur={(e) => {
                            if (e.target.value !== (order.rep.dispatch_number || "")) {
                              updateField(
                                { order_number: order.order_number, id: order.rep.id },
                                "dispatch_number",
                                e.target.value,
                              );
                            }
                          }}
                          placeholder="AWB / Tracking #"
                          className="w-full max-w-[160px] rounded border border-input bg-background px-2.5 py-1 text-xs font-mono focus:border-foreground focus:outline-none"
                          disabled={saving}
                        />
                      </td>

                      {/* Box Photo */}
                      <td className="px-4 py-3 text-center">
                        <PhotoCell
                          photoUrl={order.meta.photo_url}
                          onUpload={(url) =>
                            updateField(
                              { ids: rowIds, order_number: order.order_number, id: order.rep.id },
                              "photo_url",
                              url,
                            )
                          }
                          disabled={saving}
                        />
                      </td>

                      {/* Sent [✓] */}
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSent}
                          onChange={(e) =>
                            updateField(
                              { ids: rowIds, order_number: order.order_number, id: order.rep.id },
                              "tick_sent",
                              e.target.checked,
                            )
                          }
                          disabled={saving}
                          className="h-4 w-4 cursor-pointer rounded border-input accent-emerald-600"
                        />
                      </td>

                      {/* Return [✓] */}
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isReturn}
                          onChange={(e) =>
                            updateField(
                              { ids: rowIds, order_number: order.order_number, id: order.rep.id },
                              "tick_return",
                              e.target.checked,
                            )
                          }
                          disabled={saving}
                          className="h-4 w-4 cursor-pointer rounded border-input accent-rose-600"
                        />
                      </td>

                      {isAdmin ? (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              removeDispatchRow(
                                order.order_number && !order.order_number.startsWith("ORDER-")
                                  ? { order_number: order.order_number }
                                  : { id: order.rep.id },
                                order.order_number,
                              )
                            }
                            title="Delete entry permanently (Admin only)"
                            className="rounded-full border border-destructive/30 p-1.5 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-all disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PARTS FILE LINK MODAL */}
      {partsModalGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPartsModalGroup(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-sm">3D Print Part Photo / Drive Link</h3>
              <button
                type="button"
                onClick={() => setPartsModalGroup(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground mb-3">
              Upload or link the CAD model, slicing file, or reference photo for invoice{" "}
              <strong>{partsModalGroup.invoice_item}</strong>.
            </p>

            {driveFolders.some((f) => f.url) ? (
              <div className="mb-4 rounded-xl border border-purple-500/20 bg-purple-500/5 p-3 space-y-2">
                <div className="text-[11px] font-bold text-purple-700 dark:text-purple-400 flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Open 3D Print Parts Drive Folder</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {driveFolders
                    .filter((f) => f.url)
                    .map((f) => (
                      <a
                        key={f.id}
                        href={f.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 transition-all"
                      >
                        <span>{f.name}</span>
                        <ExternalLink className="h-2.5 w-2.5 opacity-80" />
                      </a>
                    ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                  File URL or Cloud Link
                </label>
                <input
                  type="url"
                  value={partsFileUrlInput}
                  onChange={(e) => setPartsFileUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="field w-full text-xs font-mono"
                />
              </div>

              {partsFileUrlInput ? (
                <a
                  href={partsFileUrlInput}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary underline"
                >
                  <ExternalLink className="h-3 w-3" /> Test open link in new tab
                </a>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPartsModalGroup(null)}
                  className="rounded-full border border-input px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateField(
                      { invoice_item: partsModalGroup.invoice_item },
                      "parts_file_url",
                      partsFileUrlInput.trim() || null,
                    );
                    setPartsModalGroup(null);
                  }}
                  className="rounded-full bg-foreground px-5 py-2 text-xs font-bold text-background hover:opacity-90"
                >
                  Save File Link
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

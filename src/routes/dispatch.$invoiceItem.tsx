import { gatedLoad } from "@/lib/gated";
import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useRef } from "react";
import { getInvoiceDispatch, updateDispatch } from "@/lib/api.functions";
import { AppShell } from "@/components/AppShell";
import { label, fmtDate, fmtQty, parseDispatchMeta, type DriveFolder, type TxnRow } from "@/lib/txn";
import { Camera, ExternalLink, FileText, FolderOpen, Image as ImageIcon, X } from "lucide-react";

export const Route = createFileRoute("/dispatch/$invoiceItem")({
  head: () => ({ meta: [{ title: "Dispatch Detail · Studio Nova" }] }),
  loader: ({ params }) =>
    gatedLoad(
      getInvoiceDispatch({ data: { invoice_item: decodeURIComponent(params.invoiceItem) } }),
    ),
  errorComponent: ({ error }) => (
    <div className="px-5 py-24 text-center text-sm text-muted-foreground">{(error as any)?.message || String(error)}</div>
  ),
  component: DispatchDetail,
});

function DispatchDetail() {
  const { rows, driveFolders = [] } = Route.useLoaderData() as {
    rows: TxnRow[];
    driveFolders?: DriveFolder[];
  };
  const router = useRouter();
  const save = useServerFn(updateDispatch);

  const rep = rows[0]!;
  const invoiceItem = rep.invoice_item!;
  const initialMeta = parseDispatchMeta(rep);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showPhotoModal, setShowPhotoModal] = useState(false);

  const [dispatchNumber, setDispatchNumber] = useState(rep.dispatch_number || "");
  const [lrNumber, setLrNumber] = useState(initialMeta.lr_number || "");
  const [photo, setPhoto] = useState(rep.tick_item_photo || !!initialMeta.photo_url || false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialMeta.photo_url || null);
  const [partsFileUrl, setPartsFileUrl] = useState<string>(initialMeta.parts_file_url || "");
  const [partsConfirmed, setPartsConfirmed] = useState<boolean>(initialMeta.parts_file_confirmed || false);
  const [sent, setSent] = useState(initialMeta.tick_sent || false);
  const [isReturn, setIsReturn] = useState(initialMeta.tick_return || false);
  const [tracking, setTracking] = useState(rep.tick_send_tracking || false);
  const [invoiceSent, setInvoiceSent] = useState(rep.tick_send_invoice || false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const isParts = initialMeta.typology === "print_parts";

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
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
        const finalUrl = ctx ? (ctx.drawImage(img, 0, 0, width, height), canvas.toDataURL("image/jpeg", 0.75)) : raw;
        setPhotoUrl(finalUrl);
        setPhoto(true);
      };
      img.onerror = () => {
        setPhotoUrl(raw);
        setPhoto(true);
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await save({
        data: {
          invoice_item: invoiceItem,
          dispatch_number: dispatchNumber,
          lr_number: lrNumber,
          tick_item_photo: photo || !!photoUrl,
          photo_url: photoUrl,
          parts_file_url: partsFileUrl,
          parts_file_confirmed: partsConfirmed,
          tick_sent: sent,
          tick_return: isReturn,
          tick_send_tracking: tracking,
          tick_send_invoice: invoiceSent,
        },
      });
      setFlash("Dispatch details saved for all items in this invoice");
      router.invalidate();
      setTimeout(() => setFlash(null), 4000);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Dispatch Detail"
      subtitle={`Invoice ${invoiceItem}`}
      actions={
        <Link
          to="/dispatches"
          className="rounded-full border border-input px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-secondary"
        >
          ← Back to Dispatches
        </Link>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        {/* Left: Invoice & product details */}
        <div className="panel p-6 rounded-2xl bg-card border border-border shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-bold">Invoice Details</h3>
            <span
              className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-bold ${
                isParts
                  ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                  : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
              }`}
            >
              {isParts ? "3D Print Parts" : "Lamps"}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Invoice No.</dt>
            <dd className="font-semibold font-mono">{invoiceItem}</dd>

            <dt className="text-muted-foreground">Date</dt>
            <dd className="font-semibold">{fmtDate(rep.occurred_on)}</dd>

            {initialMeta.other_customer_name || rep.customer?.name ? (
              <>
                <dt className="text-muted-foreground">Customer</dt>
                <dd className="font-semibold">
                  {initialMeta.other_customer_name || rep.customer?.name}
                </dd>
              </>
            ) : null}

            {rep.channel?.name ? (
              <>
                <dt className="text-muted-foreground">Channel</dt>
                <dd className="font-semibold">{rep.channel.name}</dd>
              </>
            ) : null}

            {initialMeta.delivered_by || rep.delivered_by ? (
              <>
                <dt className="text-muted-foreground">Delivered By</dt>
                <dd className="font-semibold">{initialMeta.delivered_by || rep.delivered_by}</dd>
              </>
            ) : null}

            {initialMeta.paid_by ? (
              <>
                <dt className="text-muted-foreground">Payment Channel</dt>
                <dd className="font-semibold">{initialMeta.paid_by}</dd>
              </>
            ) : null}
          </dl>

          {/* Product line items */}
          <h4 className="mt-6 mb-3 text-xs font-bold text-muted-foreground uppercase tracking-wider">
            Items ({rows.length})
          </h4>
          <ul className="divide-y divide-border/60">
            {rows.map((r: TxnRow) => (
              <li key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium">{label(r)}</span>
                  {r.product?.sku ? (
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{r.product.sku}</span>
                  ) : null}
                </div>
                <div className="text-right tabular-nums font-semibold">
                  {fmtQty(r.qty)}
                  {r.unit ? <span className="ml-1 text-muted-foreground font-normal">{r.unit}</span> : null}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex justify-between border-t border-border pt-3 text-sm font-bold">
            <span>Total Quantity</span>
            <span className="tabular-nums">
              {fmtQty(rows.reduce((sum, r) => sum + Number(r.qty), 0))} units
            </span>
          </div>
        </div>

        {/* Right: Dispatch checklist form */}
        <form onSubmit={onSubmit} className="panel p-6 rounded-2xl bg-card border border-border shadow-sm">
          <h3 className="mb-2 font-display text-lg font-bold">Dispatch Checklist & Tracking</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            Changes made here automatically update and synchronise all {rows.length} item
            {rows.length !== 1 ? "s" : ""} on this consignment.
          </p>

          <div className="grid gap-4 sm:grid-cols-2 mb-5">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground block mb-1">
                LR Number (Logistics Receipt)
              </span>
              <p className="field w-full font-mono uppercase" title="LR number is immutable after creation">
                {lrNumber || "—"}
              </p>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground block mb-1">
                Tracking / AWB Number
              </span>
              <p className="field w-full font-mono" title="Tracking ID is immutable after creation">
                {dispatchNumber || "—"}
              </p>
            </label>
          </div>

          {/* Box Photo Upload Section */}
          <div className="mb-5 rounded-xl border border-border p-4 bg-secondary/30">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-foreground block">Box Photo</span>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Take or attach photo of the packaged box before dispatch
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />

              {photoUrl ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPhotoModal(true)}
                    className="h-10 w-10 rounded-lg overflow-hidden border border-border hover:border-foreground"
                  >
                    <img src={photoUrl} alt="Parcel" className="h-full w-full object-cover" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-muted-foreground hover:text-foreground underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-full border border-input px-3.5 py-1.5 text-xs font-bold text-foreground bg-background hover:bg-secondary transition-all"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Upload Photo
                </button>
              )}
            </div>
          </div>

          {/* Parts File / Link Section (if print parts) */}
          {isParts && (
            <div className="mb-5 rounded-xl border border-purple-500/20 bg-purple-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                  <FileText className="h-4 w-4" /> Part Photo / Drive Link (⑦)
                </span>
                <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={partsConfirmed}
                    onChange={(e) => setPartsConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-purple-600"
                  />
                  <span>Part Photo Verified [✓]</span>
                </label>
              </div>

              {driveFolders.some((f) => f.url) ? (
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
                        <FolderOpen className="h-3 w-3" />
                        <span>{f.name}</span>
                        <ExternalLink className="h-2.5 w-2.5 opacity-80" />
                      </a>
                    ))}
                </div>
              ) : null}

              <div>
                <input
                  type="url"
                  value={partsFileUrl}
                  onChange={(e) => setPartsFileUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="field w-full text-xs font-mono"
                />
              </div>

              {partsFileUrl ? (
                <a
                  href={partsFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary underline"
                >
                  <ExternalLink className="h-3 w-3" /> View uploaded parts file in new tab
                </a>
              ) : null}
            </div>
          )}

          {/* Status Checkboxes */}
          <div className="space-y-3 pt-2 border-t border-border/60">
            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-secondary/40 transition-colors">
              <input
                type="checkbox"
                checked={sent}
                onChange={(e) => setSent(e.target.checked)}
                className="h-5 w-5 rounded border-input accent-emerald-600 focus:ring-emerald-600"
              />
              <div>
                <span className="text-sm font-bold text-foreground">Product Sent [✓]</span>
                <p className="text-xs text-muted-foreground">Order packaged and handed over to courier</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-secondary/40 transition-colors">
              <input
                type="checkbox"
                checked={isReturn}
                onChange={(e) => setIsReturn(e.target.checked)}
                className="h-5 w-5 rounded border-input accent-rose-600 focus:ring-rose-600"
              />
              <div>
                <span className="text-sm font-bold text-destructive">Return [✗]</span>
                <p className="text-xs text-muted-foreground">Flag as returned consignment</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-secondary/40 transition-colors">
              <input
                type="checkbox"
                checked={invoiceSent}
                onChange={(e) => setInvoiceSent(e.target.checked)}
                className="h-5 w-5 rounded border-input text-foreground focus:ring-foreground"
              />
              <span className="text-sm font-medium">Invoice Document Sent (Inv Sent)</span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-secondary/40 transition-colors">
              <input
                type="checkbox"
                checked={tracking}
                onChange={(e) => setTracking(e.target.checked)}
                className="h-5 w-5 rounded border-input text-foreground focus:ring-foreground"
              />
              <span className="text-sm font-medium">Tracking Link Sent (Trak ID Sent)</span>
            </label>
          </div>

          <div className="mt-8 flex items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-foreground px-6 py-2.5 text-sm font-bold text-background hover:opacity-90 disabled:opacity-50 shadow-sm transition-all"
            >
              {busy ? "Saving…" : "Save Dispatch Details"}
            </button>
            {flash ? (
              <span
                className={`text-sm font-semibold ${flash.startsWith("Could") ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}
              >
                {flash}
              </span>
            ) : null}
          </div>
        </form>
      </div>

      {/* Full size photo lightbox */}
      {showPhotoModal && photoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setShowPhotoModal(false)}
        >
          <div className="relative max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl bg-card p-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowPhotoModal(false)}
              className="absolute right-4 top-4 rounded-full bg-background/80 p-1.5 text-foreground hover:bg-background"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={photoUrl} alt="Parcel checkout preview" className="max-h-[75vh] w-auto rounded-xl object-contain mx-auto" />
            <p className="mt-2 text-center text-xs text-muted-foreground font-mono">
              Invoice #{invoiceItem} · Parcel Photo
            </p>
          </div>
        </div>
      )}
    </AppShell>
  );
}

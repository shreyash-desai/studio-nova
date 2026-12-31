import { gatedLoad } from "@/lib/gated";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { getMasters, createEntries } from "@/lib/api.functions";
import { AppShell } from "@/components/AppShell";
import { TYPES, TYPE_LABEL, TYPE_SWATCH, CONDITIONS, todayISO, ONLINE_CATEGORIES } from "@/lib/txn";
import { Plus, Trash2, CheckCircle, AlertTriangle, RotateCcw, ExternalLink, FolderOpen } from "lucide-react";

export const Route = createFileRoute("/entry")({
  head: () => ({
    meta: [
      { title: "Daily Log Entry · Studio Nova" },
      {
        name: "description",
        content: "Quick entry for stock received, material usage, printed lamps, sold orders, and returns.",
      },
    ],
  }),
  loader: () => gatedLoad(getMasters()),
  errorComponent: ({ error }) => (
    <div className="px-5 py-24 text-center text-sm text-muted-foreground">{(error as any)?.message || String(error)}</div>
  ),
  component: QuickEntry,
});

type MasterItem = { id: string; name: string; default_unit?: string; unit?: string; drive_url?: string | null };

type EntryLine = {
  _key: string;
  category: "filament" | "consumable" | "lamp" | "part";
  itemId: string;
  qty: string;
  unit: string;
};

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-bold text-foreground flex items-center gap-1">
          {label}
          {required ? <span className="text-destructive font-black text-sm">*</span> : null}
        </span>

      </div>
      <div>{children}</div>
    </label>
  );
}

function QuickEntry() {
  const masters = Route.useLoaderData() as any;
  const router = useRouter();
  const submit = useServerFn(createEntries);

  const [type, setType] = useState<(typeof TYPES)[number]>("received");
  const [isMultiDate, setIsMultiDate] = useState(false);
  const [globalDate, setGlobalDate] = useState(todayISO());

  // Sold & Return Typology: [A] Lamps vs [B] Print parts
  const [typology, setTypology] = useState<"lamps" | "print_parts">("lamps");

  // Channel: B2B vs Other vs Online
  const [soldChannelType, setSoldChannelType] = useState<"b2b" | "other" | "online">("b2b");

  // Common Header Fields
  const [addedBy, setAddedBy] = useState(masters.operatorId || "");

  // B2B & Other Header Fields
  const [customerId, setCustomerId] = useState("");
  const [otherCustomerName, setOtherCustomerName] = useState("");
  const [lrNumber, setLrNumber] = useState("");
  const [invoiceItem, setInvoiceItem] = useState("");
  const [deliveryPartnerId, setDeliveryPartnerId] = useState("");
  const [paymentChannelId, setPaymentChannelId] = useState("");

  // Online Header Fields
  const [onlineChannelId, setOnlineChannelId] = useState("");
  const [orderNumber, setOrderNumber] = useState("");

  // Return specific
  const [condition, setCondition] = useState(CONDITIONS[0]!);
  // 3D Print Parts file/Drive link
  const [partsFileUrl, setPartsFileUrl] = useState("");

  // Items List
  const [lines, setLines] = useState<EntryLine[]>([
    { _key: Math.random().toString(), category: "filament", itemId: "", qty: "", unit: "rolls" },
  ]);

  // Multi-date Mode Groups
  type DateGroup = { _key: string; date: string; lines: EntryLine[] };
  const [dateGroups, setDateGroups] = useState<DateGroup[]>([
    {
      _key: Math.random().toString(),
      date: todayISO(),
      lines: [{ _key: Math.random().toString(), category: "filament", itemId: "", qty: "", unit: "rolls" }],
    },
  ]);

  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Master Lists
  const lampsList: MasterItem[] = masters.products || [];
  const filamentsList: MasterItem[] = masters.materials || [];
  const consumablesList: MasterItem[] = masters.consumables || [];
  const printPartsList: MasterItem[] = masters.printPartCategories || [];
  const customersList: MasterItem[] = masters.customers || [];
  const deliveryPartnersList: MasterItem[] = masters.deliveryPartners || [];
  const paymentChannelsList: MasterItem[] = masters.paymentChannels || [];
  const channelsList: MasterItem[] = masters.channels || [];

  // Filter online channels
  const onlineChannelsList = useMemo(() => {
    return channelsList.filter((c) => {
      const n = c.name.toLowerCase();
      return (
        n.includes("amazon") ||
        n.includes("pepperfry") ||
        n.includes("flipkart") ||
        n.includes("claymango") ||
        n.includes("website")
      );
    });
  }, [channelsList]);

  // Reset form when type changes
  function onSelectType(newType: (typeof TYPES)[number]) {
    setType(newType);
    setError(null);
    setFlash(null);
    const defaultCat: EntryLine["category"] =
      newType === "received" || newType === "used"
        ? "filament"
        : newType === "printed"
        ? "lamp"
        : typology === "lamps"
        ? "lamp"
        : "part";
    const defaultUnit = defaultCat === "filament" ? "rolls" : "pcs";

    setLines([{ _key: Math.random().toString(), category: defaultCat, itemId: "", qty: "", unit: defaultUnit }]);
    setDateGroups([
      {
        _key: Math.random().toString(),
        date: todayISO(),
        lines: [{ _key: Math.random().toString(), category: defaultCat, itemId: "", qty: "", unit: defaultUnit }],
      },
    ]);
  }

  function addLine(categoryOverride?: EntryLine["category"]) {
    let cat: EntryLine["category"] = categoryOverride || "lamp";
    if (type === "received" || type === "used") {
      cat = categoryOverride || "filament";
    } else if (type === "printed") {
      cat = "lamp";
    } else if (type === "sold" || type === "return") {
      cat = typology === "lamps" ? "lamp" : "part";
    }
    const defUnit = cat === "filament" ? "rolls" : "pcs";
    setLines([...lines, { _key: Math.random().toString(), category: cat, itemId: "", qty: "", unit: defUnit }]);
  }

  function clearForm() {
    setCustomerId("");
    setOtherCustomerName("");
    setLrNumber("");
    setInvoiceItem("");
    setDeliveryPartnerId("");
    setPaymentChannelId("");
    setOnlineChannelId("");
    setOrderNumber("");
    setError(null);
    setFlash(null);
    onSelectType(type);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFlash(null);

    // 1. Operator validation (Compulsory on all movement types)
    if (!addedBy) {
      return setError("Added By (Operator)* is compulsory. Please select an operator.");
    }

    // 2. Date validation (Single-date mode)
    if (!isMultiDate && !globalDate) {
      return setError("Date* is compulsory. Please choose an entry date.");
    }

    // 3. Movement & Typology specific header validations
    if (type === "sold" || type === "return") {
      if (typology === "lamps") {
        if (soldChannelType === "b2b") {
          if (!customerId) return setError("Customer (④)* is compulsory for B2B.");
          if (!lrNumber.trim()) return setError("LR* (Logistics Receipt Number) is compulsory for B2B.");
          if (!invoiceItem.trim()) return setError("INV* (Invoice Number) is compulsory for B2B.");
          if (!deliveryPartnerId) return setError("Delivered By* (⑧) is compulsory for B2B.");
        } else if (soldChannelType === "other") {
          if (!otherCustomerName.trim()) return setError("Customer Name* is compulsory for Other channel.");
          if (!lrNumber.trim()) return setError("LR* (Logistics Receipt Number) is compulsory.");
          if (!invoiceItem.trim()) return setError("INV* (Invoice Number) is compulsory.");
          if (!deliveryPartnerId) return setError("Delivered By* (⑧) is compulsory.");
          if (!paymentChannelId) return setError("Paid By* (⑨) is compulsory.");
        } else if (soldChannelType === "online") {
          if (!onlineChannelId) return setError("Online Channel* (③) is compulsory.");
          if (!orderNumber.trim()) return setError("ORDER ID* is compulsory for Online sales.");
          if (!invoiceItem.trim()) return setError("INV* (Invoice Number) is compulsory for Online sales.");
        }
      } else {
        // Print Parts
        if (!customerId) return setError("B2B Customer (④)* is compulsory for 3D Print Parts.");
        if (!lrNumber.trim()) return setError("LR* (Logistics Receipt Number) is compulsory for 3D Print Parts.");
        if (!invoiceItem.trim()) return setError("INV* (Invoice Number) is compulsory for 3D Print Parts.");
        if (!deliveryPartnerId) return setError("Delivered By* (⑧) is compulsory for 3D Print Parts.");
      }

      if (type === "return" && !condition) {
        return setError("Return Condition* (Resellable / Damaged / Repairable) is compulsory.");
      }
    }

    // Determine target channel_id & customer_id
    let resolvedChannelId: string | null = null;
    let resolvedCustomerId: string | null = null;
    let resolvedDeliveredBy: string | null = null;
    let resolvedPaidBy: string | null = null;

    if (type === "sold" || type === "return") {
      if (typology === "lamps") {
        if (soldChannelType === "b2b") {
          const b2bCh = channelsList.find((c) => c.name.toLowerCase() === "b2b");
          resolvedChannelId = b2bCh?.id || null;
          resolvedCustomerId = customerId || null;
        } else if (soldChannelType === "other") {
          const otherCh = channelsList.find((c) => c.name.toLowerCase() === "others" || c.name.toLowerCase() === "other");
          resolvedChannelId = otherCh?.id || null;
          resolvedCustomerId = null;
        } else if (soldChannelType === "online") {
          resolvedChannelId = onlineChannelId || null;
          resolvedCustomerId = null;
        }
      } else {
        // Print parts default channel is B2B
        const b2bCh = channelsList.find((c) => c.name.toLowerCase() === "b2b");
        resolvedChannelId = b2bCh?.id || null;
        resolvedCustomerId = customerId || null;
      }

      const dp = deliveryPartnersList.find((p) => p.id === deliveryPartnerId);
      if (dp) resolvedDeliveredBy = dp.name;

      const pc = paymentChannelsList.find((p) => p.id === paymentChannelId);
      if (pc) resolvedPaidBy = pc.name;
    }

    const payload: any[] = [];

    if (isMultiDate) {
      for (const group of dateGroups) {
        if (!group.date) return setError("Date* is compulsory for all date groups.");
        if (!group.lines.length) return setError(`Please add at least one item line for date ${group.date}.`);
        for (let i = 0; i < group.lines.length; i++) {
          const l = group.lines[i]!;
          if (!l.itemId) return setError(`Item selection* is compulsory on row ${i + 1} for date ${group.date}.`);
          if (!l.qty || isNaN(Number(l.qty)) || Number(l.qty) <= 0) {
            return setError(`A positive quantity* is compulsory on row ${i + 1} for date ${group.date}.`);
          }
        }

        for (const line of group.lines) {
          const fallbackName =
            line.category === "consumable"
              ? consumablesList.find((c) => c.id === line.itemId)?.name || null
              : line.category === "part"
              ? printPartsList.find((p) => p.id === line.itemId)?.name || null
              : null;
          payload.push({
            type,
            typology,
            occurred_on: group.date,
            added_by: addedBy || null,
            product_id: line.category === "lamp" ? line.itemId : null,
            material_id: line.category === "filament" ? line.itemId : null,
            consumable_id: line.category === "consumable" ? line.itemId : null,
            print_part_category_id: line.category === "part" ? line.itemId : null,
            notes: fallbackName,
            qty: Number(line.qty),
            unit: line.unit || null,
            channel_id: resolvedChannelId,
            customer_id: resolvedCustomerId,
            other_customer_name: soldChannelType === "other" ? otherCustomerName : null,
            order_number: soldChannelType === "online" ? orderNumber : null,
            invoice_item: invoiceItem.trim() || null,
            lr_number: lrNumber.trim() || null,
            delivery_ref_no: lrNumber.trim() || null,
            delivery_partner_id: deliveryPartnerId || null,
            delivered_by: resolvedDeliveredBy,
            payment_channel_id: paymentChannelId || null,
            paid_by: resolvedPaidBy,
            parts_file_url: typology === "print_parts" && partsFileUrl.trim() ? partsFileUrl.trim() : null,
            condition: type === "return" ? condition : null,
          });
        }
      }
    } else {
      if (!lines.length) return setError("Please add at least one item line.");
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i]!;
        if (!l.itemId) return setError(`Item selection* is compulsory on row ${i + 1}.`);
        if (!l.qty || isNaN(Number(l.qty)) || Number(l.qty) <= 0) {
          return setError(`A positive quantity* is compulsory on row ${i + 1}.`);
        }
      }

      for (const line of lines) {
        const fallbackName =
          line.category === "consumable"
            ? consumablesList.find((c) => c.id === line.itemId)?.name || null
            : line.category === "part"
            ? printPartsList.find((p) => p.id === line.itemId)?.name || null
            : null;
        payload.push({
          type,
          typology,
          occurred_on: globalDate,
          added_by: addedBy || null,
          product_id: line.category === "lamp" ? line.itemId : null,
          material_id: line.category === "filament" ? line.itemId : null,
          consumable_id: line.category === "consumable" ? line.itemId : null,
          print_part_category_id: line.category === "part" ? line.itemId : null,
          notes: fallbackName,
          qty: Number(line.qty),
          unit: line.unit || null,
          channel_id: resolvedChannelId,
          customer_id: resolvedCustomerId,
          other_customer_name: soldChannelType === "other" ? otherCustomerName : null,
          order_number: soldChannelType === "online" ? orderNumber : null,
          invoice_item: invoiceItem.trim() || null,
          lr_number: lrNumber.trim() || null,
          delivery_ref_no: lrNumber.trim() || null,
          delivery_partner_id: deliveryPartnerId || null,
          delivered_by: resolvedDeliveredBy,
          payment_channel_id: paymentChannelId || null,
          paid_by: resolvedPaidBy,
          parts_file_url: typology === "print_parts" && partsFileUrl.trim() ? partsFileUrl.trim() : null,
          condition: type === "return" ? condition : null,
        });
      }
    }

    setBusy(true);
    try {
      await submit({ data: payload });
      setFlash(`✓ Successfully recorded ${payload.length} ${TYPE_LABEL[type]} line${payload.length > 1 ? "s" : ""}!`);
      clearForm();
      router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record entry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Studio Entry Keeper"
      subtitle="Log factory stock received, materials used, output printed, sales, and customer returns."
    >
      {/* 5 Primary Movement Type Badges */}
      <div className="flex flex-wrap gap-2 mb-6">
        {TYPES.map((t) => {
          const isSelected = type === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => onSelectType(t)}
              className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-all shadow-sm ${
                isSelected
                  ? "border-foreground bg-foreground text-background scale-105"
                  : "border-input text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${TYPE_SWATCH[t]}`} />
              <span>{TYPE_LABEL[t]}</span>
            </button>
          );
        })}
      </div>

      {/* Success / Flash Message */}
      {flash ? (
        <div className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-sm">
          <CheckCircle className="h-5 w-5 shrink-0" />
          {flash}
        </div>
      ) : null}

      {/* Error Message */}
      {error ? (
        <div className="mb-5 flex items-center gap-2 rounded-xl bg-destructive/10 p-4 text-sm font-semibold text-destructive border border-destructive/20 shadow-sm">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="max-w-4xl space-y-6">
        {/* Date Mode Toggle */}
        <div className="flex items-center justify-between px-1">
          <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isMultiDate}
              onChange={(e) => setIsMultiDate(e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Multiple Dates Entry Mode
          </label>
          <span className="text-xs text-muted-foreground font-mono">
            {type.toUpperCase()} · {typology.toUpperCase()}
          </span>
        </div>

        {/* SECTION 1: HEADER & CLASSIFICATION */}
        <div className="panel p-6 rounded-2xl bg-card border border-border shadow-sm space-y-5">
          <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
            1. Movement & Dispatch Specification
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Global Date (Single date mode) */}
            {!isMultiDate && (
              <Field label="Date" required>
                <input
                  type="date"
                  value={globalDate}
                  onChange={(e) => setGlobalDate(e.target.value)}
                  className="field w-full font-medium"
                  required
                />
              </Field>
            )}

            {/* Added by (Locked to logged-in operator) */}
            <Field label="Added By (Operator)" required>
              <input
                type="text"
                value={
                  masters.operatorName ||
                  ((masters.operators as MasterItem[]) || []).find((o) => o.id === addedBy)?.name ||
                  "Current Operator"
                }
                disabled
                readOnly
                className="field w-full font-bold disabled:opacity-80 disabled:bg-secondary disabled:cursor-not-allowed"
              />
            </Field>

            {/* SOLD or RETURN: Typology selector */}
            {(type === "sold" || type === "return") && (
              <Field label="(Typology) Selection" required>
                <select
                  value={typology}
                  onChange={(e) => {
                    const next = e.target.value as "lamps" | "print_parts";
                    setTypology(next);
                    setLines([
                      {
                        _key: Math.random().toString(),
                        category: next === "lamps" ? "lamp" : "part",
                        itemId: "",
                        qty: "",
                        unit: "pcs",
                      },
                    ]);
                  }}
                  className="field w-full font-bold bg-primary/5 border-primary/30"
                >
                  <option value="lamps">[A] Lamps (Finished Products)</option>
                  <option value="print_parts">[B] Print Parts (3D Printed Parts)</option>
                </select>
              </Field>
            )}
          </div>

          {/* SOLD or RETURN: Lamps Channel Selection */}
          {(type === "sold" || type === "return") && typology === "lamps" && (
            <div className="pt-2 border-t border-border/60">
              <span className="text-xs font-semibold text-muted-foreground block mb-2">
                (B) Channel Category:
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSoldChannelType("b2b")}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all border ${
                    soldChannelType === "b2b"
                      ? "bg-foreground text-background border-foreground shadow-sm"
                      : "bg-secondary/50 text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  B2B (Customers & Invoices)
                </button>
                <button
                  type="button"
                  onClick={() => setSoldChannelType("other")}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all border ${
                    soldChannelType === "other"
                      ? "bg-foreground text-background border-foreground shadow-sm"
                      : "bg-secondary/50 text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  Other (Direct Clients & Cash/UPI)
                </button>
                <button
                  type="button"
                  onClick={() => setSoldChannelType("online")}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all border ${
                    soldChannelType === "online"
                      ? "bg-foreground text-background border-foreground shadow-sm"
                      : "bg-secondary/50 text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  Online (Amazon, Flipkart, Pepperfry, Claymango, Website)
                </button>
              </div>
            </div>
          )}

          {/* DYNAMIC FORM FIELDS BY CHANNEL / TYPOLOGY */}
          {(type === "sold" || type === "return") && (
            <div className="pt-3 border-t border-border/60">
              {/* CASE 1: Lamps -> B2B */}
              {typology === "lamps" && soldChannelType === "b2b" && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Customer (④)" required>
                    <select
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      className="field w-full font-medium"
                      required
                    >
                      <option value="">Select B2B Customer…</option>
                      {customersList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="LR* (Logistics Receipt)" required>
                    <input
                      value={lrNumber}
                      onChange={(e) => setLrNumber(e.target.value)}
                      placeholder="LR-00000"
                      className="field w-full font-mono uppercase"
                      required
                    />
                  </Field>

                  <Field label="INV* (Invoice Number)" required>
                    <input
                      value={invoiceItem}
                      onChange={(e) => setInvoiceItem(e.target.value)}
                      placeholder="INV-00000"
                      className="field w-full font-mono uppercase"
                      required
                    />
                  </Field>

                  <Field label="Delivered By* (⑧)" required>
                    <select
                      value={deliveryPartnerId}
                      onChange={(e) => setDeliveryPartnerId(e.target.value)}
                      className="field w-full font-medium"
                      required
                    >
                      <option value="">Select Partner…</option>
                      {deliveryPartnersList.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {/* CASE 2: Lamps -> Other */}
              {typology === "lamps" && soldChannelType === "other" && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <Field label="Name* (Client / Buyer)" required>
                    <input
                      value={otherCustomerName}
                      onChange={(e) => setOtherCustomerName(e.target.value)}
                      placeholder="Customer Name"
                      className="field w-full font-medium"
                      required
                    />
                  </Field>

                  <Field label="LR* (Logistics Receipt)" required>
                    <input
                      value={lrNumber}
                      onChange={(e) => setLrNumber(e.target.value)}
                      placeholder="LR-00000"
                      className="field w-full font-mono uppercase"
                      required
                    />
                  </Field>

                  <Field label="INV* (Invoice Number)" required>
                    <input
                      value={invoiceItem}
                      onChange={(e) => setInvoiceItem(e.target.value)}
                      placeholder="INV-00000"
                      className="field w-full font-mono uppercase"
                      required
                    />
                  </Field>

                  <Field label="Delivered By* (⑧)" required>
                    <select
                      value={deliveryPartnerId}
                      onChange={(e) => setDeliveryPartnerId(e.target.value)}
                      className="field w-full font-medium"
                      required
                    >
                      <option value="">Select Partner…</option>
                      {deliveryPartnersList.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.name}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Paid By* (⑨)" required>
                    <select
                      value={paymentChannelId}
                      onChange={(e) => setPaymentChannelId(e.target.value)}
                      className="field w-full font-medium"
                      required
                    >
                      <option value="">Select Channel…</option>
                      {paymentChannelsList.map((pc) => (
                        <option key={pc.id} value={pc.id}>
                          {pc.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {/* CASE 3: Lamps -> Online */}
              {typology === "lamps" && soldChannelType === "online" && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Online Channel* (③)" required>
                    <select
                      value={onlineChannelId}
                      onChange={(e) => setOnlineChannelId(e.target.value)}
                      className="field w-full font-medium"
                      required
                    >
                      <option value="">Select Marketplace…</option>
                      {onlineChannelsList.map((oc) => (
                        <option key={oc.id} value={oc.id}>
                          {oc.name}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="ORDER ID*" required>
                    <input
                      value={orderNumber}
                      onChange={(e) => setOrderNumber(e.target.value)}
                      placeholder="e.g. 405-1234567-8901234"
                      className="field w-full font-mono"
                      required
                    />
                  </Field>

                  <Field label="INV* (Invoice Number)" required>
                    <input
                      value={invoiceItem}
                      onChange={(e) => setInvoiceItem(e.target.value)}
                      placeholder="INV-00000"
                      className="field w-full font-mono uppercase"
                      required
                    />
                  </Field>
                </div>
              )}

              {/* CASE 4: Typology = Print Parts (Always B2B) */}
              {typology === "print_parts" && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label="B2B Customer* (④)" required>
                      <select
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                        className="field w-full font-medium"
                        required
                      >
                        <option value="">Select B2B Customer…</option>
                        {customersList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="LR* (Logistics Receipt)" required>
                      <input
                        value={lrNumber}
                        onChange={(e) => setLrNumber(e.target.value)}
                        placeholder="LR-00000"
                        className="field w-full font-mono uppercase"
                        required
                      />
                    </Field>

                    <Field label="INV* (Invoice Number)" required>
                      <input
                        value={invoiceItem}
                        onChange={(e) => setInvoiceItem(e.target.value)}
                        placeholder="INV-00000"
                        className="field w-full font-mono uppercase"
                        required
                      />
                    </Field>

                    <Field label="Delivered By* (⑧)" required>
                      <select
                        value={deliveryPartnerId}
                        onChange={(e) => setDeliveryPartnerId(e.target.value)}
                        className="field w-full font-medium"
                        required
                      >
                        <option value="">Select Partner…</option>
                        {deliveryPartnersList.map((dp) => (
                          <option key={dp.id} value={dp.id}>
                            {dp.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  {/* 3D Print Parts Google Drive Links & File Attachment */}
                  <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-4 space-y-3">
                    <div>
                      <span className="text-xs font-bold text-purple-700 dark:text-purple-400 flex items-center gap-1.5">
                        <FolderOpen className="h-3.5 w-3.5" /> 3D Print Parts Google Drive Folders
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Open the category folder in Google Drive to upload STL/3MF/reference files, then paste the link below.
                      </p>
                    </div>

                    {(() => {
                      const driveLinks = (masters.driveFolders || []).filter((f: any) => f.url);
                      const partLinks = printPartsList.filter((p) => p.drive_url);
                      return driveLinks.length || partLinks.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {partLinks.map((p) => (
                            <a
                              key={p.id}
                              href={p.drive_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-background px-2.5 py-1 text-[11px] font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10"
                            >
                              <span>{p.name}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ))}
                          {driveLinks
                            .filter((d: any) => !partLinks.some((p) => p.name.toLowerCase() === String(d.name).toLowerCase()))
                            .map((d: any) => (
                              <a
                                key={d.id}
                                href={d.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-background px-2.5 py-1 text-[11px] font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10"
                              >
                                <span>{d.name}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            ))}
                        </div>
                      ) : null;
                    })()}

                    <Field label="3D Print Parts File / Drive Link (Optional)">
                      <input
                        type="url"
                        value={partsFileUrl}
                        onChange={(e) => setPartsFileUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="field w-full text-xs font-mono"
                      />
                    </Field>
                  </div>
                </div>
              )}

              {/* RETURN: Condition dropdown */}
              {type === "return" && (
                <div className="mt-4 pt-3 border-t border-border/60 max-w-xs">
                  <Field label="Return Condition (▼)" required>
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      className="field w-full font-bold"
                    >
                      <option value="Resellable">Resellable</option>
                      <option value="Damaged">Damaged</option>
                      <option value="Repairable">Repairable</option>
                    </select>
                  </Field>
                </div>
              )}
            </div>
          )}
        </div>

        {/* SECTION 2: ITEMS LIST */}
        <div className="panel p-6 rounded-2xl bg-card border border-border shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
              2. Items to Log ({lines.length})
            </h2>

            {/* Quick Line Adders */}
            <div className="flex items-center gap-2">
              {type === "received" ? (
                <>
                  <button
                    type="button"
                    onClick={() => addLine("filament")}
                    className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
                  >
                    <Plus className="h-3 w-3" /> + Filament (②)
                  </button>
                  <button
                    type="button"
                    onClick={() => addLine("consumable")}
                    className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
                  >
                    <Plus className="h-3 w-3" /> + Consumable (⑥)
                  </button>
                </>
              ) : type === "used" ? (
                <button
                  type="button"
                  onClick={() => addLine("filament")}
                  className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
                >
                  <Plus className="h-3 w-3" /> + Filament Line
                </button>
              ) : type === "printed" ? (
                <button
                  type="button"
                  onClick={() => addLine("lamp")}
                  className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
                >
                  <Plus className="h-3 w-3" /> + Lamp Line
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => addLine()}
                  className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
                >
                  <Plus className="h-3 w-3" /> + Add Item
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {lines.map((line, idx) => {
              // Determine item choices
              let choices: MasterItem[] = lampsList;
              let labelText = "Lamp ①";

              if (line.category === "filament") {
                choices = filamentsList;
                labelText = "Filament ②";
              } else if (line.category === "consumable") {
                choices = consumablesList;
                labelText = "Consumable ⑥";
              } else if (line.category === "part") {
                choices = printPartsList;
                labelText = "Print Part Category ⑦";
              }

              return (
                <div
                  key={line._key}
                  className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-3.5 bg-background relative group"
                >
                  {/* Category switcher if received */}
                  {type === "received" && (
                    <div className="w-32">
                      <Field label="Category">
                        <select
                          value={line.category}
                          onChange={(e) => {
                            const newLines = [...lines];
                            const cat = e.target.value as "filament" | "consumable";
                            newLines[idx]!.category = cat;
                            newLines[idx]!.itemId = "";
                            newLines[idx]!.unit = cat === "filament" ? "rolls" : "pcs";
                            setLines(newLines);
                          }}
                          className="field w-full text-xs font-bold"
                        >
                          <option value="filament">Filament ②</option>
                          <option value="consumable">Consumable ⑥</option>
                        </select>
                      </Field>
                    </div>
                  )}

                  {/* Item Dropdown */}
                  <div className="flex-1 min-w-[220px]">
                    <Field label={labelText} required>
                      <select
                        value={line.itemId}
                        onChange={(e) => {
                          const newLines = [...lines];
                          const it = choices.find((c) => c.id === e.target.value);
                          newLines[idx]!.itemId = e.target.value;
                          if (it?.default_unit || it?.unit) {
                            newLines[idx]!.unit = it.default_unit || it.unit || "pcs";
                          }
                          setLines(newLines);
                        }}
                        className="field w-full font-medium"
                        required
                      >
                        <option value="">Select {labelText}…</option>
                        {choices.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  {/* Quantity Input */}
                  <div className="w-28">
                    <Field label="Quantity *" required>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        value={line.qty}
                        onChange={(e) => {
                          const newLines = [...lines];
                          newLines[idx]!.qty = e.target.value;
                          setLines(newLines);
                        }}
                        placeholder="0"
                        className="field w-full font-mono text-base font-bold"
                        required
                      />
                    </Field>
                  </div>

                  {/* Unit badge / selector */}
                  <div className="w-24">
                    <Field label="Unit">
                      <select
                        value={line.unit}
                        onChange={(e) => {
                          const newLines = [...lines];
                          newLines[idx]!.unit = e.target.value;
                          setLines(newLines);
                        }}
                        className="field w-full text-xs font-mono"
                      >
                        <option value="pcs">pcs</option>
                        <option value="rolls">rolls</option>
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="metres">metres</option>
                        <option value="sets">sets</option>
                      </select>
                    </Field>
                  </div>

                  {/* Delete button */}
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((l) => l._key !== line._key))}
                      className="p-2.5 rounded-lg border border-destructive/20 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-all"
                      title="Remove line"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ACTION BUTTONS: [Save] [Clear] */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded-full bg-foreground py-3 text-sm font-bold text-background shadow-lg hover:opacity-90 disabled:opacity-50 transition-all"
          >
            {busy ? "Saving Entry..." : `Save ${TYPE_LABEL[type]} Entry`}
          </button>

          <button
            type="button"
            onClick={clearForm}
            className="flex items-center gap-1.5 rounded-full border border-input px-6 py-3 text-sm font-bold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all"
          >
            <RotateCcw className="h-4 w-4" />
            Clear
          </button>
        </div>
      </form>
    </AppShell>
  );
}

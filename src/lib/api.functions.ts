import { createServerFn } from "@tanstack/react-start";

const DEFAULT_CONSUMABLES = [
  "Packaging Box - Large",
  "Packaging Box - Medium",
  "Packaging Box - Small",
  "Bubble Wrap Roll",
  "Brown Packing Tape",
  "Fragile Packing Tape",
  "E27 Lamp Holder / Socket",
  "2-Pin Power Cable with Switch",
  "LED Bulb 9W Warm White",
  "M3 Screws & Nuts Kit",
].map((name, i) => ({
  id: `consumable-default-${i}`,
  name,
  default_unit: name.includes("Tape") || name.includes("Wrap") ? "rolls" : "pcs",
  active: true,
}));

const DEFAULT_PRINT_PARTS = [
  "Custom 3D Parts",
  "Lithophanes",
  "Lamp Base & Bracket Mounts",
  "Architectural Scale Models",
  "Industrial Prototyping Parts",
  "Replacement Mechanical Components",
].map((name, i) => ({ id: `print-part-default-${i}`, name, active: true }));

const DEFAULT_DELIVERY_PARTNERS = [
  "Delhivery",
  "Blue Dart",
  "DTDC",
  "VRL Logistics",
  "Trackon Couriers",
  "Porter",
  "Local Courier / Hand Delivery",
].map((name, i) => ({ id: `delivery-partner-default-${i}`, name, active: true }));

const DEFAULT_PAYMENT_CHANNELS = [
  "Bank Transfer / NEFT / RTGS",
  "UPI / GPay / PhonePe",
  "Cash on Delivery (COD)",
  "Cash in Hand",
  "Cheque Payment",
  "Razorpay / Online Gateway",
].map((name, i) => ({ id: `payment-channel-default-${i}`, name, active: true }));

const EXTENDED_MASTER_DEFAULTS: Record<string, import("./ledger.server").CatalogItem[]> = {
  consumables: DEFAULT_CONSUMABLES,
  print_part_categories: DEFAULT_PRINT_PARTS,
  delivery_partners: DEFAULT_DELIVERY_PARTNERS,
  payment_channels: DEFAULT_PAYMENT_CHANNELS,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function cleanUuid(val?: string | null): string | null {
  return val && UUID_RE.test(val.trim()) ? val.trim() : null;
}

export const getPublicOperators = createServerFn({ method: "GET" }).handler(async () => {
  const { db } = await import("./gate.server");
  const client = await db();
  const { data, error } = await client.from("operators").select("id, name, role").eq("active", true).order("name");
  if (error) {
    console.error("Supabase Error in getPublicOperators:", error);
    throw new Error("Unable to load operators. Please check the database configuration.");
  }
  return { operators: data ?? [] };
});

export const unlockSite = createServerFn({ method: "POST" })
  .validator((data: { password: string; operatorId: string; operatorName: string; operatorRole: string }) => data)
  .handler(async ({ data }) => {
    const { getGateSession, verifyOperatorPassword, db } = await import("./gate.server");
    const client = await db();
    const { data: op } = await client
      .from("operators")
      .select("id, name, role, active")
      .eq("id", data.operatorId)
      .single();
    if (!op || !op.active) {
      return { ok: false as const };
    }
    const valid = await verifyOperatorPassword(op.id, op.role, data.password);
    if (!valid) {
      return { ok: false as const };
    }
    const session = await getGateSession();
    await session.update({
      unlocked: true,
      operatorId: op.id,
      operatorName: op.name,
      operatorRole: op.role,
    });
    return { ok: true as const };
  });

export const updateOperatorPassword = createServerFn({ method: "POST" })
  .validator((data: { userId: string; newPassword: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, setOperatorPassword } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only admin can change staff passwords");
    }
    if (!data.userId) throw new Error("User ID required");
    if (!data.newPassword || data.newPassword.trim().length < 4) {
      throw new Error("Password must be at least 4 characters");
    }
    await setOperatorPassword(data.userId, data.newPassword.trim());
    await logAudit("update", "operator", data.userId, { by: session.data.operatorName, passwordUpdated: true });
    return { ok: true as const };
  });

export const updateAdminPassword = createServerFn({ method: "POST" })
  .validator((data: { newPassword: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, setDynamicPassword } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin has the power to change the site password.");
    }
    if (!data.newPassword || data.newPassword.trim().length < 4) {
      throw new Error("Password must be at least 4 characters long.");
    }
    await setDynamicPassword(data.newPassword.trim());
    await logAudit("update", "system", "site_password", { by: session.data.operatorName });
    return { ok: true as const };
  });

export const lockSite = createServerFn({ method: "POST" }).handler(async () => {
  const { getGateSession } = await import("./gate.server");
  const session = await getGateSession();
  await session.clear();
  return { ok: true as const };
});

export const getMasters = createServerFn({ method: "GET" }).handler(async () => {
  const { requireUnlocked, db } = await import("./gate.server");
  const session = await requireUnlocked();
  const client = await db();

  const [productsRes, materialsRes, channelsRes, customersRes, operatorsRes, bomRes, consumablesRes, printPartsRes, deliveryPartnersRes, paymentChannelsRes] = await Promise.all([
    client.from("products").select("*").order("name"),
    client.from("materials").select("*").order("name"),
    client.from("channels").select("*").order("name"),
    client.from("customers").select("*").order("name"),
    client.from("operators").select("*").order("name"),
    client.from("bom_lines").select("id, qty, unit, product:products(id,name), material:materials(id,name)").order("created_at"),
    client.from("consumables" as any).select("*").order("name"),
    client.from("print_part_categories" as any).select("*").order("name"),
    client.from("delivery_partners" as any).select("*").order("name"),
    client.from("payment_channels" as any).select("*").order("name"),
  ]);

  // Fallback seed data for core master tables if empty
  let products: any[] = (productsRes.data as any) ?? [];
  if (productsRes.error || !products.length) {
    products = [
      { id: "product-default-0", name: "Standard Lamp", sku: "LAMP-STD", variant: null, size: null, active: true },
      { id: "product-default-1", name: "LED Spotlight", sku: "LED-SPOT", variant: null, size: null, active: true },
    ];
  }

  let materials: any[] = (materialsRes.data as any) ?? [];
  if (materialsRes.error || !materials.length) {
    materials = [
      { id: "material-default-0", name: "Aluminum", default_unit: "kg", active: true },
      { id: "material-default-1", name: "Glass", default_unit: "pcs", active: true },
    ];
  }

  let channels: any[] = (channelsRes.data as any) ?? [];
  if (channelsRes.error || !channels.length) {
    channels = [
      { id: "channel-default-0", name: "Online Store", active: true },
      { id: "channel-default-1", name: "Wholesale", active: true },
    ];
  }

  let customers: any[] = (customersRes.data as any) ?? [];
  if (customersRes.error || !customers.length) {
    customers = [
      { id: "customer-default-0", name: "Acme Corp", active: true },
      { id: "customer-default-1", name: "Beta LLC", active: true },
    ];
  }

  let operators: any[] = (operatorsRes.data as any) ?? [];
  if (operatorsRes.error || !operators.length) {
    operators = [
      { id: "operator-default-0", name: "Admin User", role: "admin", active: true },
      { id: "operator-default-1", name: "Staff User", role: "staff", active: true },
    ];
  }

  const { getStoredDriveFolders, getPrintPartDriveLinks, getStoredCatalog } = await import("./ledger.server");
  const [driveFolders, partDriveLinks, storedConsumables, storedPrintParts, storedDeliveryPartners, storedPaymentChannels] =
    await Promise.all([
      getStoredDriveFolders(),
      getPrintPartDriveLinks(),
      consumablesRes.error || !consumablesRes.data?.length
        ? getStoredCatalog("consumables", DEFAULT_CONSUMABLES)
        : Promise.resolve(null),
      printPartsRes.error || !printPartsRes.data?.length
        ? getStoredCatalog("print_part_categories", DEFAULT_PRINT_PARTS)
        : Promise.resolve(null),
      deliveryPartnersRes.error || !deliveryPartnersRes.data?.length
        ? getStoredCatalog("delivery_partners", DEFAULT_DELIVERY_PARTNERS)
        : Promise.resolve(null),
      paymentChannelsRes.error || !paymentChannelsRes.data?.length
        ? getStoredCatalog("payment_channels", DEFAULT_PAYMENT_CHANNELS)
        : Promise.resolve(null),
    ]);

  const consumables: any[] = storedConsumables ?? (consumablesRes.data as any) ?? DEFAULT_CONSUMABLES;
  const printPartCategories: any[] = storedPrintParts ?? (printPartsRes.data as any) ?? DEFAULT_PRINT_PARTS;
  const deliveryPartners: any[] = storedDeliveryPartners ?? (deliveryPartnersRes.data as any) ?? DEFAULT_DELIVERY_PARTNERS;
  const paymentChannels: any[] = storedPaymentChannels ?? (paymentChannelsRes.data as any) ?? DEFAULT_PAYMENT_CHANNELS;

  const hydratedPrintParts = printPartCategories.map((p: any) => ({
    ...p,
    drive_url: partDriveLinks[p.id] || partDriveLinks[String(p.name || "").toLowerCase()] || null,
  }));

  return {
    products,
    materials: materials.map((m:any) => ({ ...m, unit: m.default_unit })),
    channels,
    customers,
    operators,
    bom: bomRes.data ?? [],
    consumables,
    printPartCategories: hydratedPrintParts,
    deliveryPartners,
    paymentChannels,
    driveFolders,
    operatorId: session.data.operatorId,
    operatorName: session.data.operatorName,
    operatorRole: session.data.operatorRole,
  };
});

export const createEntry = createServerFn({ method: "POST" })
  .validator((data: import("./ledger.server").EntryInput) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { nextRef, logAudit, todayISO } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (!data.qty || Number(data.qty) <= 0) throw new Error("Quantity must be greater than zero");
    const client = await db();
    const ref = await nextRef("TXN");

    const meta: Record<string, unknown> = {};
    if (data.typology) meta["typology"] = data.typology;
    if (data.lr_number) meta["lr_number"] = data.lr_number;
    if (data.other_customer_name) meta["other_customer_name"] = data.other_customer_name;
    if (data.paid_by) meta["paid_by"] = data.paid_by;
    if (data.delivered_by) meta["delivered_by"] = data.delivered_by;
    if (data.parts_file_url) meta["parts_file_url"] = data.parts_file_url;
    if (data.parts_file_confirmed !== undefined) meta["parts_file_confirmed"] = data.parts_file_confirmed;
    if (data.consumable_id) meta["consumable_id"] = data.consumable_id;
    if (data.print_part_category_id) meta["print_part_category_id"] = data.print_part_category_id;
    if (data.delivery_partner_id) meta["delivery_partner_id"] = data.delivery_partner_id;
    if (data.payment_channel_id) meta["payment_channel_id"] = data.payment_channel_id;

    const row = {
      ref,
      type: data.type,
      occurred_on: data.occurred_on || todayISO(),
      product_id: cleanUuid(data.product_id),
      material_id: cleanUuid(data.material_id),
      qty: Number(data.qty),
      unit: data.unit || null,
      unit_price: data.unit_price ? Number(data.unit_price) : null,
      channel_id: cleanUuid(data.channel_id),
      customer_id: cleanUuid(data.customer_id),
      order_number: data.order_number || null,
      order_date: data.order_date || null,
      condition: data.condition || null,
      notes: data.notes || null,
      reason: Object.keys(meta).length > 0 ? JSON.stringify(meta) : (data.notes || null),
      invoice_item: data.type === "sold" || data.type === "return" ? data.invoice_item || null : null,
      delivered_by: data.delivered_by || null,
      delivery_ref_no: data.lr_number || data.delivery_ref_no || null,
      dispatch_number: data.dispatch_number || null,
      added_by: cleanUuid(session.data.operatorId) || cleanUuid(data.added_by),
    };
    const { data: inserted, error } = await client
      .from("transactions")
      .insert(row as never)
      .select("id, ref")
      .single();
    if (error) throw new Error(error.message);
    await logAudit("create", "transaction", inserted.id, { ref: inserted.ref, type: data.type });
    return inserted;
  });

export const createEntries = createServerFn({ method: "POST" })
  .validator((data: import("./ledger.server").EntryInput[]) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { nextRef, logAudit, todayISO } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (!data.length) throw new Error("No entries to save");

    const client = await db();
    
    const baseRef = await nextRef("TXN");
    const prefix = baseRef.slice(0, 9);
    const startNum = Number(baseRef.split("-").pop());
    const pad = (n: number) => String(n).padStart(5, "0");

    const rows = data.map((d, index) => {
      if (!d.qty || Number(d.qty) <= 0) throw new Error("Quantity must be greater than zero");
      
      const ref = `${prefix}${pad(startNum + index)}`;
      const meta: Record<string, unknown> = {};
      if (d.typology) meta["typology"] = d.typology;
      if (d.lr_number) meta["lr_number"] = d.lr_number;
      if (d.other_customer_name) meta["other_customer_name"] = d.other_customer_name;
      if (d.paid_by) meta["paid_by"] = d.paid_by;
      if (d.delivered_by) meta["delivered_by"] = d.delivered_by;
      if (d.parts_file_url) meta["parts_file_url"] = d.parts_file_url;
      if (d.parts_file_confirmed !== undefined) meta["parts_file_confirmed"] = d.parts_file_confirmed;
      if (d.consumable_id) meta["consumable_id"] = d.consumable_id;
      if (d.print_part_category_id) meta["print_part_category_id"] = d.print_part_category_id;
      if (d.delivery_partner_id) meta["delivery_partner_id"] = d.delivery_partner_id;
      if (d.payment_channel_id) meta["payment_channel_id"] = d.payment_channel_id;

      return {
        ref,
        type: d.type,
        occurred_on: d.occurred_on || todayISO(),
        product_id: cleanUuid(d.product_id),
        material_id: cleanUuid(d.material_id),
        qty: Number(d.qty),
        unit: d.unit || null,
        unit_price: d.unit_price ? Number(d.unit_price) : null,
        channel_id: cleanUuid(d.channel_id),
        customer_id: cleanUuid(d.customer_id),
        order_number: d.order_number || null,
        order_date: d.order_date || null,
        condition: d.condition || null,
        notes: d.notes || null,
        reason: Object.keys(meta).length > 0 ? JSON.stringify(meta) : (d.notes || null),
        invoice_item: d.type === "sold" || d.type === "return" ? d.invoice_item || null : null,
        delivered_by: d.delivered_by || null,
        delivery_ref_no: d.lr_number || d.delivery_ref_no || null,
        dispatch_number: d.dispatch_number || null,
        added_by: cleanUuid(session.data.operatorId) || cleanUuid(d.added_by),
      };
    });

    const { data: inserted, error } = await client
      .from("transactions")
      .insert(rows as never)
      .select("id, ref");
      
    if (error) throw new Error(error.message);
    
    for (const item of inserted) {
       await logAudit("create", "transaction", item.id, { ref: item.ref, bulk: true, type: data[0]?.type });
    }
    
    return inserted;
  });

export const updateEntry = createServerFn({ method: "POST" })
  .validator((data: { id: string; qty?: number; notes?: string | null; order_number?: string | null }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    await requireUnlocked();
    const client = await db();
    const patch: Record<string, unknown> = { edited: true };
    if (data.qty !== undefined) patch["qty"] = Number(data.qty);
    if (data.notes !== undefined) patch["notes"] = data.notes || null;
    if (data.order_number !== undefined) patch["order_number"] = data.order_number || null;
    const { error } = await client.from("transactions").update(patch as never).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logAudit("update", "transaction", data.id, patch);
    return { ok: true as const };
  });

/**
 * Dispatch update.
 * Synchronises dispatch fields across all sold rows that share the same invoice_item,
 * or updates by specific transaction id or order_number (e.g. for online marketplace dispatches).
 */
export const updateDispatch = createServerFn({ method: "POST" })
  .validator(
    (data: {
      ids?: string[] | null;
      invoice_item?: string | null;
      id?: string | null;
      order_number?: string | null;
      dispatch_number?: string | null;
      lr_number?: string | null;
      delivered_by?: string | null;
      parts_file_url?: string | null;
      parts_file_confirmed?: boolean;
      tick_item_photo?: boolean;
      tick_send_tracking?: boolean;
      tick_send_invoice?: boolean;
      tick_sent?: boolean;
      tick_return?: boolean;
      photo_url?: string | null;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    await requireUnlocked();
    const client = await db();
    const patch: Record<string, unknown> = {};
    if (data.dispatch_number !== undefined) patch["dispatch_number"] = data.dispatch_number || null;
    if (data.lr_number !== undefined) patch["delivery_ref_no"] = data.lr_number || null;
    if (data.delivered_by !== undefined) patch["delivered_by"] = data.delivered_by || null;
    if (data.tick_item_photo !== undefined) patch["tick_item_photo"] = data.tick_item_photo;
    if (data.tick_send_tracking !== undefined) patch["tick_send_tracking"] = data.tick_send_tracking;
    if (data.tick_send_invoice !== undefined) patch["tick_send_invoice"] = data.tick_send_invoice;

    const hasIds = Array.isArray(data.ids) && data.ids.length > 0;
    if (!hasIds && !data.invoice_item && !data.id && !data.order_number) {
      throw new Error("Missing dispatch target identifier");
    }
    // Fetch existing reason to store metadata
    let query = client.from("transactions").select("id, reason").eq("type", "sold");
    if (hasIds) {
      query = query.in("id", data.ids!);
    } else if (data.invoice_item) {
      query = query.eq("invoice_item", data.invoice_item);
    } else if (data.id) {
      query = query.eq("id", data.id);
    } else if (data.order_number) {
      query = query.eq("order_number", data.order_number);
    }

    const { data: existingRows } = await query;
    const existingReason = existingRows?.[0]?.reason;
    let meta: Record<string, unknown> = {};
    if (existingReason && existingReason.startsWith("{") && existingReason.endsWith("}")) {
      try { meta = JSON.parse(existingReason); } catch {}
    }
    if (data.tick_sent !== undefined) meta["tick_sent"] = data.tick_sent;
    if (data.tick_return !== undefined) meta["tick_return"] = data.tick_return;
    if (data.photo_url !== undefined) meta["photo_url"] = data.photo_url;
    if (data.lr_number !== undefined) meta["lr_number"] = data.lr_number;
    if (data.delivered_by !== undefined) meta["delivered_by"] = data.delivered_by;
    if (data.parts_file_url !== undefined) meta["parts_file_url"] = data.parts_file_url;
    if (data.parts_file_confirmed !== undefined) meta["parts_file_confirmed"] = data.parts_file_confirmed;

    if (Object.keys(meta).length > 0) {
      patch["reason"] = JSON.stringify(meta);
    }

    if (Object.keys(patch).length === 0) return { ok: true as const };

    let updateQuery = client.from("transactions").update(patch as never).eq("type", "sold");
    if (hasIds) {
      updateQuery = updateQuery.in("id", data.ids!);
    } else if (data.invoice_item) {
      updateQuery = updateQuery.eq("invoice_item", data.invoice_item);
    } else if (data.id) {
      updateQuery = updateQuery.eq("id", data.id);
    } else if (data.order_number) {
      updateQuery = updateQuery.eq("order_number", data.order_number);
    }

    const { error } = await updateQuery;
    if (error) throw new Error(error.message);
    await logAudit("update", "dispatch", data.id || data.invoice_item || data.order_number || (hasIds ? `${data.ids!.length} rows` : null), patch);
    return { ok: true as const };
  });

export const bulkUpdateDispatch = createServerFn({ method: "POST" })
  .validator(
    (data: {
      ids: string[];
      tick_sent?: boolean;
      tick_return?: boolean;
      tick_send_invoice?: boolean;
      tick_send_tracking?: boolean;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    await requireUnlocked();
    if (!data.ids.length) return { ok: true as const };

    const client = await db();
    const { data: rows, error: selErr } = await client
      .from("transactions")
      .select("id, reason")
      .in("id", data.ids)
      .eq("type", "sold");
    if (selErr) throw new Error(selErr.message);

    const needsMeta = data.tick_sent !== undefined || data.tick_return !== undefined;
    if (!needsMeta) {
      const patch: Record<string, unknown> = {};
      if (data.tick_send_invoice !== undefined) patch["tick_send_invoice"] = data.tick_send_invoice;
      if (data.tick_send_tracking !== undefined) patch["tick_send_tracking"] = data.tick_send_tracking;
      if (Object.keys(patch).length > 0) {
        const { error } = await client.from("transactions").update(patch as never).in("id", data.ids).eq("type", "sold");
        if (error) throw new Error(error.message);
      }
    } else {
      await Promise.all(
        (rows ?? []).map(async (r) => {
          let meta: Record<string, unknown> = {};
          if (r.reason && r.reason.startsWith("{") && r.reason.endsWith("}")) {
            try { meta = JSON.parse(r.reason); } catch {}
          }
          if (data.tick_sent !== undefined) meta["tick_sent"] = data.tick_sent;
          if (data.tick_return !== undefined) meta["tick_return"] = data.tick_return;
          const patch: Record<string, unknown> = { reason: JSON.stringify(meta) };
          if (data.tick_send_invoice !== undefined) patch["tick_send_invoice"] = data.tick_send_invoice;
          if (data.tick_send_tracking !== undefined) patch["tick_send_tracking"] = data.tick_send_tracking;
          const { error } = await client.from("transactions").update(patch as never).eq("id", r.id);
          if (error) throw new Error(error.message);
        }),
      );
    }

    await logAudit("bulk_update", "dispatch", `${data.ids.length} rows`, {
      count: data.ids.length,
      tick_sent: data.tick_sent,
      tick_return: data.tick_return,
      tick_send_invoice: data.tick_send_invoice,
      tick_send_tracking: data.tick_send_tracking,
    });
    return { ok: true as const };
  });

/**
 * Fetch all sold rows for a single invoice (identified by invoice_item).
 * Used by the invoice-level dispatch detail page.
 */
export const getInvoiceDispatch = createServerFn({ method: "GET" })
  .validator((data: { invoice_item: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { TXN_SELECT, hydrateTxnRows, getStoredDriveFolders } = await import("./ledger.server");
    await requireUnlocked();
    const client = await db();
    const [{ data: rows, error }, driveFolders] = await Promise.all([
      client
        .from("transactions")
        .select(TXN_SELECT)
        .eq("type", "sold")
        .eq("voided", false)
        .eq("invoice_item", data.invoice_item)
        .order("created_at", { ascending: true }),
      getStoredDriveFolders(),
    ]);
    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) throw new Error(`Invoice "${data.invoice_item}" not found`);
    return { rows: hydrateTxnRows(rows as import("./txn").TxnRow[], true), driveFolders };
  });

export const deleteEntry = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin has the power to delete entries.");
    }
    const client = await db();
    const { data: original, error: readErr } = await client
      .from("transactions")
      .select("id, ref, type, qty, occurred_on")
      .eq("id", data.id)
      .single();
    if (readErr || !original) throw new Error(readErr?.message ?? "Entry not found");

    // Nullify any self-referencing reversal_of foreign keys before deleting
    await client.from("transactions").update({ reversal_of: null }).eq("reversal_of", data.id);

    const { error } = await client.from("transactions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);

    await logAudit("delete", "transaction", original.id, {
      ref: original.ref,
      type: original.type,
      qty: original.qty,
      occurred_on: original.occurred_on,
      by: session.data.operatorName,
    });
    return { ok: true as const };
  });

export const deleteDispatch = createServerFn({ method: "POST" })
  .validator((data: { invoice_item?: string | null; id?: string | null; order_number?: string | null }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin has the power to delete dispatches.");
    }
    if (!data.invoice_item && !data.id && !data.order_number) {
      throw new Error("Missing dispatch target identifier.");
    }
    const client = await db();

    let sel = client.from("transactions").select("id, ref, qty").eq("type", "sold");
    if (data.invoice_item) {
      sel = sel.eq("invoice_item", data.invoice_item);
    } else if (data.id) {
      sel = sel.eq("id", data.id);
    } else if (data.order_number) {
      sel = sel.eq("order_number", data.order_number);
    }
    const { data: targets, error: selErr } = await sel;
    if (selErr) throw new Error(selErr.message);

    const ids = (targets ?? []).map((t) => t.id);
    if (ids.length === 0) return { ok: true as const };

    await client.from("transactions").update({ reversal_of: null }).in("reversal_of", ids);
    const { error: delErr } = await client.from("transactions").delete().in("id", ids);
    if (delErr) throw new Error(delErr.message);

    await logAudit("delete", "dispatch", data.invoice_item || data.order_number || data.id || null, {
      count: ids.length,
      refs: (targets ?? []).map((t) => t.ref),
      by: session.data.operatorName,
    });
    return { ok: true as const };
  });

export const getDayLog = createServerFn({ method: "GET" })
  .validator((data: { month: string; date: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { monthRange, fetchRange, TXN_SELECT, hydrateTxnRows, todayISO } = await import("./ledger.server");
    const session = await requireUnlocked();
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : todayISO();
    const safeMonth = /^\d{4}-\d{2}$/.test(data.month) ? data.month : safeDate.slice(0, 7);
    const { start, end } = monthRange(safeMonth);
    const client = await db();
    const [month, dayRes] = await Promise.all([
      fetchRange(start, end),
      client
        .from("transactions")
        .select(TXN_SELECT)
        .eq("occurred_on", safeDate)
        .eq("voided", false)
        .order("created_at", { ascending: true }),
    ]);
    if (dayRes.error) throw new Error(dayRes.error.message);
    const counts = new Map<string, number>();
    for (const row of month) counts.set(row.occurred_on, (counts.get(row.occurred_on) ?? 0) + 1);
    return {
      days: [...counts.entries()]
        .map(([date, lines]) => ({ date, lines }))
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
      entries: hydrateTxnRows((dayRes.data ?? []) as import("./txn").TxnRow[]),
      isAdmin: session.data.operatorRole?.toLowerCase() === "admin",
    };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .validator((data: { year: string; today: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked } = await import("./gate.server");
    const { yearRange, fetchRange } = await import("./ledger.server");
    await requireUnlocked();
    const { start, end } = yearRange(data.year);
    const rows = await fetchRange(start, end);
    return { rows, today: data.today, year: data.year };
  });

export const getLedger = createServerFn({ method: "GET" })
  .validator((data: { start: string; end: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked } = await import("./gate.server");
    const { fetchRange } = await import("./ledger.server");
    const session = await requireUnlocked();
    return {
      rows: await fetchRange(data.start, data.end),
      isAdmin: session.data.operatorRole?.toLowerCase() === "admin",
    };
  });

export const searchLedger = createServerFn({ method: "GET" })
  .validator((data: { q: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { TXN_SELECT, hydrateTxnRows } = await import("./ledger.server");
    await requireUnlocked();
    const q = data.q.trim();
    if (!q) return { rows: [] };
    const client = await db();
    const { data: rows, error } = await client
      .from("transactions")
      .select(TXN_SELECT)
      .eq("voided", false)
      .or(`ref.ilike.%${q}%,order_number.ilike.%${q}%,notes.ilike.%${q}%,invoice_item.ilike.%${q}%`)
      .order("occurred_on", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return { rows: hydrateTxnRows((rows ?? []) as import("./txn").TxnRow[]) };
  });

export const getAuditLog = createServerFn({ method: "GET" }).handler(async () => {
  const { requireUnlocked, db } = await import("./gate.server");
  await requireUnlocked();
  const client = await db();
  const { data, error } = await client
    .from("audit_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  return { rows: data ?? [] };
});

export const saveMaster = createServerFn({ method: "POST" })
  .validator(
    (data: {
      table:
        | "products"
        | "materials"
        | "channels"
        | "customers"
        | "operators"
        | "bom_lines"
        | "consumables"
        | "print_part_categories"
        | "delivery_partners"
        | "payment_channels";
      id?: string | null;
      values: Record<string, unknown>;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const {
      logAudit,
      savePrintPartDriveLink,
      isMissingTableError,
      getStoredCatalog,
      saveStoredCatalog,
    } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (data.table === "operators" && session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin can add or modify operators.");
    }
    const client = await db();

    const extendedDefaults = EXTENDED_MASTER_DEFAULTS[data.table];
    if (extendedDefaults) {
      const { drive_url, ...restValues } = data.values as Record<string, unknown> & { drive_url?: string | null };
      const cleanUrl = typeof drive_url === "string" ? drive_url.trim() : null;
      const itemName = String(restValues["name"] ?? "").trim();

      const useFallbackCatalog = async () => {
        const items = await getStoredCatalog(data.table, extendedDefaults);
        const itemId = data.id || `${data.table}-cat-${Date.now()}`;
        const updated = data.id
          ? items.map((item) => (item.id === data.id ? { ...item, ...restValues, name: itemName || item.name } : item))
          : [...items, { id: itemId, name: itemName, ...restValues, active: true }];
        await saveStoredCatalog(data.table, updated);
        if (data.table === "print_part_categories") {
          await savePrintPartDriveLink([itemId, itemName.toLowerCase()], cleanUrl);
        }
        await logAudit(data.id ? "update" : "create", data.table, itemId, data.values);
      };

      if (data.id && (data.id.includes("-default-") || data.id.includes("-cat-"))) {
        await useFallbackCatalog();
        return { ok: true as const };
      }

      if (data.id) {
        const { error } = await client.from(data.table as any).update(restValues as never).eq("id", data.id);
        if (error) {
          if (isMissingTableError(error)) {
            await useFallbackCatalog();
            return { ok: true as const };
          }
          throw new Error(error.message);
        }
        if (data.table === "print_part_categories") {
          await savePrintPartDriveLink([data.id, itemName.toLowerCase()], cleanUrl);
        }
        await logAudit("update", data.table, data.id, data.values);
      } else {
        const { data: inserted, error } = await client
          .from(data.table as any)
          .insert(restValues as never)
          .select("id")
          .single();
        if (error) {
          if (isMissingTableError(error)) {
            await useFallbackCatalog();
            return { ok: true as const };
          }
          throw new Error(error.message);
        }
        if (data.table === "print_part_categories") {
          await savePrintPartDriveLink([(inserted as any)?.id, itemName.toLowerCase()].filter(Boolean), cleanUrl);
        }
        await logAudit("create", data.table, (inserted as any)?.id ?? null, data.values);
      }
      return { ok: true as const };
    }

    if (data.id && !data.id.includes("-default-")) {
      const { error } = await client.from(data.table as any).update(data.values as never).eq("id", data.id);
      if (error) throw new Error(error.message);
      await logAudit("update", data.table, data.id, data.values);
    } else {
      const { error } = await client.from(data.table as any).insert(data.values as never);
      if (error) throw new Error(error.message);
      await logAudit("create", data.table, null, data.values);
    }
    return { ok: true as const };
  });

export const deleteMaster = createServerFn({ method: "POST" })
  .validator(
    (data: {
      table:
        | "products"
        | "materials"
        | "channels"
        | "customers"
        | "operators"
        | "bom_lines"
        | "consumables"
        | "print_part_categories"
        | "delivery_partners"
        | "payment_channels";
      id: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { requireUnlocked, db } = await import("./gate.server");
    const { logAudit, isMissingTableError, getStoredCatalog, saveStoredCatalog } = await import("./ledger.server");
    const session = await requireUnlocked();

    // Verify Admin power
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin has the power to delete master records.");
    }

    const extendedDefaults = EXTENDED_MASTER_DEFAULTS[data.table];
    if (extendedDefaults && (data.id.includes("-default-") || data.id.includes("-cat-"))) {
      const items = await getStoredCatalog(data.table, extendedDefaults);
      await saveStoredCatalog(
        data.table,
        items.filter((i) => i.id !== data.id),
      );
      await logAudit("delete", data.table, data.id, { deleted: true, by: session.data.operatorName });
      return { ok: true as const };
    }

    if (data.id.includes("-default-")) {
      return { ok: true as const };
    }

    const client = await db();

    // Manually nullify foreign keys in transactions to bypass RESTRICT constraints,
    // explicitly allowing admin to delete any Master items even if they have historical data.
    if (data.table === "products") await client.from("transactions").update({ product_id: null }).eq("product_id", data.id);
    if (data.table === "materials") await client.from("transactions").update({ material_id: null }).eq("material_id", data.id);
    if (data.table === "channels") await client.from("transactions").update({ channel_id: null }).eq("channel_id", data.id);
    if (data.table === "customers") await client.from("transactions").update({ customer_id: null }).eq("customer_id", data.id);
    if (data.table === "operators") await client.from("transactions").update({ added_by: null }).eq("added_by", data.id);

    const { error } = await client.from(data.table as any).delete().eq("id", data.id);
    if (error) {
      if (extendedDefaults && isMissingTableError(error)) {
        const items = await getStoredCatalog(data.table, extendedDefaults);
        await saveStoredCatalog(
          data.table,
          items.filter((i) => i.id !== data.id),
        );
      } else {
        throw new Error(error.message);
      }
    }
    await logAudit("delete", data.table, data.id, { deleted: true, by: session.data.operatorName });
    return { ok: true as const };
  });

export const getDispatches = createServerFn({ method: "GET" }).handler(async () => {
  const { requireUnlocked, db } = await import("./gate.server");
  const { TXN_SELECT, hydrateTxnRows, getStoredDriveFolders } = await import("./ledger.server");
  const session = await requireUnlocked();
  const client = await db();
  const [{ data: rows, error }, driveFolders] = await Promise.all([
    client
      .from("transactions")
      .select(TXN_SELECT)
      .eq("type", "sold")
      .eq("voided", false)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }),
    getStoredDriveFolders(),
  ]);

  if (error) throw new Error(error.message);

  return {
    rows: hydrateTxnRows((rows ?? []) as import("./txn").TxnRow[], true),
    driveFolders,
    isAdmin: session.data.operatorRole?.toLowerCase() === "admin",
  };
});

export const saveDriveFolder = createServerFn({ method: "POST" })
  .validator((data: { id?: string | null; name: string; url: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked } = await import("./gate.server");
    const { getStoredDriveFolders, saveStoredDriveFolders, logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    const name = data.name.trim();
    const url = data.url.trim();
    if (!name) throw new Error("Folder name is required.");
    if (url && !/^https?:\/\//i.test(url)) throw new Error("A valid http(s) Google Drive URL is required.");

    const existing = await getStoredDriveFolders();
    const next = data.id
      ? existing.map((f) => (f.id === data.id ? { ...f, name, url } : f))
      : [...existing, { id: `drive-${Date.now()}`, name, url }];

    await saveStoredDriveFolders(next);
    await logAudit(data.id ? "update" : "create", "drive_folder", data.id || null, {
      name,
      url,
      by: session.data.operatorName,
    });
    return { ok: true as const, folders: next };
  });

export const deleteDriveFolder = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const { requireUnlocked } = await import("./gate.server");
    const { getStoredDriveFolders, saveStoredDriveFolders, logAudit } = await import("./ledger.server");
    const session = await requireUnlocked();
    if (session.data.operatorRole?.toLowerCase() !== "admin") {
      throw new Error("Only an Admin has the power to delete Drive folders.");
    }
    const existing = await getStoredDriveFolders();
    const next = existing.filter((f) => f.id !== data.id);
    await saveStoredDriveFolders(next);
    await logAudit("delete", "drive_folder", data.id, { by: session.data.operatorName });
    return { ok: true as const, folders: next };
  });

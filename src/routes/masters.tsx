import { gatedLoad } from "@/lib/gated";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useMemo } from "react";
import { getMasters, saveMaster, deleteMaster, updateAdminPassword, updateOperatorPassword, saveDriveFolder, deleteDriveFolder } from "@/lib/api.functions";
import { AppShell } from "@/components/AppShell";
import { ShieldCheck, Lock, Trash2, Edit2, Plus, Search, CheckCircle, AlertTriangle, ExternalLink } from "lucide-react";

export const Route = createFileRoute("/masters")({
  head: () => ({
    meta: [
      { title: "Masters · Studio Nova" },
      {
        name: "description",
        content: "Manage the 9 master data lists for lamps, filaments, channels, customers, operators, consumables, print parts, delivery partners, and payment channels.",
      },
    ],
  }),
  loader: () => gatedLoad(getMasters()),
  errorComponent: ({ error }) => (
    <div className="px-5 py-24 text-center text-sm text-muted-foreground">{(error as any)?.message || String(error)}</div>
  ),
  component: Masters,
});

type TableKey =
  | "products"
  | "materials"
  | "channels"
  | "customers"
  | "operators"
  | "consumables"
  | "printPartCategories"
  | "deliveryPartners"
  | "paymentChannels"
  | "driveFolders";

const TABS: { key: TableKey; label: string; number: string; dbTable: string }[] = [
  { key: "products", label: "Lamps", number: "①", dbTable: "products" },
  { key: "materials", label: "Filaments", number: "②", dbTable: "materials" },
  { key: "channels", label: "Online Channels", number: "③", dbTable: "channels" },
  { key: "customers", label: "B2B Customers", number: "④", dbTable: "customers" },
  { key: "operators", label: "Operators", number: "⑤", dbTable: "operators" },
  { key: "consumables", label: "Consumables", number: "⑥", dbTable: "consumables" },
  { key: "printPartCategories", label: "Print Parts (3D)", number: "⑦", dbTable: "print_part_categories" },
  { key: "deliveryPartners", label: "Delivery Partners", number: "⑧", dbTable: "delivery_partners" },
  { key: "paymentChannels", label: "Payment Channels", number: "⑨", dbTable: "payment_channels" },
  { key: "driveFolders", label: "Drive Links", number: "⑩", dbTable: "drive_folders" },
];

type Row = Record<string, unknown> & { id: string; name: string; active?: boolean };

function Masters() {
  const mastersData = Route.useLoaderData() as any;
  const router = useRouter();
  const save = useServerFn(saveMaster);
  const remove = useServerFn(deleteMaster);
  const saveDrive = useServerFn(saveDriveFolder);
  const removeDrive = useServerFn(deleteDriveFolder);
  const changePassword = useServerFn(updateAdminPassword);

  const [tab, setTab] = useState<TableKey>("products");
  const [searchQuery, setSearchQuery] = useState("");
  const [editId, setEditId] = useState<string | null>(null);

  // Form Fields
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [variant, setVariant] = useState("");
  const [size, setSize] = useState("");
  const [defaultUnit, setDefaultUnit] = useState("pcs");
  const [role, setRole] = useState("Staff");
  const [driveUrl, setDriveUrl] = useState("");

  // Password Management Menu State (in Operators section)
  const [showPasswordMenu, setShowPasswordMenu] = useState(false);
  const [passwordMode, setPasswordMode] = useState<"operator" | "master">("operator");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
    // Staff password management state
    const [selectedOperatorId, setSelectedOperatorId] = useState<string>('');
    const [newStaffPassword, setNewStaffPassword] = useState('');
    const [confirmStaffPassword, setConfirmStaffPassword] = useState('');
    const [staffPasswordSuccess, setStaffPasswordSuccess] = useState<string | null>(null);
    const changeStaffPassword = useServerFn(updateOperatorPassword);
    async function onUpdateStaffPassword(e: React.FormEvent) {
      e.preventDefault();
      setError(null);
      setStaffPasswordSuccess(null);
      if (!selectedOperatorId) return setError('Select an operator to update password');
      if (!newStaffPassword.trim()) return setError('New password cannot be empty');
      if (newStaffPassword.trim().length < 4) return setError('Password must be at least 4 characters');
      if (newStaffPassword !== confirmStaffPassword) return setError('Passwords do not match');
      setBusy(true);
      try {
        await changeStaffPassword({ data: { userId: selectedOperatorId, newPassword: newStaffPassword.trim() } });
        setStaffPasswordSuccess('Operator password updated successfully');
        setSelectedOperatorId('');
        setNewStaffPassword('');
        setConfirmStaffPassword('');
        router.invalidate();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update operator password');
      } finally {
        setBusy(false);
      }
    }

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin = (mastersData.operatorRole || "").toLowerCase() === "admin";
  const currentTabDef = TABS.find((t) => t.key === tab)!;

  const currentList = useMemo(() => {
    const list = (mastersData[tab] as Row[]) ?? [];
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter((r) => {
      const n = (r.name || "").toLowerCase();
      const s = String((r as any).sku || "").toLowerCase();
      const ro = String((r as any).role || "").toLowerCase();
      return n.includes(q) || s.includes(q) || ro.includes(q);
    });
  }, [mastersData, tab, searchQuery]);

  function resetForm() {
    setName("");
    setSku("");
    setVariant("");
    setSize("");
    setDefaultUnit("pcs");
    setRole("Staff");
    setDriveUrl("");
    setEditId(null);
    setError(null);
  }

  async function onSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim()) return setError("Name is required.");

    if (tab === "driveFolders") {
      if (!driveUrl.trim()) return setError("Google Drive folder URL is required.");
      setBusy(true);
      try {
        await saveDrive({ data: { id: editId, name: name.trim(), url: driveUrl.trim() } });
        setSuccess(`${editId ? "Updated" : "Added"} "${name.trim()}" successfully.`);
        resetForm();
        router.invalidate();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save Drive folder.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const dbTable = currentTabDef.dbTable;
    if (!dbTable) return;

    const values: Record<string, unknown> = { name: name.trim() };

    if (tab === "products") {
      values["sku"] = sku.trim() || name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 24);
      values["variant"] = variant.trim() || null;
      values["size"] = size.trim() || null;
    } else if (tab === "materials" || tab === "consumables") {
      values["default_unit"] = defaultUnit || (tab === "materials" ? "rolls" : "pcs");
    } else if (tab === "operators") {
      values["role"] = role.trim() || "Staff";
    } else if (tab === "printPartCategories") {
      values["drive_url"] = driveUrl.trim() || null;
    }

    setBusy(true);
    try {
      await save({ data: { table: dbTable as any, id: editId, values } });
      setSuccess(`${editId ? "Updated" : "Added"} "${name.trim()}" successfully.`);
      resetForm();
      router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  function onEdit(row: Row) {
    setEditId(row.id);
    setName(row.name || "");
    setError(null);
    setSuccess(null);

    if (tab === "products") {
      setSku(((row as any).sku as string) || "");
      setVariant(((row as any).variant as string) || "");
      setSize(((row as any).size as string) || "");
    } else if (tab === "materials" || tab === "consumables") {
      setDefaultUnit(((row as any).default_unit as string) || "pcs");
    } else if (tab === "operators") {
      setRole(((row as any).role as string) || "Staff");
    } else if (tab === "printPartCategories") {
      setDriveUrl(((row as any).drive_url as string) || "");
    } else if (tab === "driveFolders") {
      setDriveUrl(((row as any).url as string) || "");
    }
  }

  async function onDelete(row: Row) {
    if (!isAdmin) {
      alert("Only an Administrator can delete master items.");
      return;
    }

    if (!confirm(`Are you sure you want to delete "${row.name}"? This action cannot be undone.`)) {
      return;
    }

    setError(null);
    setSuccess(null);

    if (tab === "driveFolders") {
      try {
        await removeDrive({ data: { id: row.id } });
        setSuccess(`Deleted "${row.name}" successfully.`);
        if (editId === row.id) resetForm();
        router.invalidate();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete Drive folder.");
      }
      return;
    }

    const dbTable = currentTabDef.dbTable;
    if (!dbTable) return;

    try {
      await remove({ data: { table: dbTable as any, id: row.id } });
      setSuccess(`Deleted "${row.name}" successfully.`);
      if (editId === row.id) resetForm();
      router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete record.");
    }
  }

  async function onUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPasswordSuccess(null);

    if (!newPassword.trim()) {
      return setError("New password cannot be empty.");
    }
    if (newPassword.trim().length < 4) {
      return setError("Password must be at least 4 characters.");
    }
    if (newPassword !== confirmPassword) {
      return setError("Passwords do not match.");
    }

    setBusy(true);
    try {
      await changePassword({ data: { newPassword: newPassword.trim() } });
      setPasswordSuccess("Admin & Site Password updated successfully!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Masters & Categories"
      subtitle="Complete database management for all 9 studio operational catalogs."
      actions={
        <div className="flex items-center gap-2">
          {isAdmin ? (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-1 text-xs font-bold border border-emerald-500/30">
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Authority Active
            </span>
          ) : (
            <span className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs text-muted-foreground">
              Staff Access (Read & Add)
            </span>
          )}
        </div>
      }
    >
      {/* 9 Numbered Category Tabs */}
      <div className="mb-6 flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const count = ((mastersData[t.key] as Row[]) ?? []).length;
          const isActive = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                setSearchQuery("");
                resetForm();
              }}
              className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                isActive
                  ? "border-foreground bg-foreground text-background shadow-sm"
                  : "border-input text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <span className="opacity-80 font-mono text-[11px]">{t.number}</span>
              <span>{t.label}</span>
              <span className="opacity-60 text-[11px]">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Success / Error Messages */}
      {success ? (
        <div className="mb-4 flex items-center gap-2 rounded-lg bg-emerald-500/10 p-3 text-sm font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <CheckCircle className="h-4 w-4 shrink-0" />
          {success}
        </div>
      ) : null}

      {error ? (
        <div className="mb-4 flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm font-medium text-destructive border border-destructive/20">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Regular Master Catalog Tabs (1-9) */}
      <div className="space-y-6">
        {/* Operator Section: Update Password Menu (Admin only) */}
        {tab === "operators" ? (
          <div className="panel rounded-2xl bg-card border border-border shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-muted/20 border-b border-border/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Operator &amp; System Passwords</h3>
                  <p className="text-xs text-muted-foreground">
                    Update individual operator passcodes or the master studio unlock password.
                  </p>
                </div>
              </div>
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordMenu((v) => !v);
                    setError(null);
                    setPasswordSuccess(null);
                    setStaffPasswordSuccess(null);
                  }}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all ${
                    showPasswordMenu
                      ? "bg-foreground text-background shadow-sm"
                      : "border border-input text-foreground hover:bg-secondary"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{showPasswordMenu ? "Close Password Menu" : "Update Password"}</span>
                </button>
              ) : (
                <span className="text-xs text-muted-foreground">Admin role required</span>
              )}
            </div>

            {showPasswordMenu && isAdmin ? (
              <div className="p-5 space-y-5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordMode("operator");
                      setError(null);
                      setPasswordSuccess(null);
                    }}
                    className={`rounded-full border px-4 py-1.5 text-xs font-bold transition-all ${
                      passwordMode === "operator"
                        ? "border-foreground bg-foreground text-background"
                        : "border-input text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    Update Operator Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordMode("master");
                      setError(null);
                      setStaffPasswordSuccess(null);
                    }}
                    className={`rounded-full border px-4 py-1.5 text-xs font-bold transition-all ${
                      passwordMode === "master"
                        ? "border-foreground bg-foreground text-background"
                        : "border-input text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    Update Master Site Password
                  </button>
                </div>

                {passwordMode === "operator" ? (
                  <form onSubmit={onUpdateStaffPassword} className="grid gap-4 sm:grid-cols-4 items-end">
                    <div>
                      <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                        Select Operator *
                      </label>
                      <select
                        value={selectedOperatorId}
                        onChange={(e) => setSelectedOperatorId(e.target.value)}
                        className="field w-full text-xs"
                        required
                      >
                        <option value="">Choose operator…</option>
                        {((mastersData.operators as Row[]) ?? []).map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.name} ({String((op as any).role ?? "Staff")})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                        New Password *
                      </label>
                      <input
                        type="password"
                        value={newStaffPassword}
                        onChange={(e) => setNewStaffPassword(e.target.value)}
                        placeholder="Min 4 characters"
                        className="field w-full text-xs"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                        Confirm Password *
                      </label>
                      <input
                        type="password"
                        value={confirmStaffPassword}
                        onChange={(e) => setConfirmStaffPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="field w-full text-xs"
                        required
                      />
                    </div>
                    <div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-full bg-foreground px-5 py-2.5 text-xs font-bold text-background shadow hover:opacity-90 disabled:opacity-50 transition-all"
                      >
                        {busy ? "Updating..." : "Save Operator Password"}
                      </button>
                    </div>
                    {staffPasswordSuccess ? (
                      <p className="sm:col-span-4 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        ✓ {staffPasswordSuccess}
                      </p>
                    ) : null}
                  </form>
                ) : (
                  <form onSubmit={onUpdatePassword} className="grid gap-4 sm:grid-cols-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                        New Master Site Password *
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new master password"
                        className="field w-full text-xs"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                        Confirm New Password *
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="field w-full text-xs"
                        required
                      />
                    </div>
                    <div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-full bg-foreground px-5 py-2.5 text-xs font-bold text-background shadow hover:opacity-90 disabled:opacity-50 transition-all"
                      >
                        {busy ? "Saving..." : "Update Master Password"}
                      </button>
                    </div>
                    {passwordSuccess ? (
                      <p className="sm:col-span-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        ✓ {passwordSuccess}
                      </p>
                    ) : null}
                  </form>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Add / Edit Form Panel (Operators tab is Admin-only) */}
        {tab === "operators" && !isAdmin ? (
          <div className="panel p-4 rounded-2xl bg-secondary/40 border border-border text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">View-only:</span> Only an Administrator can add, edit, delete, or change passwords for operators.
          </div>
        ) : (
          <form onSubmit={onSaveItem} className="panel p-5 rounded-2xl bg-card border border-border shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center h-6 w-6 rounded-full bg-foreground text-background text-xs font-bold font-mono">
                  {currentTabDef.number}
                </span>
                <h3 className="font-bold text-sm">
                  {editId ? `Edit ${currentTabDef.label.slice(0, -1)}` : `Add New ${currentTabDef.label.slice(0, -1)}`}
                </h3>
              </div>
              {editId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-muted-foreground hover:text-foreground font-medium underline"
                >
                  Cancel Edit
                </button>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1 text-muted-foreground">Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`e.g. ${
                    tab === "products"
                      ? "Aero Lamp S"
                      : tab === "materials"
                      ? "N Pitch Black"
                      : tab === "consumables"
                      ? "Packaging Box - Large"
                      : tab === "printPartCategories"
                      ? "Custom Lithophanes"
                      : tab === "deliveryPartners"
                      ? "Delhivery"
                      : tab === "paymentChannels"
                      ? "UPI / GPay"
                      : tab === "driveFolders"
                      ? "Dispatch Parcel Photos"
                      : "New Item"
                  }`}
                  className="field w-full"
                  required
                />
              </div>

              {tab === "products" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-muted-foreground">SKU Code</label>
                    <input
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="Auto-generated if empty"
                      className="field w-full font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-muted-foreground">Size / Variant</label>
                    <div className="flex gap-2">
                      <input
                        value={size}
                        onChange={(e) => setSize(e.target.value)}
                        placeholder="Size (S/M/L)"
                        className="field w-1/2 text-xs"
                      />
                      <input
                        value={variant}
                        onChange={(e) => setVariant(e.target.value)}
                        placeholder="Variant"
                        className="field w-1/2 text-xs"
                      />
                    </div>
                  </div>
                </>
              ) : null}

              {tab === "materials" || tab === "consumables" ? (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-muted-foreground">Default Unit</label>
                  <select
                    value={defaultUnit}
                    onChange={(e) => setDefaultUnit(e.target.value)}
                    className="field w-full text-xs"
                  >
                    <option value="pcs">pcs (Pieces)</option>
                    <option value="rolls">rolls (Filament / Tape)</option>
                    <option value="kg">kg (Kilograms)</option>
                    <option value="g">g (Grams)</option>
                    <option value="metres">metres</option>
                    <option value="sets">sets</option>
                  </select>
                </div>
              ) : null}

              {tab === "operators" ? (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-muted-foreground">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="field w-full text-xs font-medium"
                  >
                    <option value="Admin">Admin (Full Access & Delete)</option>
                    <option value="Member">Member</option>
                    <option value="Staff">Staff</option>
                  </select>
                </div>
              ) : null}

              {tab === "driveFolders" || tab === "printPartCategories" ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1 text-muted-foreground">
                    Google Drive Folder URL {tab === "driveFolders" ? "*" : "(Optional)"}
                  </label>
                  <input
                    type="url"
                    value={driveUrl}
                    onChange={(e) => setDriveUrl(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="field w-full text-xs font-mono"
                    required={tab === "driveFolders"}
                  />
                </div>
              ) : null}

              <div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-xs font-bold text-background shadow hover:opacity-90 disabled:opacity-50 transition-all"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {editId ? "Update Item" : "Save to Catalog"}
                </button>
              </div>
            </div>
          </form>
        )}

          {/* Search Bar & Stats */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative max-w-sm flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${currentTabDef.label.toLowerCase()}...`}
                className="field w-full pl-8 text-xs"
              />
            </div>
            <span className="text-xs text-muted-foreground">
              Showing <strong>{currentList.length}</strong> {currentTabDef.label.toLowerCase()}
            </span>
          </div>

          {/* Catalog Table */}
          <div className="panel overflow-x-auto rounded-2xl bg-card border border-border shadow-sm">
            <table className="w-full min-w-[650px] text-sm">
              <thead>
                <tr className="border-b border-border text-left bg-muted/30">
                  <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Name</th>
                  {tab === "products" ? (
                    <>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">SKU</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Size / Variant</th>
                    </>
                  ) : null}
                  {tab === "materials" || tab === "consumables" ? (
                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Default Unit</th>
                  ) : null}
                  {tab === "operators" ? (
                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Role</th>
                  ) : null}
                  {tab === "driveFolders" || tab === "printPartCategories" ? (
                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Drive Link</th>
                  ) : null}
                  <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {currentList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-xs text-muted-foreground">
                      No {currentTabDef.label.toLowerCase()} found. Use the form above to add items.
                    </td>
                  </tr>
                ) : (
                  currentList.map((row) => (
                    <tr key={row.id} className="border-b border-border/50 last:border-0 hover:bg-secondary/40 transition-colors">
                      <td className="px-4 py-3 font-semibold text-foreground">{row.name}</td>

                      {tab === "products" ? (
                        <>
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                            {String((row as any).sku ?? "—")}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {[(row as any).size, (row as any).variant].filter(Boolean).join(" · ") || "—"}
                          </td>
                        </>
                      ) : null}

                      {tab === "materials" || tab === "consumables" ? (
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          <span className="rounded-md bg-secondary px-2 py-0.5 font-mono">
                            {String((row as any).default_unit ?? (row as any).unit ?? "pcs")}
                          </span>
                        </td>
                      ) : null}

                      {tab === "operators" ? (
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              String((row as any).role ?? "").toLowerCase() === "admin"
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            {String((row as any).role ?? "Staff")}
                          </span>
                        </td>
                      ) : null}

                      {tab === "driveFolders" || tab === "printPartCategories" ? (
                        <td className="px-4 py-3">
                          {(tab === "driveFolders" ? (row as any).url : (row as any).drive_url) ? (
                            <a
                              href={String(tab === "driveFolders" ? (row as any).url : (row as any).drive_url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full border border-input px-3 py-1 text-xs font-semibold text-primary hover:bg-secondary transition-all"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>Open Drive Folder</span>
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                      ) : null}

                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end items-center gap-1.5">
                          {tab !== "operators" || isAdmin ? (
                            <button
                              onClick={() => onEdit(row)}
                              className="flex items-center gap-1 rounded-full border border-input px-3 py-1 text-xs font-bold text-muted-foreground hover:bg-foreground hover:text-background transition-all"
                            >
                              <Edit2 className="h-3 w-3" />
                              Edit
                            </button>
                          ) : null}
                          {isAdmin ? (
                            <button
                              onClick={() => onDelete(row)}
                              className="flex items-center gap-1 rounded-full border border-destructive/30 px-3 py-1 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground transition-all"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
    </AppShell>
  );
}

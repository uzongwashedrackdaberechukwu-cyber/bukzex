import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "../../lib/firebase";
import { getShadexCatalogue } from "../../services/shadexCatalog";
import { getServices } from "../../services/api";
import { CheckCircle2, LoaderCircle, MessageSquareCode, Mail, Receipt, RefreshCw, Save, Smartphone, Store, TrendingUp } from "lucide-react";
import ServiceBrandMark from "../../components/ServiceBrandMark";
import { parseNgnMinor, priceWithMarkup } from "../../lib/catalogue-drafts";

import { isNgnPrice, ngnCatalogue } from "../../../bukzex-shadex-catalog-worker/src/ngn-pricing.js";

const MANAGED = [
  { id: "vtu", name: "Airtime & Data", endpoint: "vtu", summary: "Mobile airtime and data plans", icon: Smartphone },
  { id: "bills", name: "Electricity & Cable TV", endpoint: "bills", summary: "Electricity and cable bill plans", icon: Receipt },
  { id: "marketplace", name: "Marketplace", endpoint: "marketplace", summary: "Netflix, Spotify and other digital plans", icon: Store },
  { id: "sms", name: "Virtual SMS / OTP", endpoint: "sms", summary: "Virtual phone number services", icon: MessageSquareCode },
  { id: "rental", name: "Virtual Number Rentals", endpoint: "rental", summary: "Longer-term virtual numbers billed by month", icon: Smartphone },
  { id: "email_verification", name: "Email Verification", endpoint: "email_verification", summary: "Temporary email addresses and verification codes", icon: Mail },
  { id: "social", name: "Social Media Boost", endpoint: "social", summary: "Social growth packages", icon: TrendingUp },
];

function priceInMajor(price) {
  if (price?.amount_minor == null) return "";
  return String(Number(price.amount_minor) / (10 ** Number(price.minor_unit ?? 2)));
}

function priceOf(item) {
  if (item?.price && item.price.amount_minor != null) return item.price;
  if (item?.amount_minor != null) {
    return { amount_minor: item.amount_minor, currency: item.currency, minor_unit: item.minor_unit };
  }
  return null;
}

function priceDocumentId(itemId) {
  return encodeURIComponent(String(itemId));
}

function uniqueMarketplacePlans(products) {
  const seen = new Set();
  return (Array.isArray(products) ? products : []).filter((product) => {
    const key = [
      String(product.service_slug || product.service_name || "").trim().toLowerCase(),
      String(product.name || product.title || "").trim().toLowerCase().replace(/\s+/g, " "),
      product.duration ?? "",
      String(product.duration_unit || "").trim().toLowerCase(),
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function editableItems(serviceId, data) {
  if (!data) return [];
  if (serviceId === "vtu") {
    const dataSection = data.data || {};
    const networkById = new Map([
      ...(dataSection.networks || []),
      ...(data.airtime?.networks || []),
    ].map((network) => [String(network.id), network]));
    const flatPlans = Array.isArray(dataSection.plans) ? dataSection.plans : [];
    if (flatPlans.length) {
      return flatPlans.map((plan) => {
        const network = networkById.get(String(plan.network_id));
        return {
          id: String(plan.id),
          title: `${network?.name || plan.network_name || plan.network_code || "Data"} — ${plan.name || plan.plan_name || "Plan"}`,
          price: priceOf(plan),
        };
      }).filter((item) => item.price);
    }
    const rows = dataSection.networks || [];
    if (rows.some((row) => !Array.isArray(row.plans) && (row.network_id || row.price || row.amount_minor != null))) {
      return rows.map((plan) => {
        const network = networkById.get(String(plan.network_id));
        return {
          id: String(plan.id),
          title: `${network?.name || plan.network_name || plan.network_code || "Data"} — ${plan.name || plan.plan_name || "Plan"}`,
          price: priceOf(plan),
        };
      }).filter((item) => item.price);
    }
    return rows.flatMap((network) => (network.plans || []).map((plan) => ({
      id: String(plan.id), title: `${network.name} — ${plan.name}`, price: priceOf(plan),
    })).filter((item) => item.price));
  }
  if (serviceId === "bills") {
    return [
      ...(data.electricity?.providers || []),
      ...(data.cable?.providers || []),
    ].flatMap((provider) => [
      ...((provider.plans || [])
        .filter((plan) => !plan.variable_amount && priceOf(plan))
        .map((plan) => ({ id: String(plan.id), title: `${provider.name} — ${plan.name}`, price: priceOf(plan) }))),
      {
        id: `fee-${String(provider.id)}`,
        title: `${provider.name} — BukzEx service fee`,
        price: {
          amount_minor: Number(provider.service_fee_minor ?? 0),
          currency: data.market?.currency || "NGN",
          minor_unit: Number(data.market?.minorUnit ?? 2),
        },
      },
    ]);
  }
  if (serviceId === "marketplace") {
    return uniqueMarketplacePlans(data.products).map((product) => ({
      id: String(product.id), title: product.title || product.name || "Digital service", price: priceOf(product),
    })).filter((item) => item.price);
  }
  if (serviceId === "sms") {
    return (data.services || []).map((service) => ({
      id: String(service.id), title: `${service.service_name} — ${service.country_name}`, price: priceOf(service),
    })).filter((item) => item.price);
  }
  if (serviceId === "rental") {
    return (data.services || []).map((service) => ({
      id: String(service.id),
      title: `${service.country_name || service.country_code || "Virtual number"} — monthly rental`,
      price: priceOf(service),
    })).filter((item) => item.price);
  }
  if (serviceId === "email_verification") {
    return (data.services || []).map((service) => ({
      id: String(service.id), title: service.service_name, price: priceOf(service),
    })).filter((item) => item.price);
  }
  if (serviceId === "social") {
    return (data.services || []).map((service) => ({
      id: String(service.package_id), title: `${service.platform} — ${service.service_name}`, price: priceOf(service),
    })).filter((item) => item.price);
  }
  return [];
}

function countItems(id, data) {
  if (!data) return 0;
  return editableItems(id, data).length;
}

export default function AdminServices({ onDraftState }) {
  const [catalogues, setCatalogues] = useState({});
  const [enabled, setEnabled] = useState({});
  const [markup, setMarkup] = useState({});
  const [itemPrices, setItemPrices] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedPrices, setSavedPrices] = useState({});
  const [savedSettings, setSavedSettings] = useState({});
  const [readFailures, setReadFailures] = useState({});
  const [loadFailed, setLoadFailed] = useState(false);
  const [category, setCategory] = useState("marketplace");
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [page, setPage] = useState(1);
  const [bulkMarkup, setBulkMarkup] = useState("");
  const [selected, setSelected] = useState({});

  async function loadServices() {
    setLoading(true);
    setLoadFailed(false);
    setError("");
    setNotice("");
    try {
      const existing = await getServices();
      const byId = Object.fromEntries((existing.services || []).map((row) => [row.service_key || row.id, row]));
      const nextEnabled = {};
      const nextMarkup = {};
      for (const item of MANAGED) {
        const row = byId[item.id];
        // Marketplace is intentionally available by default, per the owner's request.
        nextEnabled[item.id] = row ? row.status === "active" : item.id === "marketplace";
        nextMarkup[item.id] = String(row?.price_markup_percent ?? 0);
      }
      setEnabled(nextEnabled);
      setSavedSettings(Object.fromEntries(MANAGED.map(item => [item.id, { enabled: nextEnabled[item.id], markup: nextMarkup[item.id], exists: Boolean(byId[item.id]) }])));

      const results = await Promise.all(MANAGED.map(async (item) => {
        try {
          const data = ngnCatalogue(await getShadexCatalogue(item.endpoint));
          return [item.id, { data, error: "" }];
        } catch (err) {
          return [item.id, { data: null, error: err?.message || "Catalogue unavailable" }];
        }
      }));
      const nextCatalogues = Object.fromEntries(results);
      setCatalogues(nextCatalogues);

      const failures = {};
      const savedPriceResults = await Promise.all(MANAGED.map(async (item) => {
        try {
          const snapshot = await getDocs(collection(db, "services", item.id, "prices"));
          return [item.id, Object.fromEntries(snapshot.docs.map((priceDoc) => {
            const price = priceDoc.data();
            return [String(price.item_id || decodeURIComponent(priceDoc.id)), price];
          }))];
        } catch {
          failures[item.id] = true;
          return [item.id, {}];
        }
      }));
      const savedPricesByService = Object.fromEntries(savedPriceResults);

      const nextPrices = {};
      const baseline = {};
      for (const item of MANAGED) {
        const overrides = {
          ...(byId[item.id]?.bukzex_prices || {}),
          ...(savedPricesByService[item.id] || {}),
        };
        for (const row of editableItems(item.id, nextCatalogues[item.id]?.data)) {
          const saved = isNgnPrice(overrides[row.id]) ? overrides[row.id] : null;
          nextPrices[`${item.id}:${row.id}`] = {
            amount: saved?.amount_minor != null ? priceInMajor(saved) : priceInMajor(row.price),
            enabled: saved ? saved.is_active !== false && Number(saved.amount_minor) > 0 : false,
          };
          baseline[`${item.id}:${row.id}`] = saved ? { ...nextPrices[`${item.id}:${row.id}`], exists: true } : { ...nextPrices[`${item.id}:${row.id}`], exists: false };
        }
      }
      setReadFailures(failures);
      setSavedPrices(baseline);
      setSelected({});
      setItemPrices(nextPrices);
      setMarkup(nextMarkup);
    } catch (err) {
      setLoadFailed(true);
      setError(err?.message || "Unable to load service settings. Check that you are signed in as an admin.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadServices(); }, []);

  const canEnable = useMemo(() => Object.fromEntries(MANAGED.map((item) => {
    const result = catalogues[item.id];
    return [item.id, Boolean(result?.data && (item.id === "marketplace" || countItems(item.id, result.data) > 0))];
  })), [catalogues]);

  async function verifyAdmin() {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in again as an administrator, then try saving.");
    const adminSnap = await getDoc(doc(db, "admins", user.uid));
    if (!adminSnap.exists()) throw new Error("Administrator access required.");
    return user;
  }

  async function save(item) {
    if (loadFailed || saving) return;
    setError("");
    setNotice("");
    if (enabled[item.id] && !canEnable[item.id]) {
      setError(`${item.name} cannot be enabled because its ShadexGoLtd catalogue is empty or unavailable.`);
      return;
    }
    const rawMarkup = Number(markup[item.id] ?? 0);
    if (!Number.isFinite(rawMarkup) || rawMarkup < 0 || rawMarkup > 1000) {
      setError("Markup must be between 0% and 1000%.");
      return;
    }
    if (!window.confirm(`Save the service settings for ${item.name}?`)) return;
    setSaving(item.id);
    try {
      await verifyAdmin();
      await setDoc(doc(db, "services", item.id), {
        service_key: item.id,
        name: item.name,
        provider: "ShadexGoLtd",
        status: enabled[item.id] ? "active" : "paused",
        price_markup_percent: rawMarkup,
        updated_at: serverTimestamp(),
      }, { merge: true });
      setSavedSettings(old => ({...old, [item.id]: {enabled: Boolean(enabled[item.id]), markup: String(markup[item.id] ?? 0), exists: true}}));
      setNotice(`${item.name} settings saved.`);
    } catch (err) {
      setError(err?.message || `Could not save ${item.name}.`);
    } finally {
      setSaving("");
    }
  }

  function isDirty(key) {
    const draft = itemPrices[key], saved = savedPrices[key];
    return Boolean(draft && saved && (draft.amount !== saved.amount || draft.enabled !== saved.enabled));
  }
  const dirtyCount = Object.keys(itemPrices).filter(isDirty).length;
  const settingsDirty = MANAGED.some(item => {
    const saved = savedSettings[item.id];
    return saved && (saved.enabled !== Boolean(enabled[item.id]) || saved.markup !== String(markup[item.id] ?? 0));
  });
  useEffect(() => {
    if (!dirtyCount && !settingsDirty && !saving) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount, settingsDirty, saving]);
  useEffect(() => { onDraftState?.({dirty: Boolean(dirtyCount || settingsDirty), busy: Boolean(saving)}); }, [dirtyCount, settingsDirty, saving, onDraftState]);
  useEffect(() => () => onDraftState?.({dirty:false,busy:false}), [onDraftState]);
  function refresh() {
    if ((dirtyCount || settingsDirty) && !window.confirm("Discard unsaved catalogue changes and reload?")) return;
    loadServices();
  }
  async function saveItemPrices(item) {
    if (loadFailed || saving) return;
    setError(""); setNotice("");
    if (readFailures[item.id]) { setError("Saved prices could not be loaded. Refresh before editing this category."); return; }
    if (!savedSettings[item.id]?.exists) { setError("Save service settings before adding item prices."); return; }
    const rows = editableItems(item.id, catalogues[item.id]?.data).filter(row => isDirty(`${item.id}:${row.id}`));
    if (!rows.length) return;
    if (rows.some(row => !isNgnPrice(row.price))) { setError("Only valid NGN source prices can be edited."); return; }
    const payloads = [];
    for (const row of rows) {
      const key = `${item.id}:${row.id}`, entry = itemPrices[key];
      const minor = parseNgnMinor(entry.amount);
      if (minor === null || (entry.enabled && minor <= 0)) {
        setError(`Enter a valid BukzEx price for ${row.title}.`); return;
      }
      payloads.push({row, key, entry, minor});
    }
    if (payloads.some(({row, entry, minor}) => entry.enabled && minor < Number(row.price.amount_minor)) && !window.confirm("Some published prices are below the current source price. Save these prices anyway?")) return;
    if (!window.confirm(`Save ${payloads.length} changed item price(s) in ${item.name}?`)) return;
    setSaving(`${item.id}_prices`);
    let count = 0;
    try {
      await verifyAdmin();
      for (let offset = 0; offset < payloads.length; offset += 450) {
        const batch = writeBatch(db), chunk = payloads.slice(offset, offset + 450);
        chunk.forEach(({row, entry, minor}) => batch.set(doc(db, "services", item.id, "prices", priceDocumentId(row.id)), {
          service_key: item.id, item_id: String(row.id), item_name: row.title, amount_minor: minor,
          currency: "NGN", minor_unit: 2, is_active: Boolean(entry.enabled), updated_at: serverTimestamp(),
        }, {merge:true}));
        await batch.commit();
        count += chunk.length;
        setSavedPrices(old => ({...old, ...Object.fromEntries(chunk.map(({key, entry}) => [key, {...entry, exists: true}]))}));
      }
      setNotice(`${count} ${item.name} item prices saved.`);
      setSelected({});
    } catch (err) { setError(`${count} changes confirmed saved. ${err?.message || "Remaining changes could not be confirmed."} Refresh and review before retrying.`); }
    finally { setSaving(""); }
  }
  const item = MANAGED.find(row => row.id === category) || MANAGED[0];
  const result = catalogues[item.id];
  const rows = editableItems(item.id, result?.data);
  const filtered = rows.filter(row => {
    const key = `${item.id}:${row.id}`, value = itemPrices[key];
    return String(row.title || "").toLowerCase().includes(query.trim().toLowerCase()) && (visibility === "all" || (visibility === "changed" ? isDirty(key) : visibility === "published" ? savedPrices[key]?.exists && savedPrices[key]?.enabled : !savedPrices[key]?.exists || !savedPrices[key]?.enabled));
  });
  const pages = Math.max(1, Math.ceil(filtered.length / 20)), currentPage = Math.min(page, pages);
  const pageRows = filtered.slice((currentPage - 1)*20, currentPage*20);
  const selectedRows = rows.filter(row => selected[`${item.id}:${row.id}`]);
  const itemDirty = rows.filter(row => isDirty(`${item.id}:${row.id}`)).length;
  const busy = Boolean(saving) || loading;
  const editDisabled = busy || loadFailed || readFailures[item.id];
  function applyBulk(mode) {
    if (editDisabled || !selectedRows.length) return;
    if (mode === "markup" && (parseNgnMinor(bulkMarkup) === null || parseNgnMinor(bulkMarkup) > 100000)) { setError("Enter a markup from 0% to 1000% (at most two decimal places)."); return; }
    if (mode === "markup" && selectedRows.some(row => !isNgnPrice(row.price) || priceWithMarkup(row.price.amount_minor, bulkMarkup) === null)) { setError("Selected rows include an invalid source price or markup result."); return; }
    if (mode === "publish" && selectedRows.some(row => (parseNgnMinor(itemPrices[`${item.id}:${row.id}`]?.amount) ?? 0) <= 0)) { setError("Set valid positive prices before publishing the selected items."); return; }
    setError("");
    setItemPrices(old => {
      const next = {...old};
      for (const row of selectedRows) {
        const key = `${item.id}:${row.id}`, draft = old[key];
        if (!draft) continue;
        next[key] = mode === "markup" ? {...draft, amount: priceWithMarkup(row.price.amount_minor, bulkMarkup)} : {...draft, enabled: mode === "publish"};
      }
      return next;
    });
    setNotice(`Draft updated for ${selectedRows.length} selected items. Save to publish the changes.`);
  }

  return (
    <section className="admin-services bx-provider-workspace">
      <div className="admin-services-header"><div><span className="admin-section-kicker">Inventory & pricing</span><h2>Provider catalogue</h2><p>Manage source prices, BukzEx selling prices and publication settings.</p></div><button type="button" className="admin-services-refresh" onClick={refresh} disabled={busy}><RefreshCw size={17}/> Refresh catalogues</button></div>
      {error && <div className="admin-services-error" role="alert">{error}</div>}
      {notice && <div className="admin-shadex-success" role="status"><CheckCircle2 size={17}/>{notice}</div>}
      {loading ? <p role="status">Loading catalogues…</p> : loadFailed ? <p role="alert">Catalogue settings could not be verified. Refresh to continue.</p> : <>
        <div className="bx-provider-summary"><div><small>Catalogue items loaded</small><strong>{MANAGED.reduce((sum, service) => sum + countItems(service.id, catalogues[service.id]?.data), 0)}</strong></div><div><small>Configured active items</small><strong>{Object.values(savedPrices).filter(value => value.exists && value.enabled).length}</strong></div><div><small>Unsaved item changes</small><strong>{dirtyCount}</strong></div></div>
        <div className="bx-provider-categories" aria-label="Service categories">{MANAGED.map(service => <button type="button" key={service.id} disabled={busy} aria-pressed={category === service.id} onClick={() => {setCategory(service.id);setPage(1);setQuery("");setSelected({});setVisibility("all");}}><service.icon size={17}/><span>{service.name}</span><small>{countItems(service.id,catalogues[service.id]?.data)}</small></button>)}</div>
        <article className="bx-provider-panel"><div className="bx-provider-heading"><ServiceBrandMark name={item.name} fallbackIcon={item.icon} size="medium"/><div><h3>{item.name}</h3><p>{item.summary}</p></div><span className={`admin-service-status ${savedSettings[item.id]?.enabled ? "available" : "unavailable"}`}>{!savedSettings[item.id]?.exists ? "Not configured" : savedSettings[item.id]?.enabled ? "Enabled" : "Paused"}</span></div>
          {result?.error && <p className="admin-shadex-error">Catalogue unavailable: {result.error}</p>}
          {readFailures[item.id] && <p className="admin-shadex-error" role="alert">Saved prices could not be loaded. Editing is disabled until you refresh successfully.</p>}
          <div className="bx-provider-settings"><label><input type="checkbox" checked={Boolean(enabled[item.id])} disabled={busy || loadFailed || (!canEnable[item.id] && !enabled[item.id])} onChange={e => setEnabled(old => ({...old,[item.id]:e.target.checked}))}/> Show this service to customers</label>
          {["vtu","bills"].includes(item.id) && <label>Variable-amount markup (%)<input type="number" min="0" max="1000" step="0.1" value={markup[item.id] ?? "0"} disabled={busy || loadFailed} onChange={e => setMarkup(old => ({...old,[item.id]:e.target.value}))}/></label>}
          <button type="button" disabled={busy || loadFailed} onClick={() => save(item)}><Save size={16}/> Save service settings</button></div>
          <div className="bx-provider-filters"><label>Search catalogue<input type="search" placeholder="Search plans or packages" value={query} onChange={e => {setQuery(e.target.value);setPage(1);}}/></label><label>Saved visibility<select value={visibility} onChange={e => {setVisibility(e.target.value);setPage(1);}}><option value="all">All items</option><option value="published">Active prices</option><option value="hidden">Hidden / unconfigured</option><option value="changed">Unsaved changes</option></select></label></div>
          <div className="bx-provider-bulk"><label><input type="checkbox" disabled={editDisabled || !pageRows.length} checked={pageRows.length>0 && pageRows.every(row=>selected[`${item.id}:${row.id}`])} onChange={e=>{const checked=e.target.checked;setSelected(old=>({...old,...Object.fromEntries(pageRows.map(row=>[`${item.id}:${row.id}`,checked]))}));}}/> Select this page</label><span>{selectedRows.length} selected</span><label>Markup %<input type="number" min="0" max="1000" step="0.01" value={bulkMarkup} onChange={e=>setBulkMarkup(e.target.value)} disabled={editDisabled}/></label><button type="button" disabled={editDisabled||!selectedRows.length} onClick={()=>applyBulk("markup")}>Apply markup</button><button type="button" disabled={editDisabled||!selectedRows.length} onClick={()=>applyBulk("publish")}>Show selected</button><button type="button" disabled={editDisabled||!selectedRows.length} onClick={()=>applyBulk("hide")}>Hide selected</button><button type="button" onClick={()=>setSelected({})} disabled={busy}>Clear selection</button></div>
          <p className="bx-provider-note">Bulk actions change drafts only. An active item price does not guarantee the upstream service is currently available.</p>
          <div className="bx-provider-list">{pageRows.map(row => {
            const key = `${item.id}:${row.id}`, value = itemPrices[key] || {amount:"",enabled:false}, saved = savedPrices[key];
            const cost = Number(priceInMajor(row.price)), sell = Number(value.amount), margin = sell - cost;
            return <div className={`bx-provider-row ${isDirty(key)?"is-dirty":""}`} key={key}>
              <input type="checkbox" aria-label={`Select ${row.title}`} checked={Boolean(selected[key])} disabled={editDisabled} onChange={e=>setSelected(old=>({...old,[key]:e.target.checked}))}/>
              <div className="bx-provider-product"><ServiceBrandMark name={row.title} fallbackIcon={item.icon} size="small"/><div><strong>{row.title}</strong><small>{!saved?.exists ? "Not configured" : saved.enabled ? "Saved active" : "Saved hidden"}{isDirty(key)?" · Draft changed":""}</small></div></div>
              <div className="bx-provider-cost"><small>Source price</small><strong>₦{cost.toLocaleString("en-NG")}</strong></div>
              <label>Selling price (₦)<input type="number" min="0" step="0.01" value={value.amount} disabled={editDisabled} onChange={e=>setItemPrices(old=>({...old,[key]:{...old[key],amount:e.target.value}}))}/></label>
              <div className="bx-provider-margin"><small>Gross difference</small><strong className={margin<0?"negative":""}>{value.amount.trim() && Number.isFinite(margin) ? `₦${margin.toLocaleString("en-NG",{maximumFractionDigits:2})}` : "—"}</strong><small>{sell>0 && value.amount.trim() && Number.isFinite(margin)?`${(margin/sell*100).toFixed(1)}%`:""}</small></div>
              <label className="bx-provider-publish"><input type="checkbox" checked={Boolean(value.enabled)} disabled={editDisabled} onChange={e=>setItemPrices(old=>({...old,[key]:{...old[key],enabled:e.target.checked}}))}/> Show item</label>
            </div>;
          })}{!filtered.length && <p className="bx-provider-note">No matching catalogue items.</p>}</div>
          <div className="bx-provider-pagination"><span>{filtered.length ? (currentPage-1)*20+1 : 0}–{Math.min(currentPage*20,filtered.length)} of {filtered.length}</span><button type="button" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage} / {pages}</span><button type="button" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>Next</button></div>
          <div className="bx-provider-save"><span role="status">{itemDirty} unsaved item changes in this category</span><button type="button" disabled={editDisabled || !itemDirty} onClick={()=>saveItemPrices(item)}>{saving===`${item.id}_prices`?<LoaderCircle size={16} className="service-spinner"/>:<Save size={16}/>} Save changed prices</button></div>
        </article>
      </>}
    </section>
  );
}

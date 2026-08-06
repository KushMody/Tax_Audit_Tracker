import { useState, useEffect, useCallback } from "react";

// Standard web storage polyfill for compatibility
if (!window.storage) {
  window.storage = {
    get: async (key) => ({ value: localStorage.getItem(key) }),
    set: async (key, val) => {
      localStorage.setItem(key, val);
      return true;
    }
  };
}

const STORAGE_KEY = "nhc_tax_audit_v4";
const FIRM_KEY    = "nhc_firm_v4";

const SEC_OPTS = [
  { v:"44AB_a", l:"44AB(a) – Business turnover > ₹1 Cr",        excl:false },
  { v:"44AB_b", l:"44AB(b) – Professional receipts > ₹50 L",    excl:false },
  { v:"44AB_c", l:"44AB(c) – Sec. 44AE opted out (excluded)",    excl:true  },
  { v:"44AB_d", l:"44AB(d) – Sec. 44ADA opted out (excluded)",   excl:true  },
  { v:"44AB_e", l:"44AB(e) – Sec. 44AD opted out (excluded)",    excl:true  },
];
const SEC_MAP  = Object.fromEntries(SEC_OPTS.map(s=>[s.v,s]));
const isExcl   = s => SEC_MAP[s]?.excl ?? false;
const secLabel = s => s.replace("44AB_","44AB(")+")" ;

const ENTITY_TYPES = ["Private Limited","Partnership Firm","Proprietorship","LLP","Individual","HUF","Trust/AOP","Other"];
const AUDIT_STATUSES = [
  { v:"notstarted", l:"Not Started",  color:"var(--color-text-secondary)" },
  { v:"pending",    l:"Pending",      color:"var(--color-text-danger)"    },
  { v:"inprogress", l:"In Progress",  color:"var(--color-text-info)"      },
  { v:"done",       l:"Done",         color:"var(--color-text-success)"   },
];
const TRI = [
  { v:"no",      l:"Pending",  color:"var(--color-text-secondary)" },
  { v:"partial", l:"Partial",  color:"var(--color-text-warning)"   },
  { v:"yes",     l:"Received", color:"var(--color-text-success)"   },
];
const fmtInr = n => { const v=Number(n); return v?("₹"+v.toLocaleString("en-IN")):""; };
const panReg = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const BLANK = { name:"",pan:"",type:"Private Limited",turnover:"",section:"44AB_a",partner:"",auditStatus:"pending",docs:"no",udin:"",remarks:"",fees:"no",feesAmt:"" };

function Chip({ val, options, onClick }) {
  const opt = options.find(o=>o.v===val) || options[0];
  return (
    <span onClick={onClick} style={{ cursor:"pointer", fontSize:12, padding:"2px 8px", borderRadius:4,
      border:`0.5px solid ${opt.color}`, color:opt.color, whiteSpace:"nowrap", userSelect:"none" }}>
      {opt.l}
    </span>
  );
}

function ColFilter({ type="text", options, value, onChange, placeholder="Filter…" }) {
  const base = { fontSize:11, width:"100%", padding:"3px 6px", borderRadius:4,
    border:"0.5px solid var(--color-border-tertiary)",
    background:"var(--color-background-primary)", color:"var(--color-text-secondary)",
    fontFamily:"inherit", outline:"none" };
  if(type==="select") return (
    <select value={value} onChange={e=>onChange(e.target.value)} style={base}>
      <option value="">All</option>
      {options.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  );
  return <input type="text" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={base}/>;
}

function InlineEdit({ value, onChange, mono, placeholder="" }) {
  const [v,setV] = useState(value);
  useEffect(()=>setV(value),[value]);
  return (
    <input value={v} onChange={e=>setV(e.target.value)} onBlur={()=>onChange(v)}
      onKeyDown={e=>{ if(e.key==="Enter") { onChange(v); e.target.blur(); } }}
      placeholder={placeholder}
      style={{ width:"100%", background:"transparent", border:"0.5px solid transparent", borderRadius:4,
        fontSize:12, fontFamily: mono?"var(--font-mono)":"inherit",
        color:"var(--color-text-primary)", padding:"2px 4px", outline:"none",
        cursor:"text" }}
      onFocus={e=>{ e.target.style.borderColor="var(--color-border-secondary)"; e.target.style.background="var(--color-background-secondary)"; }}
      onBlurCapture={e=>{ e.target.style.borderColor="transparent"; e.target.style.background="transparent"; }}
    />
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999,
      display:"flex", alignItems:"center", justifyContent:"center" }}
      onClick={e=>{ if(e.target===e.currentTarget) onClose(); }}>
      <div style={{ background:"var(--color-background-primary)", borderRadius:12,
        border:"0.5px solid var(--color-border-tertiary)", padding:"24px 28px",
        width:"100%", maxWidth:540, maxHeight:"90vh", overflowY:"auto", position:"relative" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
          <span style={{ fontSize:16, fontWeight:500 }}>{title}</span>
          <button onClick={onClose} style={{ background:"none", border:"none", cursor:"pointer",
            fontSize:18, color:"var(--color-text-secondary)" }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FormRow({ label, error, children, half }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:4, gridColumn: half?"auto":"span 2" }}>
      <label style={{ fontSize:11, color:"var(--color-text-secondary)", textTransform:"uppercase", letterSpacing:"0.06em" }}>{label}</label>
      {children}
      {error && <span style={{ fontSize:11, color:"var(--color-text-danger)" }}>{error}</span>}
    </div>
  );
}

function FormInput({ value, onChange, placeholder, mono, type="text", maxLength }) {
  return (
    <input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength}
      style={{ padding:"8px 10px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
        background:"var(--color-background-secondary)", color:"var(--color-text-primary)",
        fontFamily: mono?"var(--font-mono)":"inherit", fontSize:13,
        textTransform: mono?"uppercase":"none", outline:"none", width:"100%" }}/>
  );
}

function FormSelect({ value, onChange, children }) {
  return (
    <select value={value} onChange={e=>onChange(e.target.value)}
      style={{ padding:"8px 10px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
        background:"var(--color-background-secondary)", color:"var(--color-text-primary)",
        fontSize:13, outline:"none", width:"100%", fontFamily:"inherit" }}>
      {children}
    </select>
  );
}

export default function App() {
  const [clients, setClients]     = useState([]);
  const [firm, setFirm]           = useState({ name:"Nextgen Horizon Consultants LLP", partners:["CA Harsh","CA Partner"] });
  const [loading, setLoading]     = useState(true);
  const [saved, setSaved]         = useState(false);

  const [modal, setModal]         = useState(null); // null | "add" | "edit" | "config"
  const [editId, setEditId]       = useState(null);
  const [form, setForm]           = useState(BLANK);
  const [formErrs, setFormErrs]   = useState({});

  const [tabFilter, setTabFilter] = useState("all");
  const [sort, setSort]           = useState({ key:null, dir:1 });
  const [colFilters, setColFilters] = useState({ name:"",pan:"",section:"",counts:"",partner:"",auditStatus:"",docs:"",udin:"",remarks:"",fees:"" });

  useEffect(()=>{
    (async()=>{
      try {
        const cr = await window.storage.get(STORAGE_KEY);
        if(cr && cr.value) setClients(JSON.parse(cr.value));
        const fr = await window.storage.get(FIRM_KEY);
        if(fr && fr.value) setFirm(JSON.parse(fr.value));
      } catch(e){}
      setLoading(false);
    })();
  },[]);

  const persist = useCallback(async(newClients, newFirm) => {
    try {
      await window.storage.set(STORAGE_KEY, JSON.stringify(newClients??clients));
      await window.storage.set(FIRM_KEY,    JSON.stringify(newFirm??firm));
      setSaved(true); setTimeout(()=>setSaved(false),2000);
    } catch(e){}
  },[clients,firm]);

  const updateClients = (newC, newF) => {
    if(newC!==undefined) setClients(newC);
    if(newF!==undefined) setFirm(newF);
    persist(newC??clients, newF??firm);
  };

  // computed
  const partners = firm.partners.filter(p=>p.trim());
  const eligible  = clients.filter(c=>!isExcl(c.section)).length;
  const limit     = partners.length * 60;

  // sort + filter
  function getVisible() {
    let list = clients.filter(c => {
      const cf = colFilters;
      if(tabFilter==="44AB"          && !["44AB_a","44AB_b"].includes(c.section)) return false;
      if(tabFilter==="44AD"          && c.section!=="44AB_e") return false;
      if(tabFilter==="44ADA"         && c.section!=="44AB_d") return false;
      if(tabFilter==="44AE"          && c.section!=="44AB_c") return false;
      if(tabFilter==="pending_audit" && c.auditStatus==="done") return false;
      if(tabFilter==="pending_fees"  && c.fees==="yes") return false;
      if(tabFilter==="pending_docs"  && c.docs==="yes") return false;
      if(tabFilter==="no_udin"       && c.udin?.trim()) return false;
      if(cf.name    && !c.name.toLowerCase().includes(cf.name.toLowerCase())) return false;
      if(cf.pan     && !(c.pan||"").toLowerCase().includes(cf.pan.toLowerCase())) return false;
      if(cf.section && c.section!==cf.section) return false;
      if(cf.counts  && (isExcl(c.section)?"no":"yes")!==cf.counts) return false;
      if(cf.partner && c.partner!==cf.partner) return false;
      if(cf.auditStatus && c.auditStatus!==cf.auditStatus) return false;
      if(cf.docs    && c.docs!==cf.docs) return false;
      if(cf.udin    && !(c.udin||"").toLowerCase().includes(cf.udin.toLowerCase())) return false;
      if(cf.remarks && !(c.remarks||"").toLowerCase().includes(cf.remarks.toLowerCase())) return false;
      if(cf.fees    && c.fees!==cf.fees) return false;
      return true;
    });
    if(sort.key) {
      list = [...list].sort((a,b)=>String(a[sort.key]||"").localeCompare(String(b[sort.key]||""))*sort.dir);
    }
    return list;
  }

  function doSort(key) {
    setSort(s => s.key===key ? { key, dir:s.dir*-1 } : { key, dir:1 });
  }
  function setCF(k,v) { setColFilters(f=>({...f,[k]:v})); }

  // cycle helpers
  function cycle(id, field, opts) {
    const nc = clients.map(c=>{
      if(c.id!==id) return c;
      const i = opts.indexOf(c[field]); return {...c,[field]:opts[(i+1)%opts.length]};
    });
    updateClients(nc);
  }
  function updateField(id, field, val) {
    const nc = clients.map(c=>c.id===id?{...c,[field]:val}:c);
    updateClients(nc);
  }

  // modal helpers
  function openAdd() { setForm({...BLANK, partner:partners[0]||""}); setFormErrs({}); setEditId(null); setModal("add"); }
  function openEdit(c) { setForm({...BLANK,...c}); setFormErrs({}); setEditId(c.id); setModal("edit"); }
  function closeModal() { setModal(null); }

  function validateAndSave() {
    const errs = {};
    const name = form.name.trim();
    const pan  = form.pan.trim().toUpperCase();
    if(!name) errs.name="Name is required.";
    if(!pan)  errs.pan="PAN is required.";
    else if(!panReg.test(pan)) errs.pan="Invalid PAN format (e.g. AABCT1234A).";
    const others = clients.filter(c=>c.id!==editId);
    if(!errs.name && others.some(c=>c.name.trim().toLowerCase()===name.toLowerCase())) errs.name="Duplicate: client name already exists.";
    if(!errs.pan  && pan && others.some(c=>(c.pan||"").toUpperCase()===pan)) errs.pan="Duplicate: PAN already assigned to another client.";
    if(Object.keys(errs).length) { setFormErrs(errs); return; }
    const record = {...form, name, pan, id: editId||Date.now().toString() };
    const nc = editId ? clients.map(c=>c.id===editId?record:c) : [...clients,record];
    updateClients(nc); closeModal();
  }

  function deleteClient(id) {
    if(!confirm("Delete this client?")) return;
    updateClients(clients.filter(c=>c.id!==id));
  }

  function exportCSV() {
    const hdr=["#","Client Name","PAN","Entity Type","Turnover","Section","Counts Limit?","Partner","Audit Status","Docs","UDIN","Remarks","Fees","Fees Amount"];
    const rows=clients.map((c,i)=>[
      i+1,
      c.name,
      c.pan||"",
      c.type||"",
      c.turnover||"",
      secLabel(c.section),
      isExcl(c.section)?"No":"Yes",
      c.partner||"",
      AUDIT_STATUSES.find(a=>a.v===c.auditStatus)?.l || c.auditStatus || "Pending",
      TRI.find(t=>t.v===c.docs)?.l || c.docs || "Pending",
      c.udin||"",
      (c.remarks||"").replace(/"/g, '""'),
      TRI.find(t=>t.v===c.fees)?.l || c.fees || "Pending",
      c.feesAmt||""
    ]);
    const csv=[hdr,...rows].map(r=>r.map(v=>`"${v}"`).join(",")).join("\n");
    const a=document.createElement("a"); a.href="data:text/csv;charset=utf-8,"+encodeURIComponent(csv);
    a.download=`NHC_TaxAudit_${new Date().toISOString().slice(0,10)}.csv`; a.click();
  }

  function parseCSV(text) {
    const lines = [];
    let cur = '';
    let inQuotes = false;
    let row = [];

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      const nextC = text[i + 1];

      if (c === '"') {
        if (inQuotes && nextC === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (c === ',' && !inQuotes) {
        row.push(cur.trim());
        cur = '';
      } else if ((c === '\r' || c === '\n') && !inQuotes) {
        if (c === '\r' && nextC === '\n') {
          i++;
        }
        row.push(cur.trim());
        cur = '';
        if (row.some(cell => cell.length > 0)) {
          lines.push(row);
        }
        row = [];
      } else {
        cur += c;
      }
    }
    if (cur.length > 0 || row.length > 0) {
      row.push(cur.trim());
      if (row.some(cell => cell.length > 0)) {
        lines.push(row);
      }
    }
    return lines;
  }

  function handleCSVImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const rows = parseCSV(evt.target.result);
        if (rows.length < 2) {
          alert("CSV file is empty or missing headers.");
          return;
        }

        const headerRow = rows[0].map(h => h.toLowerCase().trim());
        
        const getIdx = (candidates) => headerRow.findIndex(h => candidates.some(c => h.includes(c)));

        const nameIdx = getIdx(["client name", "name", "client"]);
        const panIdx = getIdx(["pan"]);
        const typeIdx = getIdx(["entity type", "entity", "type"]);
        const turnoverIdx = getIdx(["turnover"]);
        const secIdx = getIdx(["section"]);
        const partnerIdx = getIdx(["partner"]);
        const statusIdx = getIdx(["audit status", "audit"]);
        const docsIdx = getIdx(["docs"]);
        const udinIdx = getIdx(["udin"]);
        const remarksIdx = getIdx(["remarks"]);
        const feesAmtIdx = getIdx(["fees amount", "feesamt", "fee amount"]);
        const feesIdx = headerRow.findIndex(h => h === "fees" || h === "fees status" || h === "fee status");

        if (nameIdx === -1) {
          alert("Invalid CSV format. Header 'Client Name' or 'Name' is required.");
          return;
        }

        const importedClients = [];
        let skipped = 0;

        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          const name = (r[nameIdx] || "").trim();
          if (!name) { skipped++; continue; }

          const pan = panIdx !== -1 ? (r[panIdx] || "").trim().toUpperCase() : "";
          
          let type = "Private Limited";
          if (typeIdx !== -1 && r[typeIdx]) {
            const rawType = r[typeIdx].trim();
            const matched = ENTITY_TYPES.find(t => t.toLowerCase() === rawType.toLowerCase());
            if (matched) type = matched;
          }

          const turnover = turnoverIdx !== -1 ? (r[turnoverIdx] || "").replace(/[^0-9.]/g, "") : "";

          // Section reverse mapping
          let section = "44AB_a";
          if (secIdx !== -1 && r[secIdx]) {
            const rawSec = r[secIdx].toLowerCase();
            if (rawSec.includes("44ab(a)") || rawSec.includes("44ab_a") || rawSec.includes("turnover >") || rawSec.includes("1 cr")) section = "44AB_a";
            else if (rawSec.includes("44ab(b)") || rawSec.includes("44ab_b") || rawSec.includes("receipts >") || rawSec.includes("50 l")) section = "44AB_b";
            else if (rawSec.includes("44ab(c)") || rawSec.includes("44ab_c") || rawSec.includes("44ae")) section = "44AB_c";
            else if (rawSec.includes("44ab(d)") || rawSec.includes("44ab_d") || rawSec.includes("44ada")) section = "44AB_d";
            else if (rawSec.includes("44ab(e)") || rawSec.includes("44ab_e") || rawSec.includes("44ad")) section = "44AB_e";
          }

          const partner = partnerIdx !== -1 && (r[partnerIdx] || "").trim() ? r[partnerIdx].trim() : (partners[0] || "");

          // Audit status mapping
          let auditStatus = "pending";
          if (statusIdx !== -1 && r[statusIdx]) {
            const s = r[statusIdx].toLowerCase().trim();
            if (s === "done" || s === "completed") auditStatus = "done";
            else if (s === "in progress" || s === "inprogress") auditStatus = "inprogress";
            else if (s === "not started" || s === "notstarted") auditStatus = "notstarted";
            else if (s === "pending") auditStatus = "pending";
          }

          // Docs mapping
          let docs = "no";
          if (docsIdx !== -1 && r[docsIdx]) {
            const d = r[docsIdx].toLowerCase().trim();
            if (d === "received" || d === "yes") docs = "yes";
            else if (d === "partial") docs = "partial";
            else if (d === "pending" || d === "no") docs = "no";
          }

          const udin = udinIdx !== -1 ? (r[udinIdx] || "").trim().toUpperCase() : "";
          const remarks = remarksIdx !== -1 ? (r[remarksIdx] || "").trim() : "";

          // Fees status mapping
          let fees = "no";
          if (feesIdx !== -1 && r[feesIdx]) {
            const f = r[feesIdx].toLowerCase().trim();
            if (f === "received" || f === "yes") fees = "yes";
            else if (f === "partial") fees = "partial";
            else if (f === "pending" || f === "no") fees = "no";
          }

          const feesAmt = feesAmtIdx !== -1 ? (r[feesAmtIdx] || "").replace(/[^0-9.]/g, "") : "";

          importedClients.push({
            id: (Date.now() + i).toString() + Math.random().toString(36).substring(2, 5),
            name,
            pan,
            type,
            turnover,
            section,
            partner,
            auditStatus,
            docs,
            udin,
            remarks,
            fees,
            feesAmt
          });
        }

        if (importedClients.length === 0) {
          alert("No valid clients found in CSV.");
          return;
        }

        const shouldAppend = confirm(
          `Found ${importedClients.length} clients in CSV.\n\nClick OK to APPEND / UPDATE existing client list (${clients.length} current clients).\nClick CANCEL to OVERWRITE current list.`
        );

        if (shouldAppend) {
          const merged = [...clients];
          let added = 0, updated = 0;
          importedClients.forEach(newC => {
            const existingIdx = merged.findIndex(c => 
              (newC.pan && c.pan && c.pan.toUpperCase() === newC.pan.toUpperCase()) ||
              (c.name.trim().toLowerCase() === newC.name.trim().toLowerCase())
            );
            if (existingIdx !== -1) {
              merged[existingIdx] = { ...merged[existingIdx], ...newC, id: merged[existingIdx].id };
              updated++;
            } else {
              merged.push(newC);
              added++;
            }
          });
          updateClients(merged);
          alert(`CSV Imported Successfully!\n✓ ${added} clients added\n✓ ${updated} clients updated`);
        } else {
          updateClients(importedClients);
          alert(`CSV Imported Successfully!\n✓ Overwrote list with ${importedClients.length} clients`);
        }
      } catch (err) {
        alert("Error importing CSV: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function exportJSON() {
    const data = { clients, firm, version: "4.0", timestamp: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `NHC_TaxAudit_Backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click(); URL.revokeObjectURL(url);
  }

  function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = JSON.parse(evt.target.result);
        if (data.clients && data.firm) {
          if (confirm("This will overwrite current data. Continue?")) {
            updateClients(data.clients, data.firm);
            alert("Data restored successfully!");
          }
        } else { alert("Invalid backup file format."); }
      } catch (err) { alert("Error reading file: " + err.message); }
    };
    reader.readAsText(file);
    e.target.value = ""; // reset
  }

  function SortTh({ k, children, style={} }) {
    const icon = sort.key===k ? (sort.dir===1?" ▲":" ▼") : "";
    return (
      <th onClick={()=>doSort(k)} style={{ cursor:"pointer", fontSize:10, fontWeight:500,
        textTransform:"uppercase", letterSpacing:"0.07em", color:"var(--color-text-secondary)",
        padding:"8px 8px 3px", textAlign:"left", whiteSpace:"nowrap", userSelect:"none", ...style }}>
        {children}{icon}
      </th>
    );
  }

  const visible = getVisible();
  const tabs = [
    { id:"all",          l:"All" },
    { id:"44AB",         l:"44AB (counted)" },
    { id:"44AD",         l:"44AD (excl.)" },
    { id:"44ADA",        l:"44ADA (excl.)" },
    { id:"44AE",         l:"44AE (excl.)" },
    { id:"pending_audit",l:"Audit Pending" },
    { id:"pending_fees", l:"Fees Pending" },
    { id:"pending_docs", l:"Docs Pending" },
    { id:"no_udin",      l:"UDIN Missing" },
  ];

  if(loading) return <div style={{ padding:32, color:"var(--color-text-secondary)", fontSize:14 }}>Loading…</div>;

  const thBase = { fontSize:10, fontWeight:500, textTransform:"uppercase", letterSpacing:"0.07em",
    color:"var(--color-text-secondary)", padding:"8px 8px 3px", textAlign:"left", whiteSpace:"nowrap" };
  const tdBase = { padding:"9px 8px", fontSize:12, verticalAlign:"middle", borderBottom:"0.5px solid var(--color-border-tertiary)" };

  return (
    <div style={{ padding:"0 0 40px" }}>
      {/* HEADER */}
      <div style={{ padding:"16px 20px", borderBottom:"0.5px solid var(--color-border-tertiary)",
        display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 }}>
        <div>
          <div style={{ fontSize:16, fontWeight:500 }}>Tax Audit Tracker</div>
          <div style={{ fontSize:11, color:"var(--color-text-secondary)", marginTop:2 }}>
            Nextgen Horizon Consultants LLP · Sec. 44AB · FY 2025-26 · ICAI Guidelines 2025 (w.e.f. 01.04.2026)
          </div>
        </div>
        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
          <div style={{ marginRight:12, display:"flex", alignItems:"center", gap:4 }}>
             <span style={{ width:6, height:6, borderRadius:"50%", background:"var(--color-text-success)" }}></span>
             <span style={{ fontSize:10, color:"var(--color-text-secondary)", textTransform:"uppercase", letterSpacing:"0.04em" }}>Stored Locally</span>
          </div>
          {saved && <span style={{ fontSize:11, color:"var(--color-text-success)" }}>✓ Saved</span>}
          <button onClick={()=>setModal("config")} style={{ fontSize:12, padding:"5px 12px", borderRadius:6,
            border:"0.5px solid var(--color-border-secondary)", background:"none", cursor:"pointer",
            color:"var(--color-text-secondary)", fontFamily:"inherit" }}>
            ⚙ Partners: {partners.length}
          </button>
          <button onClick={exportCSV} style={{ fontSize:12, padding:"5px 12px", borderRadius:6,
            border:"0.5px solid var(--color-border-secondary)", background:"none", cursor:"pointer",
            color:"var(--color-text-secondary)", fontFamily:"inherit" }}>
            ↓ Export CSV
          </button>
          <label style={{ fontSize:12, padding:"5px 12px", borderRadius:6,
            border:"0.5px solid var(--color-border-secondary)", background:"none", cursor:"pointer",
            color:"var(--color-text-secondary)", fontFamily:"inherit", display:"inline-flex", alignItems:"center" }}>
            ↑ Upload CSV
            <input type="file" accept=".csv" onChange={handleCSVImport} style={{ display:"none" }}/>
          </label>
          <button onClick={openAdd} style={{ fontSize:12, padding:"5px 14px", borderRadius:6,
            background:"var(--color-text-primary)", color:"var(--color-background-primary)",
            border:"none", cursor:"pointer", fontWeight:500, fontFamily:"inherit" }}>
            + Add Client
          </button>
        </div>
      </div>

      {/* STATS */}
      <div style={{ display:"flex", gap:10, padding:"14px 20px", flexWrap:"wrap", borderBottom:"0.5px solid var(--color-border-tertiary)" }}>
        {[
          { l:"Total Clients",   v:clients.length,                                         color:"var(--color-text-primary)" },
          { l:"Eligible Audits", v:eligible,                                                color:"var(--color-text-info)" },
          { l:"Max Limit",       v:limit,                                                   color:"var(--color-text-warning)" },
          { l:"Slots Remaining", v:Math.max(0,limit-eligible),                             color:"var(--color-text-success)" },
          { l:"Audits Done",     v:clients.filter(c=>c.auditStatus==="done").length,        color:"var(--color-text-success)" },
          { l:"Audit Pending",   v:clients.filter(c=>c.auditStatus!=="done").length,       color:"var(--color-text-danger)" },
          { l:"UDIN Generated",  v:clients.filter(c=>c.udin?.trim()).length,               color:"var(--color-text-info)" },
          { l:"Docs Pending",    v:clients.filter(c=>c.docs!=="yes").length,               color:"var(--color-text-danger)" },
        ].map(s=>(
          <div key={s.l} style={{ background:"var(--color-background-secondary)", borderRadius:8,
            border:"0.5px solid var(--color-border-tertiary)", padding:"8px 14px", minWidth:100, textAlign:"center" }}>
            <div style={{ fontSize:20, fontWeight:500, color:s.color, fontFamily:"var(--font-mono)" }}>{s.v}</div>
            <div style={{ fontSize:10, color:"var(--color-text-secondary)", textTransform:"uppercase", letterSpacing:"0.07em", marginTop:2 }}>{s.l}</div>
          </div>
        ))}
      </div>

      {/* LIMIT NOTE */}
      <div style={{ margin:"14px 20px 0", padding:"10px 16px", borderRadius:8, fontSize:12,
        borderLeft:"2px solid var(--color-border-warning)", background:"var(--color-background-secondary)",
        color:"var(--color-text-secondary)", lineHeight:1.7 }}>
        <strong style={{ color:"var(--color-text-warning)" }}>ICAI Guidelines 2025</strong> · Limit: <strong>60 assignments per CA/partner per FY</strong> ·
        Excluded from count: 44AB(c)→44AE · 44AB(d)→44ADA · 44AB(e)→44AD · Revised reports not counted · Head office + branches = one assignment
      </div>

      {/* TABS */}
      <div style={{ display:"flex", gap:6, padding:"14px 20px 10px", flexWrap:"wrap" }}>
        {tabs.map(t=>(
          <button key={t.id} onClick={()=>setTabFilter(t.id)}
            style={{ fontSize:11, padding:"4px 12px", borderRadius:20, cursor:"pointer", fontFamily:"inherit",
              border:`0.5px solid ${tabFilter===t.id?"var(--color-text-primary)":"var(--color-border-secondary)"}`,
              background: tabFilter===t.id?"var(--color-text-primary)":"transparent",
              color: tabFilter===t.id?"var(--color-background-primary)":"var(--color-text-secondary)",
              fontWeight: tabFilter===t.id?500:400 }}>
            {t.l}
          </button>
        ))}
      </div>

      {/* TABLE */}
      <div style={{ margin:"0 20px", border:"0.5px solid var(--color-border-tertiary)", borderRadius:8, overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse", minWidth:1300 }}>
          <thead>
            <tr style={{ background:"var(--color-background-secondary)" }}>
              <th style={{...thBase,width:32}}>#</th>
              <SortTh k="name">Client</SortTh>
              <SortTh k="pan">PAN</SortTh>
              <SortTh k="section">Section</SortTh>
              <th style={{...thBase,textAlign:"center"}}>Limit?</th>
              <SortTh k="partner">Partner</SortTh>
              <SortTh k="auditStatus">Audit</SortTh>
              <SortTh k="docs">Docs</SortTh>
              <th style={thBase}>UDIN</th>
              <th style={thBase}>Remarks</th>
              <SortTh k="fees">Fees</SortTh>
              <th style={{...thBase,width:56}}></th>
            </tr>
            <tr style={{ background:"var(--color-background-secondary)", borderBottom:"0.5px solid var(--color-border-tertiary)" }}>
              <th style={{ padding:"2px 4px 6px" }}></th>
              <th style={{ padding:"2px 6px 6px" }}><ColFilter value={colFilters.name} onChange={v=>setCF("name",v)}/></th>
              <th style={{ padding:"2px 6px 6px" }}><ColFilter value={colFilters.pan}  onChange={v=>setCF("pan",v)}/></th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.section} onChange={v=>setCF("section",v)}
                  options={SEC_OPTS.map(s=>({v:s.v,l:secLabel(s.v)}))}/>
              </th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.counts} onChange={v=>setCF("counts",v)}
                  options={[{v:"yes",l:"Yes"},{v:"no",l:"No"}]}/>
              </th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.partner} onChange={v=>setCF("partner",v)}
                  options={partners.map(p=>({v:p,l:p}))}/>
              </th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.auditStatus} onChange={v=>setCF("auditStatus",v)}
                  options={AUDIT_STATUSES.map(a=>({v:a.v,l:a.l}))}/>
              </th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.docs} onChange={v=>setCF("docs",v)}
                  options={TRI.map(t=>({v:t.v,l:t.l}))}/>
              </th>
              <th style={{ padding:"2px 6px 6px" }}><ColFilter value={colFilters.udin}    onChange={v=>setCF("udin",v)}/></th>
              <th style={{ padding:"2px 6px 6px" }}><ColFilter value={colFilters.remarks} onChange={v=>setCF("remarks",v)}/></th>
              <th style={{ padding:"2px 6px 6px" }}>
                <ColFilter type="select" value={colFilters.fees} onChange={v=>setCF("fees",v)}
                  options={TRI.map(t=>({v:t.v,l:t.l}))}/>
              </th>
              <th style={{ padding:"2px 4px 6px" }}></th>
            </tr>
          </thead>
          <tbody>
            {visible.length===0 && (
              <tr><td colSpan={12} style={{ padding:"40px 20px", textAlign:"center", color:"var(--color-text-secondary)", fontSize:13 }}>
                {clients.length===0 ? "No clients yet. Click + Add Client to begin." : "No records match the current filters."}
              </td></tr>
            )}
            {visible.map((c,i)=>{
              const excl = isExcl(c.section);
              return (
                <tr key={c.id} style={{ background: i%2===0?"transparent":"var(--color-background-secondary)" }}>
                  <td style={{...tdBase,color:"var(--color-text-secondary)",width:32,fontSize:11}}>{i+1}</td>
                  <td style={{...tdBase,minWidth:170}}>
                    <div style={{ fontWeight:500, fontSize:13 }}>{c.name}</div>
                    <div style={{ fontSize:11, color:"var(--color-text-secondary)" }}>{c.type}{c.partner?" · "+c.partner:""}</div>
                    {c.turnover ? <div style={{ fontSize:11, color:"var(--color-text-success)" }}>{fmtInr(c.turnover)}</div> : null}
                  </td>
                  <td style={{...tdBase}}>
                    <span style={{ fontFamily:"var(--font-mono)", fontSize:12, color:"var(--color-text-info)" }}>{c.pan||"—"}</span>
                  </td>
                  <td style={tdBase}>
                    <span style={{ fontSize:11, padding:"2px 8px", borderRadius:4, whiteSpace:"nowrap",
                      background: excl?"var(--color-background-success)":"var(--color-background-info)",
                      color: excl?"var(--color-text-success)":"var(--color-text-info)",
                      border: `0.5px solid ${excl?"var(--color-border-success)":"var(--color-border-info)"}` }}>
                      {secLabel(c.section)}
                    </span>
                    {excl && <div style={{ fontSize:10, color:"var(--color-text-success)", marginTop:2 }}>Excluded</div>}
                  </td>
                  <td style={{...tdBase,textAlign:"center"}}>
                    <span style={{ fontSize:12, fontWeight:500,
                      color: excl?"var(--color-text-secondary)":"var(--color-text-info)" }}>
                      {excl?"No":"Yes"}
                    </span>
                  </td>
                  <td style={{...tdBase,fontSize:12,color:"var(--color-text-secondary)",whiteSpace:"nowrap"}}>{c.partner||"—"}</td>
                  <td style={tdBase}>
                    <Chip val={c.auditStatus||"pending"} options={AUDIT_STATUSES}
                      onClick={()=>cycle(c.id,"auditStatus",AUDIT_STATUSES.map(a=>a.v))}/>
                  </td>
                  <td style={tdBase}>
                    <Chip val={c.docs||"no"} options={TRI}
                      onClick={()=>cycle(c.id,"docs",TRI.map(t=>t.v))}/>
                  </td>
                  <td style={{...tdBase,minWidth:150}}>
                    <InlineEdit value={c.udin||""} onChange={v=>updateField(c.id,"udin",v)} mono placeholder="Enter UDIN…"/>
                  </td>
                  <td style={{...tdBase,minWidth:160}}>
                    <InlineEdit value={c.remarks||""} onChange={v=>updateField(c.id,"remarks",v)} placeholder="Remarks…"/>
                  </td>
                  <td style={tdBase}>
                    <Chip val={c.fees||"no"} options={TRI}
                      onClick={()=>cycle(c.id,"fees",TRI.map(t=>t.v))}/>
                  </td>
                  <td style={{...tdBase,whiteSpace:"nowrap"}}>
                    <button onClick={()=>openEdit(c)} style={{ background:"none", border:"none", cursor:"pointer",
                      color:"var(--color-text-info)", fontSize:14, padding:"2px 4px", marginRight:2 }} title="Edit">✎</button>
                    <button onClick={()=>deleteClient(c.id)} style={{ background:"none", border:"none", cursor:"pointer",
                      color:"var(--color-text-danger)", fontSize:14, padding:"2px 4px" }} title="Delete">✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ADD / EDIT MODAL */}
      {(modal==="add"||modal==="edit") && (
        <Modal title={modal==="add"?"Add New Client":"Edit Client"} onClose={closeModal}>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
            <FormRow label="Client Name *" error={formErrs.name}>
              <FormInput value={form.name} onChange={v=>setForm(f=>({...f,name:v}))} placeholder="e.g. Rajesh Textile Mills Pvt. Ltd."/>
            </FormRow>
            <FormRow label="PAN *" error={formErrs.pan} half>
              <FormInput value={form.pan} onChange={v=>setForm(f=>({...f,pan:v.toUpperCase()}))} placeholder="AABCT1234A" mono maxLength={10}/>
            </FormRow>
            <FormRow label="Entity Type" half>
              <FormSelect value={form.type} onChange={v=>setForm(f=>({...f,type:v}))}>
                {ENTITY_TYPES.map(t=><option key={t}>{t}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Turnover / Gross Receipts (₹)" half>
              <FormInput value={form.turnover} onChange={v=>setForm(f=>({...f,turnover:v}))} placeholder="e.g. 15000000" type="number"/>
            </FormRow>
            <FormRow label="Section under Audit *" half>
              <FormSelect value={form.section} onChange={v=>setForm(f=>({...f,section:v}))}>
                {SEC_OPTS.map(s=><option key={s.v} value={s.v}>{s.l}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Assigned Partner / CA" half>
              <FormSelect value={form.partner} onChange={v=>setForm(f=>({...f,partner:v}))}>
                {partners.map(p=><option key={p} value={p}>{p}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Audit Status" half>
              <FormSelect value={form.auditStatus} onChange={v=>setForm(f=>({...f,auditStatus:v}))}>
                {AUDIT_STATUSES.map(a=><option key={a.v} value={a.v}>{a.l}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Docs / Data Received?" half>
              <FormSelect value={form.docs} onChange={v=>setForm(f=>({...f,docs:v}))}>
                {TRI.map(t=><option key={t.v} value={t.v}>{t.l}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Fees Received?" half>
              <FormSelect value={form.fees} onChange={v=>setForm(f=>({...f,fees:v}))}>
                {TRI.map(t=><option key={t.v} value={t.v}>{t.l}</option>)}
              </FormSelect>
            </FormRow>
            <FormRow label="Fees Amount (₹)" half>
              <FormInput value={form.feesAmt} onChange={v=>setForm(f=>({...f,feesAmt:v}))} placeholder="e.g. 25000" type="number"/>
            </FormRow>
            <FormRow label="UDIN">
              <FormInput value={form.udin} onChange={v=>setForm(f=>({...f,udin:v.toUpperCase()}))} placeholder="25XXXXAAAAAAAXXXXXXXX" mono/>
            </FormRow>
            {isExcl(form.section) && (
              <div style={{ gridColumn:"span 2", padding:"10px 14px", borderRadius:6, fontSize:12,
                background:"var(--color-background-success)", color:"var(--color-text-success)",
                border:"0.5px solid var(--color-border-success)" }}>
                ✓ This section is excluded from the 60-audit limit per ICAI Guidelines 2025.
              </div>
            )}
            <FormRow label="Remarks">
              <textarea value={form.remarks} onChange={e=>setForm(f=>({...f,remarks:e.target.value}))} rows={3}
                placeholder="Deadlines, notes, follow-up info…"
                style={{ padding:"8px 10px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
                  background:"var(--color-background-secondary)", color:"var(--color-text-primary)",
                  fontSize:13, outline:"none", width:"100%", fontFamily:"inherit", resize:"vertical" }}/>
            </FormRow>
          </div>
          <div style={{ display:"flex", gap:8, justifyContent:"flex-end", marginTop:20 }}>
            <button onClick={closeModal} style={{ padding:"7px 16px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
              background:"none", cursor:"pointer", fontSize:13, fontFamily:"inherit", color:"var(--color-text-secondary)" }}>Cancel</button>
            <button onClick={validateAndSave} style={{ padding:"7px 18px", borderRadius:6, border:"none",
              background:"var(--color-text-primary)", color:"var(--color-background-primary)",
              cursor:"pointer", fontSize:13, fontWeight:500, fontFamily:"inherit" }}>Save</button>
          </div>
        </Modal>
      )}

      {/* CONFIG MODAL */}
      {modal==="config" && (
        <Modal title="Firm Configuration" onClose={closeModal}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <FormRow label="Firm Name">
              <FormInput value={firm.name} onChange={v=>setFirm(f=>({...f,name:v}))} placeholder="Firm name"/>
            </FormRow>
            <div style={{ fontSize:11, color:"var(--color-text-secondary)", textTransform:"uppercase", letterSpacing:"0.06em" }}>Partners / CAs</div>
            {firm.partners.map((p,i)=>(
              <div key={i} style={{ display:"flex", gap:8, alignItems:"center" }}>
                <input value={p} onChange={e=>{ const ps=[...firm.partners]; ps[i]=e.target.value; setFirm(f=>({...f,partners:ps})); }}
                  placeholder="CA Name" style={{ flex:1, padding:"8px 10px", borderRadius:6,
                    border:"0.5px solid var(--color-border-secondary)", background:"var(--color-background-secondary)",
                    color:"var(--color-text-primary)", fontSize:13, outline:"none", fontFamily:"inherit" }}/>
                {firm.partners.length>1 && (
                  <button onClick={()=>{ const ps=firm.partners.filter((_,j)=>j!==i); setFirm(f=>({...f,partners:ps})); }}
                    style={{ background:"none", border:"none", cursor:"pointer", color:"var(--color-text-danger)", fontSize:16, padding:"2px 6px" }}>✕</button>
                )}
              </div>
            ))}
            <button onClick={()=>setFirm(f=>({...f,partners:[...f.partners,""]}))}
              style={{ padding:"6px 14px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
                background:"none", cursor:"pointer", fontSize:12, fontFamily:"inherit", color:"var(--color-text-secondary)" }}>
              + Add Partner
            </button>
            <div style={{ padding:"10px 14px", borderRadius:6, fontSize:12, background:"var(--color-background-warning)",
              color:"var(--color-text-warning)", border:"0.5px solid var(--color-border-warning)" }}>
              Firm max limit = 60 × {firm.partners.filter(p=>p.trim()).length} partners = {firm.partners.filter(p=>p.trim()).length*60} assignments
            </div>
            <div style={{ marginTop:10, borderTop:"0.5px solid var(--color-border-tertiary)", paddingTop:14 }}>
              <div style={{ fontSize:11, color:"var(--color-text-secondary)", textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:8 }}>Master Backup (Persistence)</div>
              <div style={{ display:"flex", gap:10 }}>
                <button onClick={exportJSON}
                  style={{ flex:1, padding:"8px 12px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
                    background:"none", cursor:"pointer", fontSize:12, fontFamily:"inherit", color:"var(--color-text-primary)" }}>
                  ↓ Download Backup (.json)
                </button>
                <label style={{ flex:1, padding:"8px 12px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
                    background:"none", cursor:"pointer", fontSize:12, fontFamily:"inherit", color:"var(--color-text-primary)", textAlign:"center" }}>
                  ↑ Restore from File
                  <input type="file" accept=".json" onChange={handleImport} style={{ display:"none" }}/>
                </label>
              </div>
              <div style={{ fontSize:10, color:"var(--color-text-secondary)", marginTop:6, fontStyle:"italic" }}>
                Tip: Download a backup periodically. Restore if you clear browser data or switch devices.
              </div>
            </div>
          </div>
          <div style={{ display:"flex", gap:8, justifyContent:"flex-end", marginTop:20 }}>
            <button onClick={closeModal} style={{ padding:"7px 16px", borderRadius:6, border:"0.5px solid var(--color-border-secondary)",
              background:"none", cursor:"pointer", fontSize:13, fontFamily:"inherit", color:"var(--color-text-secondary)" }}>Cancel</button>
            <button onClick={()=>{ updateClients(undefined, firm); closeModal(); }}
              style={{ padding:"7px 18px", borderRadius:6, border:"none",
                background:"var(--color-text-primary)", color:"var(--color-background-primary)",
                cursor:"pointer", fontSize:13, fontWeight:500, fontFamily:"inherit" }}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* Laminates Inventory — Frontend (Admin/User)
   Host on GitHub Pages. Connect to Google Sheets via Google Apps Script.
   1) Set GAS_WEBAPP_URL below to your deployed Apps Script Web App URL (exec).
   2) Until set, the app runs in Demo Mode using local sample data.
*/

// ====== SET THIS TO YOUR APPS SCRIPT WEB APP URL (ends with /exec) ======
const GAS_WEBAPP_URL = ""; // e.g., "https://script.google.com/macros/s/AKfycbxyz.../exec"
// =======================================================================

// Helpers
const $ = (q) => document.querySelector(q);
const $$ = (q) => Array.from(document.querySelectorAll(q));
const toast = (msg) => alert(msg); // simple

// State
let auth = { token: null, role: "user", email: null };
let inventory = []; // rows from backend
let categories = new Set(), finishes = new Set(), thicknesses = new Set();

const isDemo = !GAS_WEBAPP_URL;

// Demo data (only used if no backend URL provided)
const demoData = {
  users: [
    { role: "admin", email: "admin@demo.com", password: "admin123" },
    { role: "user", email: "user@demo.com", password: "user123" },
  ],
  inventory: [
    { SKU: "LAM-NT-0001", Name: "Nut Brown", Category: "Wood", Finish: "Matte", Thickness: "1", Size: "8x4", MRP: 1200, Stock: 8, ReorderLevel: 10 },
    { SKU: "LAM-WH-0002", Name: "Polar White", Category: "Solid", Finish: "Glossy", Thickness: "1", Size: "8x4", MRP: 900, Stock: 32, ReorderLevel: 12 },
    { SKU: "LAM-CR-0003", Name: "Concrete Grey", Category: "Stone", Finish: "Suede", Thickness: "1", Size: "8x4", MRP: 1400, Stock: 5, ReorderLevel: 8 },
    { SKU: "LAM-TE-0004", Name: "Teak Classic", Category: "Wood", Finish: "Matte", Thickness: "1", Size: "8x4", MRP: 1500, Stock: 18, ReorderLevel: 10 },
    { SKU: "LAM-BL-0005", Name: "Blue Mist", Category: "Solid", Finish: "Matte", Thickness: "0.8", Size: "8x4", MRP: 800, Stock: 2, ReorderLevel: 6 },
  ],
  sales: [
    { SKU: "LAM-WH-0002", qty: 52 },
    { SKU: "LAM-TE-0004", qty: 39 },
    { SKU: "LAM-CR-0003", qty: 31 },
    { SKU: "LAM-NT-0001", qty: 22 },
    { SKU: "LAM-BL-0005", qty: 15 },
  ]
};

// ====== API ======
async function api(path, payload) {
  if (isDemo) return demoApi(path, payload);

  const res = await fetch(GAS_WEBAPP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, payload, token: auth.token })
  });
  if (!res.ok) throw new Error("Network error");
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

// Demo API mock
async function demoApi(path, payload) {
  await new Promise(r => setTimeout(r, 200)); // simulate delay
  if (path === "/auth/login") {
    const u = demoData.users.find(x => x.email === payload.email && x.password === payload.password);
    if (!u) return { error: "Invalid credentials" };
    return { token: "demo-token", role: u.role, email: u.email };
  }
  if (path === "/inventory/list") {
    return { items: demoData.inventory };
  }
  if (path === "/inventory/adjust") {
    const { sku, delta } = payload;
    const row = demoData.inventory.find(x => x.SKU.toLowerCase() === sku.toLowerCase());
    if (!row) return { error: "SKU not found" };
    row.Stock = Math.max(0, Number(row.Stock) + Number(delta));
    return { ok: true, item: row };
  }
  if (path === "/inventory/bulk_import") {
    // Upsert rows by SKU
    const rows = payload.rows || [];
    rows.forEach(r => {
      const idx = demoData.inventory.findIndex(x => x.SKU.toLowerCase() === String(r.SKU||"").toLowerCase());
      const normalized = {
        SKU: String(r.SKU||"").trim(),
        Name: String(r.Name||"").trim(),
        Category: String(r.Category||"").trim(),
        Finish: String(r.Finish||"").trim(),
        Thickness: String(r["Thickness(mm)"]||r.Thickness||"").toString(),
        Size: String(r.Size||"").trim(),
        MRP: Number(r.MRP||0),
        Stock: Number(r.Stock||0),
        ReorderLevel: Number(r.ReorderLevel||0)
      };
      if (idx >= 0) demoData.inventory[idx] = normalized; else demoData.inventory.push(normalized);
    });
    return { ok: true, count: rows.length };
  }
  if (path === "/stats/bestsellers") {
    // simply return demo sales sorted
    const limit = payload.limit || 10;
    const sorted = [...demoData.sales].sort((a,b)=>b.qty-a.qty).slice(0,limit);
    return { items: sorted };
  }
  return { error: "Unknown path" };
}

// ====== UI Logic ======
function setYear() { $("#year").textContent = new Date().getFullYear(); }

function setAuthUI() {
  const isLogged = !!auth.token;
  $("#btnLogin").classList.toggle("hidden", isLogged);
  $("#btnLogout").classList.toggle("hidden", !isLogged);
  $("#adminPanel").classList.toggle("hidden", !(isLogged && auth.role === "admin"));
}

function openModal() { $("#authModal").classList.remove("hidden"); }
function closeModal() { $("#authModal").classList.add("hidden"); }

// Render inventory table
function renderTable(rows) {
  const tbody = $("#tblInventory tbody");
  tbody.innerHTML = "";

  categories = new Set();
  finishes = new Set();
  thicknesses = new Set();

  rows.forEach(r => {
    categories.add(r.Category);
    finishes.add(r.Finish);
    thicknesses.add(r.Thickness);

    const tr = document.createElement("tr");
    const low = Number(r.Stock) <= Number(r.ReorderLevel);
    if (low) tr.classList.add("low");
    tr.innerHTML = `
      <td>${r.SKU}</td>
      <td>${r.Name}</td>
      <td>${r.Category}</td>
      <td>${r.Finish}</td>
      <td>${r.Thickness}</td>
      <td>${r.Size}</td>
      <td>₹${Number(r.MRP).toLocaleString()}</td>
      <td>${r.Stock}</td>
      <td>${r.ReorderLevel}</td>
    `;
    tbody.appendChild(tr);
  });

  // fill filters
  fillSelect($("#filterCategory"), categories);
  fillSelect($("#filterFinish"), finishes);
  fillSelect($("#filterThickness"), thicknesses);

  $("#recordCount").textContent = `${rows.length} records`;
}

function fillSelect(sel, set) {
  const current = sel.value;
  const opts = ['<option value="">All</option>'] + [...set].sort().map(v=>`<option value="${v}">${v}</option>`).join("");
  sel.innerHTML = opts;
  if ([...set].includes(current)) sel.value = current;
}

// Filter logic
function applyFilters() {
  const q = $("#searchText").value.trim().toLowerCase();
  const cat = $("#filterCategory").value;
  const fin = $("#filterFinish").value;
  const th = $("#filterThickness").value;

  const rows = inventory.filter(r => {
    const matchesQ = !q || (String(r.SKU).toLowerCase().includes(q) || String(r.Name).toLowerCase().includes(q));
    const matchesC = !cat || r.Category === cat;
    const matchesF = !fin || r.Finish === fin;
    const matchesT = !th || String(r.Thickness) === th;
    return matchesQ && matchesC && matchesF && matchesT;
  });
  renderTable(rows);
}

// Load inventory
async function loadInventory() {
  const res = await api("/inventory/list", {});
  inventory = res.items || [];
  applyFilters();
}

// Adjust stock (admin)
async function onAdjust(e) {
  e.preventDefault();
  const sku = $("#adjSku").value.trim();
  const delta = Number($("#adjDelta").value);
  const note = $("#adjNote").value.trim();

  if (!sku || !delta) return toast("Enter SKU and change value!");
  const res = await api("/inventory/adjust", { sku, delta, note });
  if (res.error) return toast(res.error);
  toast("Stock updated.");
  $("#frmAdjust").reset();
  loadInventory();
}

// CSV upload -> bulk import
function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const headers = lines[0].split(",").map(h => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(","); // simple parser; for complex CSV use PapaParse
    const obj = {};
    headers.forEach((h, idx) => obj[h] = (cells[idx]||"").trim());
    rows.push(obj);
  }
  return rows;
}

async function uploadCsv() {
  const f = $("#fileCsv").files[0];
  if (!f) return toast("Choose a CSV file.");
  const text = await f.text();
  const rows = parseCSV(text);
  $("#uploadStatus").textContent = `Uploading ${rows.length} rows...`;
  const res = await api("/inventory/bulk_import", { rows });
  if (res.error) { $("#uploadStatus").textContent = res.error; return; }
  $("#uploadStatus").textContent = `Imported ${res.count || rows.length} rows.`;
  loadInventory();
}

// Best sellers
async function loadBest() {
  const limit = Number($("#bestLimit").value);
  const res = await api("/stats/bestsellers", { limit });
  if (res.error) return toast(res.error);
  const list = $("#bestSellers"); list.innerHTML = "";
  (res.items || []).forEach((it, i) => {
    const li = document.createElement("li");
    li.textContent = `${it.SKU} — ${it.qty} sheets`;
    list.appendChild(li);
  });
}

// Auth
async function onLogin(e) {
  e.preventDefault();
  const email = $("#loginEmail").value.trim();
  const password = $("#loginPass").value.trim();
  const res = await api("/auth/login", { email, password });
  if (res.error) return toast(res.error);
  auth = { token: res.token, role: res.role, email: res.email };
  localStorage.setItem("lam_auth", JSON.stringify(auth));
  setAuthUI();
  closeModal();
}

function onLogout() {
  auth = { token: null, role: "user", email: null };
  localStorage.removeItem("lam_auth");
  setAuthUI();
}

// Events
document.addEventListener("DOMContentLoaded", () => {
  setYear();
  const saved = localStorage.getItem("lam_auth");
  if (saved) { try { auth = JSON.parse(saved)||auth; } catch(_){} }
  setAuthUI();

  $("#btnLogin").addEventListener("click", openModal);
  $("#btnLogout").addEventListener("click", onLogout);
  $("#btnCloseModal").addEventListener("click", closeModal);

  $("#btnRefresh").addEventListener("click", loadInventory);
  $("#btnClearFilters").addEventListener("click", () => {
    $("#searchText").value = "";
    $("#filterCategory").value = "";
    $("#filterFinish").value = "";
    $("#filterThickness").value = "";
    applyFilters();
  });
  $("#searchText").addEventListener("input", applyFilters);
  $("#filterCategory").addEventListener("change", applyFilters);
  $("#filterFinish").addEventListener("change", applyFilters);
  $("#filterThickness").addEventListener("change", applyFilters);

  $("#frmAdjust").addEventListener("submit", onAdjust);
  $("#btnUploadCsv").addEventListener("click", uploadCsv);
  $("#btnLoadBest").addEventListener("click", loadBest);

  // Initial load
  loadInventory();
  loadBest();
});

/* =============================
   MINIMAL GOOGLE APPS SCRIPT NOTE (Backend)
   -----------------------------------------
   Create a Google Sheet with a tab named 'Inventory' (headers exactly):
   SKU,Name,Category,Finish,Thickness(mm),Size,MRP,Stock,ReorderLevel
   Create another tab 'Users' with:
   Role,Email,Password
   Create another tab 'SalesLog' (optional for best sellers aggregation):
   Timestamp,SKU,Qty,Note

   In Google Drive: New > Apps Script. Paste a server that:
   - doPost(e): JSON in, routes on 'path', reads/writes to the Sheet, returns JSON.
   - Return shape must match this frontend.

   Deploy: Deploy > New deployment > type 'Web app', set 'Anyone with link', copy URL and paste into GAS_WEBAPP_URL above.

   Due to message length, full Apps Script is not embedded here. If you need it, ask and I'll provide a ready-to-paste code.
============================= */

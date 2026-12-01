/**
 * ============================================================
 * Techythrone Academy — Asset Management Module (assets.js)
 * Tracks company assets assigned to employees:
 * laptops, phones, SIMs, software subscriptions, etc.
 * ============================================================
 */

let allAssets = [];
let allAssetCategories = [];
let allAssetAssignments = [];
let allEmployeesForAssets = [];
let assetSession = null;

// ── HTML Escaping Utility (XSS Prevention) ──
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
if (typeof window !== 'undefined' && !window.escapeHtml) {
  window.escapeHtml = escapeHtml;
}

// ── Default Asset Categories ──
const DEFAULT_ASSET_CATEGORIES = [
  { categoryId: 'CAT001', name: 'Laptop', icon: '💻', description: 'Company laptops and notebooks' },
  { categoryId: 'CAT002', name: 'Mobile Phone', icon: '📱', description: 'Company-issued mobile phones' },
  { categoryId: 'CAT003', name: 'SIM Card', icon: '📶', description: 'Company SIM cards and cellular plans' },
  { categoryId: 'CAT004', name: 'Software Subscription', icon: '🔑', description: 'Premium software licenses (ChatGPT, Canva, Adobe, etc.)' },
  { categoryId: 'CAT005', name: 'Tablet', icon: '📟', description: 'Company tablets and iPads' },
  { categoryId: 'CAT006', name: 'Monitor', icon: '🖥️', description: 'External monitors and displays' },
  { categoryId: 'CAT007', name: 'Accessories', icon: '🎧', description: 'Keyboards, mice, headsets, adapters' },
  { categoryId: 'CAT008', name: 'ID Card / Access', icon: '🪪', description: 'Security access cards and badges' },
  { categoryId: 'CAT009', name: 'Other', icon: '📦', description: 'Miscellaneous organizational assets' }
];

// ── Initialize ──
async function initAssetManagementPage() {
  const session = checkAdmin();
  if (!session) return;
  assetSession = session;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  // Load data in parallel
  await Promise.all([loadAssetCategories(), loadAssets(), loadAssetAssignments(), loadEmployeesForAssets()]);
  renderAssetStats();
  renderAssetsTable();
  renderAssignmentsTable();
  renderCategoriesGrid();
  populateCategoryFilter();
}

// ── Data Loading ──
async function loadAssetCategories() {
  try {
    const res = await apiCall('getAssetCategories');
    if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
      allAssetCategories = res.data;
      localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
    } else {
      allAssetCategories = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      if (allAssetCategories.length === 0) {
        allAssetCategories = [...DEFAULT_ASSET_CATEGORIES];
        localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
      }
    }
  } catch (e) {
    allAssetCategories = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
    if (allAssetCategories.length === 0) {
      allAssetCategories = [...DEFAULT_ASSET_CATEGORIES];
      localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
    }
  }
}

async function loadAssets() {
  try {
    const res = await apiCall('getAssets');
    if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
      allAssets = res.data;
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));
    } else {
      allAssets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
    }
  } catch (e) {
    allAssets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
  }
}

async function loadAssetAssignments() {
  try {
    const res = await apiCall('getAssetAssignments');
    if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
      allAssetAssignments = res.data;
      localStorage.setItem('techy_asset_assignments', JSON.stringify(allAssetAssignments));
    } else {
      allAssetAssignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
    }
  } catch (e) {
    allAssetAssignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
  }
}

async function loadEmployeesForAssets() {
  try {
    const res = await getEmployees();
    allEmployeesForAssets = res.success && res.data ? (Array.isArray(res.data) ? res.data : (res.data.employees || [])) : [];
  } catch (e) {
    allEmployeesForAssets = JSON.parse(localStorage.getItem('techy_employees') || '[]');
  }
}

// ── Stats ──
function renderAssetStats() {
  const total = allAssets.length;
  const assigned = allAssets.filter(a => a.status === 'assigned').length;
  const available = allAssets.filter(a => a.status === 'available').length;
  const categories = allAssetCategories.length;

  const el = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  el('statTotalAssets', total);
  el('statAssigned', assigned);
  el('statAvailable', available);
  el('statCategories', categories);
}

// ── Tab Switching ──
function switchAssetTab(tabName) {
  document.querySelectorAll('.asset-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.asset-tab-content').forEach(c => c.classList.remove('active'));

  const btn = [...document.querySelectorAll('.asset-tab')].find(b => b.textContent.toLowerCase().includes(tabName.toLowerCase()));
  if (btn) btn.classList.add('active');

  const tab = document.getElementById('tab-' + tabName);
  if (tab) tab.classList.add('active');
}

// ── Category Filter Dropdown ──
function populateCategoryFilter() {
  const sel = document.getElementById('assetCategoryFilter');
  if (!sel) return;
  sel.innerHTML = '<option value="">All Categories</option>';
  allAssetCategories.forEach(c => {
    sel.innerHTML += `<option value="${c.categoryId}">${c.icon || '📦'} ${c.name}</option>`;
  });
}

// ── Render Assets Table ──
function renderAssetsTable() {
  const tbody = document.getElementById('assetsTableBody');
  if (!tbody) return;

  if (allAssets.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding: 2rem; color: var(--text-gray);">No assets found. Click "+ Add Asset" to register your first company asset.</td></tr>';
    return;
  }

  tbody.innerHTML = allAssets.map(asset => {
    const cat = allAssetCategories.find(c => c.categoryId === asset.categoryId);
    const catName = cat ? `${cat.icon || '📦'} ${cat.name}` : (asset.categoryId || 'General');

    // Find current assignee
    const activeAssignment = allAssetAssignments.find(a => a.assetId === asset.assetId && a.status === 'active');
    let assigneeName = '—';
    if (activeAssignment) {
      const emp = allEmployeesForAssets.find(e => e.id === activeAssignment.empId);
      assigneeName = emp ? emp.name : activeAssignment.empId;
    }

    const statusClass = asset.status || 'available';
    const safeAssetId = escapeHtml(asset.assetId || '');
    const safeName = escapeHtml(asset.name || 'Unnamed Asset');
    const safeBrand = escapeHtml(asset.brand || '');
    const safeModel = escapeHtml(asset.model || '');
    const safeSpecs = escapeHtml(asset.specifications || asset.description || '');
    const safeSerial = escapeHtml(asset.serialNumber || asset.licenseKey || '—');
    const safeAssignee = escapeHtml(assigneeName);
    const safeCat = escapeHtml(catName);

    return `
      <tr>
        <td style="font-weight: 600; font-size: 0.82rem; color: var(--text-gray);">${safeAssetId || '—'}</td>
        <td>
          <div style="font-weight: 600;">${safeName}</div>
          ${safeBrand ? `<div style="font-size: 0.78rem; color: var(--text-gray);">${safeBrand}${safeModel ? ' · ' + safeModel : ''}</div>` : ''}
          ${safeSpecs ? `<div style="font-size: 0.76rem; color: #4F46E5; margin-top: 2px; font-weight: 500;">⚙️ ${safeSpecs}</div>` : ''}
        </td>
        <td>${safeCat}</td>
        <td style="font-size: 0.85rem; font-family: monospace;">${safeSerial}</td>
        <td>${safeAssignee}</td>
        <td><span class="asset-badge ${statusClass}">${statusClass.charAt(0).toUpperCase() + statusClass.slice(1)}</span></td>
        <td>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button class="btn btn-sm" style="background: var(--primary-light); color: var(--primary); font-size: 0.78rem;" onclick="openEditAssetModal('${safeAssetId}')">Edit</button>
            ${asset.status === 'available' ? `<button class="btn btn-sm" style="background: #DCFCE7; color: #166534; font-size: 0.78rem;" onclick="openAssignAssetModal('${safeAssetId}')">Assign</button>` : ''}
            ${asset.status === 'assigned' ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAsset('${safeAssetId}')">Return</button>` : ''}
            <button class="btn btn-sm" style="background: #FEE2E2; color: #991B1B; font-size: 0.78rem;" onclick="deleteAsset('${safeAssetId}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ── Filter Assets ──
function filterAssets() {
  const q = (document.getElementById('assetSearchInput')?.value || '').toLowerCase();
  const catFilter = document.getElementById('assetCategoryFilter')?.value || '';
  const statusFilter = document.getElementById('assetStatusFilter')?.value || '';

  const tbody = document.getElementById('assetsTableBody');
  if (!tbody) return;

  const filtered = allAssets.filter(a => {
    if (catFilter && a.categoryId !== catFilter) return false;
    if (statusFilter && a.status !== statusFilter) return false;
    if (q) {
      const searchStr = [a.name, a.brand, a.model, a.serialNumber, a.licenseKey, a.assetId, a.specifications, a.description].join(' ').toLowerCase();
      const activeAsgn = allAssetAssignments.find(x => x.assetId === a.assetId && x.status === 'active');
      let assigneeName = '';
      if (activeAsgn) {
        const emp = allEmployeesForAssets.find(e => e.id === activeAsgn.empId);
        assigneeName = emp ? emp.name.toLowerCase() : '';
      }
      if (!searchStr.includes(q) && !assigneeName.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding: 2rem; color: var(--text-gray);">No matching assets found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(asset => {
    const cat = allAssetCategories.find(c => c.categoryId === asset.categoryId);
    const catName = cat ? `${cat.icon || '📦'} ${cat.name}` : (asset.categoryId || 'General');
    const activeAssignment = allAssetAssignments.find(a => a.assetId === asset.assetId && a.status === 'active');
    let assigneeName = '—';
    if (activeAssignment) {
      const emp = allEmployeesForAssets.find(e => e.id === activeAssignment.empId);
      assigneeName = emp ? emp.name : activeAssignment.empId;
    }
    const statusClass = asset.status || 'available';
    const safeAssetId = escapeHtml(asset.assetId || '');
    const safeName = escapeHtml(asset.name || 'Unnamed Asset');
    const safeBrand = escapeHtml(asset.brand || '');
    const safeModel = escapeHtml(asset.model || '');
    const safeSpecs = escapeHtml(asset.specifications || asset.description || '');
    const safeSerial = escapeHtml(asset.serialNumber || asset.licenseKey || '—');
    const safeAssignee = escapeHtml(assigneeName);
    const safeCat = escapeHtml(catName);

    return `
      <tr>
        <td style="font-weight: 600; font-size: 0.82rem; color: var(--text-gray);">${safeAssetId || '—'}</td>
        <td>
          <div style="font-weight: 600;">${safeName}</div>
          ${safeBrand ? `<div style="font-size: 0.78rem; color: var(--text-gray);">${safeBrand}${safeModel ? ' · ' + safeModel : ''}</div>` : ''}
          ${safeSpecs ? `<div style="font-size: 0.76rem; color: #4F46E5; margin-top: 2px; font-weight: 500;">⚙️ ${safeSpecs}</div>` : ''}
        </td>
        <td>${safeCat}</td>
        <td style="font-size: 0.85rem; font-family: monospace;">${safeSerial}</td>
        <td>${safeAssignee}</td>
        <td><span class="asset-badge ${statusClass}">${statusClass.charAt(0).toUpperCase() + statusClass.slice(1)}</span></td>
        <td>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button class="btn btn-sm" style="background: var(--primary-light); color: var(--primary); font-size: 0.78rem;" onclick="openEditAssetModal('${safeAssetId}')">Edit</button>
            ${asset.status === 'available' ? `<button class="btn btn-sm" style="background: #DCFCE7; color: #166534; font-size: 0.78rem;" onclick="openAssignAssetModal('${safeAssetId}')">Assign</button>` : ''}
            ${asset.status === 'assigned' ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAsset('${safeAssetId}')">Return</button>` : ''}
            <button class="btn btn-sm" style="background: #FEE2E2; color: #991B1B; font-size: 0.78rem;" onclick="deleteAsset('${safeAssetId}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ── Render Assignments Table ──
function renderAssignmentsTable() {
  const tbody = document.getElementById('assignmentsTableBody');
  if (!tbody) return;

  if (allAssetAssignments.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center" style="padding: 2rem; color: var(--text-gray);">No asset assignments yet.</td></tr>';
    return;
  }

  const sorted = [...allAssetAssignments].sort((a, b) => {
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (b.status === 'active' && a.status !== 'active') return 1;
    return (b.assignedDate || '').localeCompare(a.assignedDate || '');
  });

  tbody.innerHTML = sorted.map(asgn => {
    const emp = allEmployeesForAssets.find(e => e.id === asgn.empId);
    const empName = emp ? emp.name : asgn.empId;
    const asset = allAssets.find(a => a.assetId === asgn.assetId);
    const assetName = asset ? asset.name : asgn.assetId;
    const cat = asset ? allAssetCategories.find(c => c.categoryId === asset.categoryId) : null;
    const catName = cat ? `${cat.icon || '📦'} ${cat.name}` : '—';
    const isActive = asgn.status === 'active';

    const safeEmp = escapeHtml(empName);
    const safeAsset = escapeHtml(assetName);
    const safeCat = escapeHtml(catName);
    const safeAssigned = escapeHtml(asgn.assignedDate || '—');
    const safeReturn = escapeHtml(asgn.returnDate || '—');
    const safeNotes = escapeHtml(asgn.notes || '—');
    const safeAsgnId = escapeHtml(asgn.assignmentId || '');

    return `
      <tr style="${!isActive ? 'opacity: 0.6;' : ''}">
        <td style="font-weight: 600;">${safeEmp}</td>
        <td>${safeAsset}</td>
        <td>${safeCat}</td>
        <td>${safeAssigned}</td>
        <td>${safeReturn}</td>
        <td><span class="asset-badge ${isActive ? 'assigned' : 'returned'}">${isActive ? 'Active' : 'Returned'}</span></td>
        <td style="font-size: 0.82rem; max-width: 150px; overflow: hidden; text-overflow: ellipsis;">${safeNotes}</td>
        <td>
          ${isActive ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAssetAssignment('${safeAsgnId}')">Return</button>` : ''}
        </td>
      </tr>
    `;
  }).join('');
}

// ── Filter Assignments ──
function filterAssignments() {
  const q = (document.getElementById('assignmentSearchInput')?.value || '').toLowerCase();
  const statusFilter = document.getElementById('assignmentStatusFilter')?.value || '';

  const tbody = document.getElementById('assignmentsTableBody');
  if (!tbody) return;

  const filtered = allAssetAssignments.filter(asgn => {
    if (statusFilter && asgn.status !== statusFilter) return false;
    if (q) {
      const emp = allEmployeesForAssets.find(e => e.id === asgn.empId);
      const empName = (emp ? emp.name : '').toLowerCase();
      const asset = allAssets.find(a => a.assetId === asgn.assetId);
      const assetName = (asset ? asset.name : '').toLowerCase();
      if (!empName.includes(q) && !assetName.includes(q) && !asgn.empId.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center" style="padding: 2rem; color: var(--text-gray);">No matching assignments.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(asgn => {
    const emp = allEmployeesForAssets.find(e => e.id === asgn.empId);
    const empName = emp ? emp.name : asgn.empId;
    const asset = allAssets.find(a => a.assetId === asgn.assetId);
    const assetName = asset ? asset.name : asgn.assetId;
    const cat = asset ? allAssetCategories.find(c => c.categoryId === asset.categoryId) : null;
    const catName = cat ? `${cat.icon || '📦'} ${cat.name}` : '—';
    const isActive = asgn.status === 'active';

    const safeEmp = escapeHtml(empName);
    const safeAsset = escapeHtml(assetName);
    const safeCat = escapeHtml(catName);
    const safeAssigned = escapeHtml(asgn.assignedDate || '—');
    const safeReturn = escapeHtml(asgn.returnDate || '—');
    const safeNotes = escapeHtml(asgn.notes || '—');
    const safeAsgnId = escapeHtml(asgn.assignmentId || '');

    return `
      <tr style="${!isActive ? 'opacity: 0.6;' : ''}">
        <td style="font-weight: 600;">${safeEmp}</td>
        <td>${safeAsset}</td>
        <td>${safeCat}</td>
        <td>${safeAssigned}</td>
        <td>${safeReturn}</td>
        <td><span class="asset-badge ${isActive ? 'assigned' : 'returned'}">${isActive ? 'Active' : 'Returned'}</span></td>
        <td style="font-size: 0.82rem; max-width: 150px; overflow: hidden; text-overflow: ellipsis;">${safeNotes}</td>
        <td>
          ${isActive ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAssetAssignment('${safeAsgnId}')">Return</button>` : ''}
        </td>
      </tr>
    `;
  }).join('');
}

// ── Render Categories Grid ──
function renderCategoriesGrid() {
  const grid = document.getElementById('categoriesGrid');
  if (!grid) return;

  if (allAssetCategories.length === 0) {
    grid.innerHTML = '<div style="padding: 2rem; color: var(--text-gray); text-align: center;">No categories defined.</div>';
    return;
  }

  grid.innerHTML = allAssetCategories.map(cat => {
    const count = allAssets.filter(a => a.categoryId === cat.categoryId).length;
    const safeCatId = escapeHtml(cat.categoryId || '');
    const safeName = escapeHtml(cat.name || '');
    const safeDesc = escapeHtml(cat.description || '');

    return `
      <div class="asset-category-card" onclick="filterByCategory('${safeCatId}')">
        <div class="cat-actions">
          <button title="Edit" onclick="event.stopPropagation(); openEditCategoryModal('${safeCatId}')">✏️</button>
          <button title="Delete" onclick="event.stopPropagation(); deleteCategory('${safeCatId}')">🗑️</button>
        </div>
        <div class="cat-icon">${cat.icon || '📦'}</div>
        <div class="cat-name">${safeName}</div>
        <div class="cat-count">${count} asset${count !== 1 ? 's' : ''}</div>
        <div style="font-size: 0.78rem; color: var(--text-gray); margin-top: 4px;">${safeDesc}</div>
      </div>
    `;
  }).join('');
}

function filterByCategory(catId) {
  switchAssetTab('inventory');
  const sel = document.getElementById('assetCategoryFilter');
  if (sel) sel.value = catId;
  filterAssets();
}

// ═══════════════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════════════

function closeAssetModal() {
  const container = document.getElementById('assetModalContainer');
  if (container) container.innerHTML = '';
}

// ── Dynamic Category-Specific Form Fields ──
function getAssetKind(categoryId) {
  const cat = allAssetCategories.find(c => c.categoryId === categoryId);
  const name = (cat ? cat.name : '').toLowerCase();
  if (categoryId === 'CAT004' || name.includes('subscription') || name.includes('software') || name.includes('license') || name.includes('app')) {
    return 'subscription';
  }
  if (categoryId === 'CAT003' || name.includes('sim') || name.includes('cellular')) {
    return 'sim';
  }
  if (categoryId === 'CAT008' || name.includes('id card') || name.includes('access') || name.includes('badge')) {
    return 'id_access';
  }
  return 'hardware';
}

function renderDynamicAssetFormFields(categoryId, d = {}) {
  const kind = getAssetKind(categoryId);

  if (kind === 'subscription') {
    return `
      <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 1rem;">
        <div style="font-size: 0.78rem; font-weight: 700; color: #4F46E5; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">
          🔑 Software Subscription & License Details
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Service Provider</label>
            <input type="text" id="assetFormBrand" value="${d.brand || ''}" placeholder="e.g. OpenAI, Canva, Adobe, Google">
          </div>
          <div class="form-group">
            <label>Plan / Tier</label>
            <input type="text" id="assetFormModel" value="${d.model || ''}" placeholder="e.g. Plus, Pro Team, Business, 1-Year">
          </div>
        </div>
        <div class="form-group">
          <label>License Key or Login Account Email</label>
          <input type="text" id="assetFormSerial" value="${d.serialNumber || d.licenseKey || ''}" placeholder="e.g. team.ai@techythrone.com or KEY-XXXX-YYYY">
          <small style="color: var(--text-gray); font-size: 0.75rem;">Login credentials or activation license provided to employee.</small>
        </div>
        <div class="form-group">
          <label>Plan Specifications & Features</label>
          <textarea id="assetFormSpecs" rows="2" placeholder="e.g. GPT-4o, Advanced Data Analysis, Team Workspace, 100 Seats">${d.specifications || d.description || ''}</textarea>
          <small style="color: var(--text-gray); font-size: 0.75rem;">Key features, seat limits, or included capabilities.</small>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Subscription Start Date</label>
            <input type="date" id="assetFormPurchaseDate" value="${d.purchaseDate || ''}">
          </div>
          <div class="form-group">
            <label>Renewal / Expiry Date</label>
            <input type="date" id="assetFormWarranty" value="${d.warrantyExpiry || ''}">
          </div>
        </div>
        <div class="form-group">
          <label>Subscription Cost / Recurring Price (₹)</label>
          <input type="number" id="assetFormCost" value="${d.purchaseCost !== undefined ? d.purchaseCost : ''}" placeholder="e.g. 1999" min="0">
        </div>
      </div>
    `;
  }

  if (kind === 'sim') {
    return `
      <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 1rem;">
        <div style="font-size: 0.78rem; font-weight: 700; color: #059669; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">
          📶 SIM Card & Mobile Connection Details
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Telecom Operator</label>
            <input type="text" id="assetFormBrand" value="${d.brand || ''}" placeholder="e.g. Jio, Airtel, Vi, BSNL">
          </div>
          <div class="form-group">
            <label>Assigned Mobile Number</label>
            <input type="tel" id="assetFormModel" value="${d.model || ''}" placeholder="e.g. +91 95394 76088">
          </div>
        </div>
        <div class="form-group">
          <label>Plan Specifications & Benefits</label>
          <textarea id="assetFormSpecs" rows="2" placeholder="e.g. Unlimited 5G Data, 100 SMS/day, Free National Roaming, 2GB/day limit">${d.specifications || d.description || ''}</textarea>
        </div>
        <div class="form-group">
          <label>SIM Card Number (ICCID)</label>
          <input type="text" id="assetFormSerial" value="${d.serialNumber || d.licenseKey || ''}" placeholder="e.g. 899187263541829102">
          <small style="color: var(--text-gray); font-size: 0.75rem;">Printed on the back of the physical SIM card.</small>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Activation Date</label>
            <input type="date" id="assetFormPurchaseDate" value="${d.purchaseDate || ''}">
          </div>
          <div class="form-group">
            <label>Plan Validity / Recharge Expiry</label>
            <input type="date" id="assetFormWarranty" value="${d.warrantyExpiry || ''}">
          </div>
        </div>
        <div class="form-group">
          <label>Monthly Recharge Cost (₹)</label>
          <input type="number" id="assetFormCost" value="${d.purchaseCost !== undefined ? d.purchaseCost : ''}" placeholder="e.g. 399" min="0">
        </div>
      </div>
    `;
  }

  if (kind === 'id_access') {
    return `
      <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 1rem;">
        <div style="font-size: 0.78rem; font-weight: 700; color: #0891B2; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">
          🪪 ID Card & Access Badge Details
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Card / Badge Type</label>
            <input type="text" id="assetFormBrand" value="${d.brand || ''}" placeholder="e.g. RFID Smart Card, NFC Tag, Lanyard ID">
          </div>
          <div class="form-group">
            <label>Authorized Access Zones</label>
            <input type="text" id="assetFormModel" value="${d.model || ''}" placeholder="e.g. All Labs, Campus Gate, Server Room">
          </div>
        </div>
        <div class="form-group">
          <label>Access Specifications & Privileges</label>
          <textarea id="assetFormSpecs" rows="2" placeholder="e.g. 24/7 Access to Main Office, Server Room, Lab 1 & 2">${d.specifications || d.description || ''}</textarea>
        </div>
        <div class="form-group">
          <label>Card / RFID / Badge Number</label>
          <input type="text" id="assetFormSerial" value="${d.serialNumber || d.licenseKey || ''}" placeholder="e.g. RFID-88219 or ID-2026-004">
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label>Issue Date</label>
            <input type="date" id="assetFormPurchaseDate" value="${d.purchaseDate || ''}">
          </div>
          <div class="form-group">
            <label>Validity Expiry Date</label>
            <input type="date" id="assetFormWarranty" value="${d.warrantyExpiry || ''}">
          </div>
        </div>
        <div class="form-group">
          <label>Replacement / Card Fee (₹)</label>
          <input type="number" id="assetFormCost" value="${d.purchaseCost !== undefined ? d.purchaseCost : ''}" placeholder="e.g. 200" min="0">
        </div>
      </div>
    `;
  }

  // Default: Hardware / Devices
  return `
    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 1rem;">
      <div style="font-size: 0.78rem; font-weight: 700; color: #2563EB; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">
        💻 Hardware & Device Details
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
        <div class="form-group">
          <label>Brand / Manufacturer</label>
          <input type="text" id="assetFormBrand" value="${d.brand || ''}" placeholder="e.g. Apple, Dell, HP, Samsung">
        </div>
        <div class="form-group">
          <label>Model</label>
          <input type="text" id="assetFormModel" value="${d.model || ''}" placeholder="e.g. M3 Pro 14, ThinkPad E14, S24">
        </div>
      </div>
      <div class="form-group">
        <label>Specifications / Description (RAM, SSD, ROM, Processor, etc.)</label>
        <textarea id="assetFormSpecs" rows="2" placeholder="e.g. 16GB RAM · 512GB SSD ROM · Intel Core i7 / Apple M3 · 15.6&quot; FHD Display">${d.specifications || d.description || ''}</textarea>
        <small style="color: var(--text-gray); font-size: 0.75rem;">Enter device specifications like RAM size, SSD/storage ROM, processor, graphics, screen, etc.</small>
      </div>
      <div class="form-group">
        <label>Serial Number / IMEI</label>
        <input type="text" id="assetFormSerial" value="${d.serialNumber || d.licenseKey || ''}" placeholder="e.g. C02XYZ123456">
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
        <div class="form-group">
          <label>Purchase Date</label>
          <input type="date" id="assetFormPurchaseDate" value="${d.purchaseDate || ''}">
        </div>
        <div class="form-group">
          <label>Purchase Cost (₹)</label>
          <input type="number" id="assetFormCost" value="${d.purchaseCost !== undefined ? d.purchaseCost : ''}" placeholder="0" min="0">
        </div>
      </div>
      <div class="form-group">
        <label>Warranty Expiry Date</label>
        <input type="date" id="assetFormWarranty" value="${d.warrantyExpiry || ''}">
      </div>
    </div>
  `;
}

function onAssetCategorySelectChanged() {
  const select = document.getElementById('assetFormCategory');
  const catId = select ? select.value : '';
  const container = document.getElementById('dynamicAssetFieldsContainer');
  if (!container) return;

  const currentValues = {
    brand: document.getElementById('assetFormBrand')?.value || '',
    model: document.getElementById('assetFormModel')?.value || '',
    specifications: document.getElementById('assetFormSpecs')?.value || '',
    serialNumber: document.getElementById('assetFormSerial')?.value || '',
    purchaseDate: document.getElementById('assetFormPurchaseDate')?.value || '',
    purchaseCost: document.getElementById('assetFormCost')?.value || '',
    warrantyExpiry: document.getElementById('assetFormWarranty')?.value || ''
  };

  container.innerHTML = renderDynamicAssetFormFields(catId, currentValues);

  const nameInput = document.getElementById('assetFormName');
  if (nameInput && !nameInput.value) {
    const kind = getAssetKind(catId);
    if (kind === 'subscription') nameInput.placeholder = 'e.g. ChatGPT Plus Team, Canva Pro';
    else if (kind === 'sim') nameInput.placeholder = 'e.g. Company SIM #1 (Jio 5G)';
    else if (kind === 'id_access') nameInput.placeholder = 'e.g. Calicut Campus Access Card';
    else nameInput.placeholder = 'e.g. MacBook Pro 14-inch, Dell Inspiron';
  }
}

// ── Add / Edit Asset Modal ──
function openAddAssetModal() {
  const container = document.getElementById('assetModalContainer');
  if (!container) return;

  if (!allAssetCategories || allAssetCategories.length === 0) {
    allAssetCategories = [...DEFAULT_ASSET_CATEGORIES];
    localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
  }

  const catOptions = allAssetCategories.map(c => `<option value="${c.categoryId}">${c.icon || '📦'} ${c.name}</option>`).join('');
  const initialCatId = allAssetCategories[0]?.categoryId || 'CAT001';

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content" style="background:white;border-radius:16px;padding:2rem;width:100%;max-width:560px;max-height:85vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.3);position:relative;z-index:10001;opacity:1;transform:none;" onclick="event.stopPropagation()">
        <h2>📦 Add New Asset</h2>
        <form id="addAssetForm" onsubmit="event.preventDefault(); handleAddAsset();">
          <div class="form-group">
            <label>Asset Category *</label>
            <select id="assetFormCategory" onchange="onAssetCategorySelectChanged()" required>
              ${catOptions}
            </select>
            <small style="color: var(--text-gray); font-size: 0.75rem;">Fields below adapt dynamically to the chosen category.</small>
          </div>
          <div class="form-group">
            <label>Asset Name *</label>
            <input type="text" id="assetFormName" placeholder="e.g. MacBook Pro 14-inch" required autofocus>
          </div>

          <div id="dynamicAssetFieldsContainer">
            ${renderDynamicAssetFormFields(initialCatId, {})}
          </div>

          <div class="form-group">
            <label>Notes</label>
            <textarea id="assetFormNotes" placeholder="Any additional notes or handover terms..."></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" style="background: var(--border);" onclick="closeAssetModal()">Cancel</button>
            <button type="submit" id="addAssetSubmitBtn" class="btn btn-primary">Add Asset</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function openEditAssetModal(assetId) {
  const asset = allAssets.find(a => a.assetId === assetId);
  if (!asset) return;

  const container = document.getElementById('assetModalContainer');
  if (!container) return;

  const catOptions = allAssetCategories.map(c =>
    `<option value="${c.categoryId}" ${c.categoryId === asset.categoryId ? 'selected' : ''}>${c.icon || '📦'} ${c.name}</option>`
  ).join('');

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content" style="background:white;border-radius:16px;padding:2rem;width:100%;max-width:560px;max-height:85vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.3);position:relative;z-index:10001;opacity:1;transform:none;" onclick="event.stopPropagation()">
        <h2>✏️ Edit Asset — ${asset.name}</h2>
        <form id="editAssetForm" onsubmit="event.preventDefault(); handleEditAsset('${assetId}');">
          <div class="form-group">
            <label>Asset Category *</label>
            <select id="assetFormCategory" onchange="onAssetCategorySelectChanged()" required>
              ${catOptions}
            </select>
          </div>
          <div class="form-group">
            <label>Asset Name *</label>
            <input type="text" id="assetFormName" value="${asset.name || ''}" required>
          </div>

          <div id="dynamicAssetFieldsContainer">
            ${renderDynamicAssetFormFields(asset.categoryId, asset)}
          </div>

          <div class="form-group">
            <label>Status</label>
            <select id="assetFormStatus">
              <option value="available" ${asset.status === 'available' ? 'selected' : ''}>Available</option>
              <option value="assigned" ${asset.status === 'assigned' ? 'selected' : ''}>Assigned</option>
              <option value="damaged" ${asset.status === 'damaged' ? 'selected' : ''}>Damaged</option>
              <option value="lost" ${asset.status === 'lost' ? 'selected' : ''}>Lost</option>
              <option value="returned" ${asset.status === 'returned' ? 'selected' : ''}>Returned</option>
            </select>
          </div>
          <div class="form-group">
            <label>Notes</label>
            <textarea id="assetFormNotes">${asset.notes || ''}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" style="background: var(--border);" onclick="closeAssetModal()">Cancel</button>
            <button type="submit" id="editAssetSubmitBtn" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// ── Assign Asset Modal ──
function openAssignAssetModal(preselectedAssetId) {
  const container = document.getElementById('assetModalContainer');
  if (!container) return;

  if (!allAssets || allAssets.length === 0) {
    allAssets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
  }
  if (!allEmployeesForAssets || allEmployeesForAssets.length === 0) {
    allEmployeesForAssets = JSON.parse(localStorage.getItem('techy_employees') || '[]');
  }

  const availableAssets = allAssets.filter(a => a.status === 'available');
  const selectableAssets = preselectedAssetId
    ? allAssets.filter(a => a.assetId === preselectedAssetId || a.status === 'available')
    : availableAssets;

  let assetOptions = selectableAssets.map(a =>
    `<option value="${a.assetId}" ${a.assetId === preselectedAssetId ? 'selected' : ''}>${a.name} (${a.assetId})</option>`
  ).join('');

  if (!assetOptions) {
    assetOptions = allAssets.map(a =>
      `<option value="${a.assetId}">${a.name} (${a.assetId}) [${a.status}]</option>`
    ).join('');
  }

  const activeEmployees = allEmployeesForAssets.filter(e => (e.status || 'active').toLowerCase() === 'active');
  const employeesToDisplay = activeEmployees.length > 0 ? activeEmployees : allEmployeesForAssets;
  let empOptions = employeesToDisplay.map(e =>
    `<option value="${e.id}">${e.name} (${e.id}) — ${e.role || 'User'}</option>`
  ).join('');

  if (!empOptions) {
    empOptions = `<option value="" disabled selected>No active employees found</option>`;
  }

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content" style="background:white;border-radius:16px;padding:2rem;width:100%;max-width:560px;max-height:85vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.3);position:relative;z-index:10001;opacity:1;transform:none;" onclick="event.stopPropagation()">
        <h2>🔗 Assign Asset to Employee</h2>
        <form id="assignAssetForm" onsubmit="event.preventDefault(); handleAssignAsset();">
          <div class="form-group">
            <label>Select Asset *</label>
            <select id="assignFormAsset" required>
              <option value="">Choose asset...</option>
              ${assetOptions}
            </select>
          </div>
          <div class="form-group">
            <label>Assign To (Employee) *</label>
            <select id="assignFormEmployee" required>
              <option value="">Choose employee...</option>
              ${empOptions}
            </select>
          </div>
          <div class="form-group">
            <label>Assignment Date</label>
            <input type="date" id="assignFormDate" value="${new Date().toISOString().split('T')[0]}">
          </div>
          <div class="form-group">
            <label>Notes</label>
            <textarea id="assignFormNotes" placeholder="Condition, reason, accessories provided, etc."></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" style="background: var(--border);" onclick="closeAssetModal()">Cancel</button>
            <button type="submit" id="assignAssetSubmitBtn" class="btn btn-primary">Assign Asset</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// ── Add Category Modal ──
function openAddCategoryModal() {
  const container = document.getElementById('assetModalContainer');
  if (!container) return;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content" style="background:white;border-radius:16px;padding:2rem;width:100%;max-width:560px;max-height:85vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.3);position:relative;z-index:10001;opacity:1;transform:none;" onclick="event.stopPropagation()">
        <h2>📂 Add Asset Category</h2>
        <form id="addCatForm" onsubmit="event.preventDefault(); handleAddCategory();">
          <div class="form-group">
            <label>Category Name *</label>
            <input type="text" id="catFormName" placeholder="e.g. Projector" required autofocus>
          </div>
          <div class="form-group">
            <label>Icon (Emoji)</label>
            <input type="text" id="catFormIcon" placeholder="e.g. 📽️" maxlength="4" style="width: 80px;">
          </div>
          <div class="form-group">
            <label>Description</label>
            <textarea id="catFormDesc" placeholder="What kind of assets belong in this category?"></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" style="background: var(--border);" onclick="closeAssetModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">Add Category</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function openEditCategoryModal(categoryId) {
  const cat = allAssetCategories.find(c => c.categoryId === categoryId);
  if (!cat) return;

  const container = document.getElementById('assetModalContainer');
  if (!container) return;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content" style="background:white;border-radius:16px;padding:2rem;width:100%;max-width:560px;max-height:85vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.3);position:relative;z-index:10001;opacity:1;transform:none;" onclick="event.stopPropagation()">
        <h2>✏️ Edit Category — ${cat.name}</h2>
        <form id="editCatForm" onsubmit="event.preventDefault(); handleEditCategory('${categoryId}');">
          <div class="form-group">
            <label>Category Name *</label>
            <input type="text" id="catFormName" value="${cat.name}" required>
          </div>
          <div class="form-group">
            <label>Icon (Emoji)</label>
            <input type="text" id="catFormIcon" value="${cat.icon || ''}" maxlength="4" style="width: 80px;">
          </div>
          <div class="form-group">
            <label>Description</label>
            <textarea id="catFormDesc">${cat.description || ''}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" style="background: var(--border);" onclick="closeAssetModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════════
// HANDLERS
// ═══════════════════════════════════════════════════════════════

async function handleAddAsset() {
  const name = document.getElementById('assetFormName')?.value?.trim();
  const categoryId = document.getElementById('assetFormCategory')?.value;
  const brand = document.getElementById('assetFormBrand')?.value?.trim();
  const model = document.getElementById('assetFormModel')?.value?.trim();
  const specifications = document.getElementById('assetFormSpecs')?.value?.trim() || '';
  const serial = document.getElementById('assetFormSerial')?.value?.trim();
  const purchaseDate = document.getElementById('assetFormPurchaseDate')?.value;
  const purchaseCost = document.getElementById('assetFormCost')?.value;
  const warrantyExpiry = document.getElementById('assetFormWarranty')?.value;
  const notes = document.getElementById('assetFormNotes')?.value?.trim();

  if (!name || !categoryId) {
    if (typeof showToast === 'function') showToast('Asset name and category are required.', 'error');
    return;
  }

  const submitBtn = document.getElementById('addAssetSubmitBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
  }

  let maxNum = 0;
  allAssets.forEach(a => {
    const num = parseInt((a.assetId || '').replace(/\D/g, ''), 10);
    if (!isNaN(num) && num > maxNum) maxNum = num;
  });
  const assetId = 'AST' + String(maxNum + 1).padStart(4, '0');

  const newAsset = {
    assetId,
    name,
    categoryId,
    brand: brand || '',
    model: model || '',
    specifications: specifications || '',
    description: specifications || '',
    serialNumber: serial || '',
    licenseKey: '',
    purchaseDate: purchaseDate || '',
    purchaseCost: purchaseCost ? Number(purchaseCost) : 0,
    warrantyExpiry: warrantyExpiry || '',
    status: 'available',
    notes: notes || '',
    createdAt: new Date().toISOString().split('T')[0],
    createdBy: assetSession?.userId || ''
  };

  const cat = allAssetCategories.find(c => c.categoryId === categoryId);
  if (cat && (cat.name.toLowerCase().includes('subscription') || cat.name.toLowerCase().includes('software') || cat.name.toLowerCase().includes('license'))) {
    newAsset.licenseKey = serial || '';
    newAsset.serialNumber = '';
  }

  try {
    const res = await apiCall('addAsset', newAsset);
    if (res && res.success) {
      const savedAsset = (res.data && res.data.assetId) ? res.data : { ...newAsset, ...(res.data || {}) };
      const completeAsset = {
        ...newAsset,
        ...savedAsset,
        assetId: savedAsset.assetId || newAsset.assetId,
        status: savedAsset.status || 'available'
      };
      const exIdx = allAssets.findIndex(a => a.assetId === completeAsset.assetId);
      if (exIdx !== -1) {
        allAssets[exIdx] = completeAsset;
      } else {
        allAssets.push(completeAsset);
      }
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));
      if (typeof showToast === 'function') showToast('Asset added successfully!', 'success');
      closeAssetModal();
      renderAssetStats();
      renderAssetsTable();
      renderCategoriesGrid();
      populateCategoryFilter();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to add asset.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Add Asset';
    }
  }
}

async function handleEditAsset(assetId) {
  const name = document.getElementById('assetFormName')?.value?.trim();
  const categoryId = document.getElementById('assetFormCategory')?.value;
  const brand = document.getElementById('assetFormBrand')?.value?.trim();
  const model = document.getElementById('assetFormModel')?.value?.trim();
  const specifications = document.getElementById('assetFormSpecs')?.value?.trim() || '';
  const serial = document.getElementById('assetFormSerial')?.value?.trim();
  const purchaseDate = document.getElementById('assetFormPurchaseDate')?.value;
  const purchaseCost = document.getElementById('assetFormCost')?.value;
  const warrantyExpiry = document.getElementById('assetFormWarranty')?.value;
  const status = document.getElementById('assetFormStatus')?.value;
  const notes = document.getElementById('assetFormNotes')?.value?.trim();

  if (!name || !categoryId) {
    if (typeof showToast === 'function') showToast('Asset name and category are required.', 'error');
    return;
  }

  const submitBtn = document.getElementById('editAssetSubmitBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
  }

  const updatedAsset = {
    assetId,
    name,
    categoryId,
    brand: brand || '',
    model: model || '',
    specifications: specifications || '',
    description: specifications || '',
    serialNumber: serial || '',
    licenseKey: '',
    purchaseDate: purchaseDate || '',
    purchaseCost: purchaseCost ? Number(purchaseCost) : 0,
    warrantyExpiry: warrantyExpiry || '',
    status: status || 'available',
    notes: notes || ''
  };

  const cat = allAssetCategories.find(c => c.categoryId === categoryId);
  const catName = (cat ? cat.name : '').toLowerCase();
  if (categoryId === 'CAT004' || catName.includes('subscription') || catName.includes('software') || catName.includes('license')) {
    updatedAsset.licenseKey = serial || '';
    updatedAsset.serialNumber = '';
  }

  try {
    const res = await apiCall('updateAsset', updatedAsset);
    if (res && res.success) {
      const idx = allAssets.findIndex(a => a.assetId === assetId);
      if (idx !== -1) allAssets[idx] = { ...allAssets[idx], ...updatedAsset };
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));
      if (typeof showToast === 'function') showToast('Asset updated!', 'success');
      closeAssetModal();
      renderAssetStats();
      renderAssetsTable();
      renderCategoriesGrid();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to update asset.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Save Changes';
    }
  }
}

async function deleteAsset(assetId) {
  if (!confirm('Are you sure you want to delete this asset? This action cannot be undone.')) return;

  const activeAsgn = allAssetAssignments.find(a => a.assetId === assetId && a.status === 'active');
  if (activeAsgn) {
    if (typeof showToast === 'function') showToast('Cannot delete: This asset is currently assigned. Return it first.', 'error');
    return;
  }

  try {
    const res = await apiCall('deleteAsset', { assetId });
    if (res && res.success) {
      allAssets = allAssets.filter(a => a.assetId !== assetId);
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));
      if (typeof showToast === 'function') showToast('Asset deleted.', 'success');
      renderAssetStats();
      renderAssetsTable();
      renderCategoriesGrid();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to delete asset.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}

async function handleAssignAsset() {
  const assetId = document.getElementById('assignFormAsset')?.value;
  const empId = document.getElementById('assignFormEmployee')?.value;
  const assignedDate = document.getElementById('assignFormDate')?.value;
  const notes = document.getElementById('assignFormNotes')?.value?.trim();

  if (!assetId || !empId) {
    if (typeof showToast === 'function') showToast('Please select both an asset and an employee.', 'error');
    return;
  }

  const submitBtn = document.getElementById('assignAssetSubmitBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Assigning...';
  }

  let maxAsgnNum = 0;
  allAssetAssignments.forEach(a => {
    const num = parseInt((a.assignmentId || '').replace(/\D/g, ''), 10);
    if (!isNaN(num) && num > maxAsgnNum) maxAsgnNum = num;
  });
  const assignmentId = 'ASGN' + String(maxAsgnNum + 1).padStart(4, '0');

  const assignment = {
    assignmentId,
    assetId,
    empId,
    assignedDate: assignedDate || new Date().toISOString().split('T')[0],
    returnDate: '',
    status: 'active',
    notes: notes || '',
    assignedBy: assetSession?.userId || ''
  };

  try {
    const res = await apiCall('assignAsset', assignment);
    if (res && res.success) {
      const savedAsgn = (res.data && res.data.assignmentId) ? res.data : { ...assignment, ...(res.data || {}) };
      const completeAsgn = {
        ...assignment,
        ...savedAsgn,
        assignmentId: savedAsgn.assignmentId || assignment.assignmentId,
        status: 'active'
      };
      allAssetAssignments.push(completeAsgn);
      localStorage.setItem('techy_asset_assignments', JSON.stringify(allAssetAssignments));

      const asset = allAssets.find(a => a.assetId === assetId);
      if (asset) asset.status = 'assigned';
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));

      if (typeof showToast === 'function') showToast('Asset assigned successfully!', 'success');
      closeAssetModal();
      renderAssetStats();
      renderAssetsTable();
      renderAssignmentsTable();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to assign asset.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Assign Asset';
    }
  }
}

async function returnAsset(assetId) {
  const asgn = allAssetAssignments.find(a => a.assetId === assetId && a.status === 'active');
  if (!asgn) {
    if (typeof showToast === 'function') showToast('No active assignment found for this asset.', 'warning');
    return;
  }
  await returnAssetAssignment(asgn.assignmentId);
}

async function returnAssetAssignment(assignmentId) {
  if (!confirm('Mark this asset as returned?')) return;

  const asgn = allAssetAssignments.find(a => a.assignmentId === assignmentId);
  if (!asgn) return;

  try {
    const res = await apiCall('returnAsset', {
      assignmentId,
      assetId: asgn.assetId,
      returnDate: new Date().toISOString().split('T')[0]
    });

    if (res && res.success) {
      asgn.status = 'returned';
      asgn.returnDate = new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_asset_assignments', JSON.stringify(allAssetAssignments));

      const asset = allAssets.find(a => a.assetId === asgn.assetId);
      if (asset) asset.status = 'available';
      localStorage.setItem('techy_assets', JSON.stringify(allAssets));

      if (typeof showToast === 'function') showToast('Asset returned successfully!', 'success');
      renderAssetStats();
      renderAssetsTable();
      renderAssignmentsTable();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to return asset.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}

// ── Category Handlers ──
async function handleAddCategory() {
  const name = document.getElementById('catFormName')?.value?.trim();
  const icon = document.getElementById('catFormIcon')?.value?.trim();
  const desc = document.getElementById('catFormDesc')?.value?.trim();

  if (!name) {
    if (typeof showToast === 'function') showToast('Category name is required.', 'error');
    return;
  }

  const categoryId = 'CAT' + String(allAssetCategories.length + 1).padStart(3, '0');

  const newCat = {
    categoryId,
    name,
    icon: icon || '📦',
    description: desc || ''
  };

  try {
    const res = await apiCall('addAssetCategory', newCat);
    if (res && res.success) {
      const savedCat = (res.data && res.data.categoryId) ? res.data : newCat;
      allAssetCategories.push(savedCat);
      localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
      if (typeof showToast === 'function') showToast('Category added!', 'success');
      closeAssetModal();
      renderCategoriesGrid();
      renderAssetStats();
      populateCategoryFilter();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to add category.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}

async function handleEditCategory(categoryId) {
  const name = document.getElementById('catFormName')?.value?.trim();
  const icon = document.getElementById('catFormIcon')?.value?.trim();
  const desc = document.getElementById('catFormDesc')?.value?.trim();

  if (!name) {
    if (typeof showToast === 'function') showToast('Category name is required.', 'error');
    return;
  }

  try {
    const res = await apiCall('updateAssetCategory', { categoryId, name, icon: icon || '📦', description: desc || '' });
    if (res && res.success) {
      const cat = allAssetCategories.find(c => c.categoryId === categoryId);
      if (cat) {
        cat.name = name;
        cat.icon = icon || '📦';
        cat.description = desc || '';
      }
      localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
      if (typeof showToast === 'function') showToast('Category updated!', 'success');
      closeAssetModal();
      renderCategoriesGrid();
      renderAssetsTable();
      populateCategoryFilter();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to update category.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}

async function deleteCategory(categoryId) {
  const count = allAssets.filter(a => a.categoryId === categoryId).length;
  if (count > 0) {
    if (typeof showToast === 'function') showToast(`Cannot delete: ${count} asset(s) are using this category. Reassign or delete them first.`, 'error');
    return;
  }
  if (!confirm('Delete this category?')) return;

  try {
    const res = await apiCall('deleteAssetCategory', { categoryId });
    if (res && res.success) {
      allAssetCategories = allAssetCategories.filter(c => c.categoryId !== categoryId);
      localStorage.setItem('techy_asset_categories', JSON.stringify(allAssetCategories));
      if (typeof showToast === 'function') showToast('Category deleted.', 'success');
      renderCategoriesGrid();
      renderAssetStats();
      populateCategoryFilter();
    } else {
      if (typeof showToast === 'function') showToast((res && res.message) || 'Failed to delete category.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}

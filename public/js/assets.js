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
  { categoryId: 'CAT001', name: 'Laptop', icon: 'laptop', description: 'Company laptops and notebooks' },
  { categoryId: 'CAT002', name: 'Mobile Phone', icon: 'smartphone', description: 'Company-issued mobile phones' },
  { categoryId: 'CAT003', name: 'SIM Card', icon: 'wifi', description: 'Company SIM cards and cellular plans' },
  { categoryId: 'CAT004', name: 'Software Subscription', icon: 'key', description: 'Premium software licenses (ChatGPT, Canva, Adobe, etc.)' },
  { categoryId: 'CAT005', name: 'Tablet', icon: 'tablet', description: 'Company tablets and iPads' },
  { categoryId: 'CAT006', name: 'Monitor', icon: 'monitor', description: 'External monitors and displays' },
  { categoryId: 'CAT007', name: 'Accessories', icon: 'headphones', description: 'Keyboards, mice, headsets, adapters' },
  { categoryId: 'CAT008', name: 'ID Card / Access', icon: 'id-card', description: 'Security access cards and badges' },
  { categoryId: 'CAT009', name: 'Other', icon: 'package', description: 'Miscellaneous organizational assets' }
];

// ── Helper: Check if current user is team-scoped (read-only assets view) ──
function isAssetViewTeamScoped() {
  return (typeof isTeamScopedUser === 'function') && isTeamScopedUser(assetSession);
}

function applyAssetTeamReadOnlyUi() {
  const isScoped = isAssetViewTeamScoped();
  if (typeof renderTeamScopeBanner === 'function') {
    renderTeamScopeBanner('.main-content', {
      teamSize: Math.max(0, allEmployeesForAssets.length - 1),
      contextLabel: 'assigned team assets (read-only)'
    });
  }

  const addAssetBtn = document.getElementById('addAssetBtn');
  if (addAssetBtn) addAssetBtn.style.display = isScoped ? 'none' : '';

  const assignTabAddBtn = document.querySelector('#tab-assignments .search-bar-asset button.btn-primary');
  if (assignTabAddBtn) assignTabAddBtn.style.display = isScoped ? 'none' : 'inline-flex';

  const catTabBtn = [...document.querySelectorAll('.asset-tab')].find(b => b.textContent.toLowerCase().includes('categories'));
  if (catTabBtn) catTabBtn.style.display = isScoped ? 'none' : 'inline-flex';
}

// ── Initialize ──
async function initAssetManagementPage() {
  const session = checkAdmin();
  if (!session) return;
  assetSession = session;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  // Load data in parallel
  await Promise.all([loadAssetCategories(), loadAssets(), loadAssetAssignments(), loadEmployeesForAssets()]);
  applyAssetTeamReadOnlyUi();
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
    if (res && res.success && Array.isArray(res.data)) {
      allAssets = res.data;
      if (!isAssetViewTeamScoped() && allAssets.length > 0) {
        localStorage.setItem('techy_assets', JSON.stringify(allAssets));
      }
    } else {
      const cached = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      allAssets = (typeof applyTeamScopeToReadResult === 'function')
        ? (applyTeamScopeToReadResult('getAssets', { success: true, data: cached }).data || [])
        : cached;
    }
  } catch (e) {
    const cached = JSON.parse(localStorage.getItem('techy_assets') || '[]');
    allAssets = (typeof applyTeamScopeToReadResult === 'function')
      ? (applyTeamScopeToReadResult('getAssets', { success: true, data: cached }).data || [])
      : cached;
  }
}

async function loadAssetAssignments() {
  try {
    const res = await apiCall('getAssetAssignments');
    if (res && res.success && Array.isArray(res.data)) {
      allAssetAssignments = res.data;
      if (!isAssetViewTeamScoped() && allAssetAssignments.length > 0) {
        localStorage.setItem('techy_asset_assignments', JSON.stringify(allAssetAssignments));
      }
    } else {
      const cached = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      allAssetAssignments = (typeof applyTeamScopeToReadResult === 'function')
        ? (applyTeamScopeToReadResult('getAssetAssignments', { success: true, data: cached }).data || [])
        : cached;
    }
  } catch (e) {
    const cached = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
    allAssetAssignments = (typeof applyTeamScopeToReadResult === 'function')
      ? (applyTeamScopeToReadResult('getAssetAssignments', { success: true, data: cached }).data || [])
      : cached;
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
    sel.innerHTML += `<option value="${escapeHtml(c.categoryId)}">${escapeHtml(c.name)}</option>`;
  });
}

// ── Render Assets Table ──
function renderAssetsTable() {
  const tbody = document.getElementById('assetsTableBody');
  if (!tbody) return;

  const isScoped = isAssetViewTeamScoped();

  if (allAssets.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center" style="padding: 2rem; color: var(--text-gray);">${isScoped ? 'No company assets are currently assigned to your team members.' : 'No assets found. Click "+ Add Asset" to register your first company asset.'}</td></tr>`;
    return;
  }

  tbody.innerHTML = allAssets.map(asset => {
    const cat = allAssetCategories.find(c => c.categoryId === asset.categoryId);
    const catIconSvg = typeof lucideIcon === 'function' ? lucideIcon(cat ? cat.icon : 'package', 14) : '';
    const catNameHtml = cat
      ? `<span class="ui-icon-inline">${catIconSvg} ${escapeHtml(cat.name)}</span>`
      : escapeHtml(asset.categoryId || 'General');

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

    const actionsHtml = isScoped
      ? '<span style="color:#6B7280; font-size:0.78rem; font-weight:500;">View Only</span>'
      : `
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
            <button type="button" class="icon-edit-btn" onclick="openEditAssetModal('${safeAssetId}')" title="Edit Asset" aria-label="Edit Asset">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
                <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
                <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
              </svg>
            </button>
            ${asset.status === 'available' ? `<button class="btn btn-sm" style="background: #DCFCE7; color: #166534; font-size: 0.78rem;" onclick="openAssignAssetModal('${safeAssetId}')">Assign</button>` : ''}
            ${asset.status === 'assigned' ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAsset('${safeAssetId}')">Return</button>` : ''}
            <button type="button" class="icon-delete-btn" onclick="deleteAsset('${safeAssetId}')" title="Delete Asset" aria-label="Delete Asset">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
                <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
                <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
                <line x1="9" y1="11.5" x2="9" y2="18"/>
                <line x1="12" y1="11.5" x2="12" y2="18"/>
                <line x1="15" y1="11.5" x2="15" y2="18"/>
              </svg>
            </button>
          </div>
        `;

    return `
      <tr>
        <td style="font-weight: 600; font-size: 0.82rem; color: var(--text-gray);">${safeAssetId || '—'}</td>
        <td>
          <div style="font-weight: 600;">${safeName}</div>
          ${safeBrand ? `<div style="font-size: 0.78rem; color: var(--text-gray);">${safeBrand}${safeModel ? ' · ' + safeModel : ''}</div>` : ''}
          ${safeSpecs ? `<div class="ui-icon-inline" style="font-size: 0.76rem; color: #4F46E5; margin-top: 2px; font-weight: 500;">${typeof lucideIcon === 'function' ? lucideIcon('settings', 12) : ''} ${safeSpecs}</div>` : ''}
        </td>
        <td>${catNameHtml}</td>
        <td style="font-size: 0.85rem; font-family: monospace;">${safeSerial}</td>
        <td>${safeAssignee}</td>
        <td><span class="asset-badge ${statusClass}">${statusClass.charAt(0).toUpperCase() + statusClass.slice(1)}</span></td>
        <td>${actionsHtml}</td>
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

  const isScoped = isAssetViewTeamScoped();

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
    const catIconSvg = typeof lucideIcon === 'function' ? lucideIcon(cat ? cat.icon : 'package', 14) : '';
    const catNameHtml = cat
      ? `<span class="ui-icon-inline">${catIconSvg} ${escapeHtml(cat.name)}</span>`
      : escapeHtml(asset.categoryId || 'General');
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

    const actionsHtml = isScoped
      ? '<span style="color:#6B7280; font-size:0.78rem; font-weight:500;">View Only</span>'
      : `
          <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
            <button type="button" class="icon-edit-btn" onclick="openEditAssetModal('${safeAssetId}')" title="Edit Asset" aria-label="Edit Asset">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
                <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
                <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
              </svg>
            </button>
            ${asset.status === 'available' ? `<button class="btn btn-sm" style="background: #DCFCE7; color: #166534; font-size: 0.78rem;" onclick="openAssignAssetModal('${safeAssetId}')">Assign</button>` : ''}
            ${asset.status === 'assigned' ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAsset('${safeAssetId}')">Return</button>` : ''}
            <button type="button" class="icon-delete-btn" onclick="deleteAsset('${safeAssetId}')" title="Delete Asset" aria-label="Delete Asset">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
                <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
                <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
                <line x1="9" y1="11.5" x2="9" y2="18"/>
                <line x1="12" y1="11.5" x2="12" y2="18"/>
                <line x1="15" y1="11.5" x2="15" y2="18"/>
              </svg>
            </button>
          </div>
        `;

    return `
      <tr>
        <td style="font-weight: 600; font-size: 0.82rem; color: var(--text-gray);">${safeAssetId || '—'}</td>
        <td>
          <div style="font-weight: 600;">${safeName}</div>
          ${safeBrand ? `<div style="font-size: 0.78rem; color: var(--text-gray);">${safeBrand}${safeModel ? ' · ' + safeModel : ''}</div>` : ''}
          ${safeSpecs ? `<div class="ui-icon-inline" style="font-size: 0.76rem; color: #4F46E5; margin-top: 2px; font-weight: 500;">${typeof lucideIcon === 'function' ? lucideIcon('settings', 12) : ''} ${safeSpecs}</div>` : ''}
        </td>
        <td>${catNameHtml}</td>
        <td style="font-size: 0.85rem; font-family: monospace;">${safeSerial}</td>
        <td>${safeAssignee}</td>
        <td><span class="asset-badge ${statusClass}">${statusClass.charAt(0).toUpperCase() + statusClass.slice(1)}</span></td>
        <td>${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

// ── Render Assignments Table ──
function renderAssignmentsTable() {
  const tbody = document.getElementById('assignmentsTableBody');
  if (!tbody) return;

  const isScoped = isAssetViewTeamScoped();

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
    const catNameHtml = cat
      ? `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon(cat.icon, 14) : ''} ${escapeHtml(cat.name)}</span>`
      : '—';
    const isActive = asgn.status === 'active';

    const safeEmp = escapeHtml(empName);
    const safeAsset = escapeHtml(assetName);
    const safeAssigned = escapeHtml(asgn.assignedDate || '—');
    const safeReturn = escapeHtml(asgn.returnDate || '—');
    const safeNotes = escapeHtml(asgn.notes || '—');
    const safeAsgnId = escapeHtml(asgn.assignmentId || '');

    return `
      <tr style="${!isActive ? 'opacity: 0.6;' : ''}">
        <td style="font-weight: 600;">${safeEmp}</td>
        <td>${safeAsset}</td>
        <td>${catNameHtml}</td>
        <td>${safeAssigned}</td>
        <td>${safeReturn}</td>
        <td><span class="asset-badge ${isActive ? 'assigned' : 'returned'}">${isActive ? 'Active' : 'Returned'}</span></td>
        <td style="font-size: 0.82rem; max-width: 150px; overflow: hidden; text-overflow: ellipsis;">${safeNotes}</td>
        <td>
          ${isScoped ? '<span style="color:#6B7280; font-size:0.78rem; font-weight:500;">View Only</span>' : (isActive ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAssetAssignment('${safeAsgnId}')">Return</button>` : '')}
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

  const isScoped = isAssetViewTeamScoped();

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
    const catNameHtml = cat
      ? `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon(cat.icon, 14) : ''} ${escapeHtml(cat.name)}</span>`
      : '—';
    const isActive = asgn.status === 'active';

    const safeEmp = escapeHtml(empName);
    const safeAsset = escapeHtml(assetName);
    const safeAssigned = escapeHtml(asgn.assignedDate || '—');
    const safeReturn = escapeHtml(asgn.returnDate || '—');
    const safeNotes = escapeHtml(asgn.notes || '—');
    const safeAsgnId = escapeHtml(asgn.assignmentId || '');

    return `
      <tr style="${!isActive ? 'opacity: 0.6;' : ''}">
        <td style="font-weight: 600;">${safeEmp}</td>
        <td>${safeAsset}</td>
        <td>${catNameHtml}</td>
        <td>${safeAssigned}</td>
        <td>${safeReturn}</td>
        <td><span class="asset-badge ${isActive ? 'assigned' : 'returned'}">${isActive ? 'Active' : 'Returned'}</span></td>
        <td style="font-size: 0.82rem; max-width: 150px; overflow: hidden; text-overflow: ellipsis;">${safeNotes}</td>
        <td>
          ${isScoped ? '<span style="color:#6B7280; font-size:0.78rem; font-weight:500;">View Only</span>' : (isActive ? `<button class="btn btn-sm" style="background: #FEF3C7; color: #92400E; font-size: 0.78rem;" onclick="returnAssetAssignment('${safeAsgnId}')">Return</button>` : '')}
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
          <button type="button" class="icon-edit-btn icon-edit-btn-sm" title="Edit Category" aria-label="Edit Category" onclick="event.stopPropagation(); openEditCategoryModal('${safeCatId}')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
              <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
              <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
            </svg>
          </button>
          <button type="button" class="icon-delete-btn icon-delete-btn-sm" title="Delete Category" aria-label="Delete Category" onclick="event.stopPropagation(); deleteCategory('${safeCatId}')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
              <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
              <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
              <line x1="9" y1="11.5" x2="9" y2="18"/>
              <line x1="12" y1="11.5" x2="12" y2="18"/>
              <line x1="15" y1="11.5" x2="15" y2="18"/>
            </svg>
          </button>
        </div>
        <div class="cat-icon" style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:#F3E8FF;color:var(--primary);margin-bottom:0.5rem;">${typeof lucideIcon === 'function' ? lucideIcon(cat.icon || 'package', 22) : ''}</div>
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

  const chipIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><line x1="9" y1="2" x2="9" y2="6"/><line x1="15" y1="2" x2="15" y2="6"/><line x1="9" y1="18" x2="9" y2="22"/><line x1="15" y1="18" x2="15" y2="22"/><line x1="2" y1="9" x2="6" y2="9"/><line x1="2" y1="15" x2="6" y2="15"/><line x1="18" y1="9" x2="22" y2="9"/><line x1="18" y1="15" x2="22" y2="15"/></svg>`;
  const tagIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/></svg>`;
  const cubeIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><line x1="4" y1="10" x2="20" y2="10"/><line x1="12" y1="10" x2="12" y2="20"/></svg>`;
  const specIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/></svg>`;
  const serialIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="5" x2="4" y2="19"/><line x1="8" y1="5" x2="8" y2="19"/><line x1="12" y1="5" x2="12" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/><line x1="20" y1="5" x2="20" y2="19"/></svg>`;
  const calIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const costIcon = `<span class="asset-rupee-icon">₹</span>`;
  const shieldIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 19 5 19 12 12 21 5 12 5 5 12 2"/><polyline points="9 12 11 14 15 10"/></svg>`;

  if (kind === 'subscription') {
    return `
      <div class="asset-section-panel">
        <div class="asset-section-pill">
          ${chipIcon}
          <span>Software Subscription &amp; License Details</span>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${tagIcon}</span> Service Provider</label>
            <input type="text" id="assetFormBrand" class="asset-pill-input" value="${escapeHtml(d.brand || '')}" placeholder="e.g. OpenAI, Canva, Adobe, Google">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${cubeIcon}</span> Plan / Tier</label>
            <input type="text" id="assetFormModel" class="asset-pill-input" value="${escapeHtml(d.model || '')}" placeholder="e.g. Plus, Pro Team, Business">
          </div>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${specIcon}</span> Plan Specifications &amp; Features</label>
          <textarea id="assetFormSpecs" class="asset-pill-textarea" rows="2" placeholder="e.g. GPT-4o, Advanced Data Analysis, Team Workspace, 100 Seats">${escapeHtml(d.specifications || d.description || '')}</textarea>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${serialIcon}</span> License Key or Login Account Email</label>
          <input type="text" id="assetFormSerial" class="asset-pill-input" value="${escapeHtml(d.serialNumber || d.licenseKey || '')}" placeholder="e.g. team.ai@techythrone.com or KEY-XXXX-YYYY">
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${calIcon}</span> Subscription Start Date</label>
            <input type="date" id="assetFormPurchaseDate" class="asset-pill-input" value="${escapeHtml(d.purchaseDate || '')}">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${costIcon}</span> Subscription Cost (₹)</label>
            <input type="number" id="assetFormCost" class="asset-pill-input" value="${d.purchaseCost !== undefined && d.purchaseCost !== null ? escapeHtml(d.purchaseCost) : ''}" placeholder="0" min="0">
          </div>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group" style="margin-bottom:0;">
            <label class="asset-field-label"><span class="asset-label-icon">${shieldIcon}</span> Renewal / Expiry Date</label>
            <input type="date" id="assetFormWarranty" class="asset-pill-input" value="${escapeHtml(d.warrantyExpiry || '')}">
          </div>
        </div>
      </div>
    `;
  }

  if (kind === 'sim') {
    return `
      <div class="asset-section-panel">
        <div class="asset-section-pill">
          ${chipIcon}
          <span>SIM Card &amp; Mobile Connection Details</span>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${tagIcon}</span> Telecom Operator</label>
            <input type="text" id="assetFormBrand" class="asset-pill-input" value="${escapeHtml(d.brand || '')}" placeholder="e.g. Jio, Airtel, Vi, BSNL">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${cubeIcon}</span> Assigned Mobile Number</label>
            <input type="tel" id="assetFormModel" class="asset-pill-input" value="${escapeHtml(d.model || '')}" placeholder="e.g. +91 95394 76088">
          </div>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${specIcon}</span> Plan Specifications &amp; Benefits</label>
          <textarea id="assetFormSpecs" class="asset-pill-textarea" rows="2" placeholder="e.g. Unlimited 5G Data, 100 SMS/day, Free National Roaming">${escapeHtml(d.specifications || d.description || '')}</textarea>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${serialIcon}</span> SIM Card Number (ICCID)</label>
          <input type="text" id="assetFormSerial" class="asset-pill-input" value="${escapeHtml(d.serialNumber || d.licenseKey || '')}" placeholder="e.g. 899187263541829102">
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${calIcon}</span> Activation Date</label>
            <input type="date" id="assetFormPurchaseDate" class="asset-pill-input" value="${escapeHtml(d.purchaseDate || '')}">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${costIcon}</span> Monthly Recharge Cost (₹)</label>
            <input type="number" id="assetFormCost" class="asset-pill-input" value="${d.purchaseCost !== undefined && d.purchaseCost !== null ? escapeHtml(d.purchaseCost) : ''}" placeholder="0" min="0">
          </div>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group" style="margin-bottom:0;">
            <label class="asset-field-label"><span class="asset-label-icon">${shieldIcon}</span> Plan Validity / Expiry Date</label>
            <input type="date" id="assetFormWarranty" class="asset-pill-input" value="${escapeHtml(d.warrantyExpiry || '')}">
          </div>
        </div>
      </div>
    `;
  }

  if (kind === 'id_access') {
    return `
      <div class="asset-section-panel">
        <div class="asset-section-pill">
          ${chipIcon}
          <span>ID Card &amp; Access Badge Details</span>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${tagIcon}</span> Card / Badge Type</label>
            <input type="text" id="assetFormBrand" class="asset-pill-input" value="${escapeHtml(d.brand || '')}" placeholder="e.g. RFID Smart Card, NFC Tag">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${cubeIcon}</span> Authorized Access Zones</label>
            <input type="text" id="assetFormModel" class="asset-pill-input" value="${escapeHtml(d.model || '')}" placeholder="e.g. All Labs, Campus Gate">
          </div>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${specIcon}</span> Access Specifications &amp; Privileges</label>
          <textarea id="assetFormSpecs" class="asset-pill-textarea" rows="2" placeholder="e.g. 24/7 Access to Main Office, Server Room, Lab 1 &amp; 2">${escapeHtml(d.specifications || d.description || '')}</textarea>
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${serialIcon}</span> Card / RFID / Badge Number</label>
          <input type="text" id="assetFormSerial" class="asset-pill-input" value="${escapeHtml(d.serialNumber || d.licenseKey || '')}" placeholder="e.g. RFID-88219 or ID-2026-004">
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${calIcon}</span> Issue Date</label>
            <input type="date" id="assetFormPurchaseDate" class="asset-pill-input" value="${escapeHtml(d.purchaseDate || '')}">
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${costIcon}</span> Replacement / Card Fee (₹)</label>
            <input type="number" id="assetFormCost" class="asset-pill-input" value="${d.purchaseCost !== undefined && d.purchaseCost !== null ? escapeHtml(d.purchaseCost) : ''}" placeholder="0" min="0">
          </div>
        </div>
        <div class="asset-grid-2">
          <div class="asset-field-group" style="margin-bottom:0;">
            <label class="asset-field-label"><span class="asset-label-icon">${shieldIcon}</span> Validity Expiry Date</label>
            <input type="date" id="assetFormWarranty" class="asset-pill-input" value="${escapeHtml(d.warrantyExpiry || '')}">
          </div>
        </div>
      </div>
    `;
  }

  // Default: Hardware / Devices (matches reference image layout)
  return `
    <div class="asset-section-panel">
      <div class="asset-section-pill">
        ${chipIcon}
        <span>Hardware &amp; Device Details</span>
      </div>
      <div class="asset-grid-2">
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${tagIcon}</span> Brand / Manufacturer</label>
          <input type="text" id="assetFormBrand" class="asset-pill-input" value="${escapeHtml(d.brand || '')}" placeholder="e.g. Apple, Dell, HP, Samsung">
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${cubeIcon}</span> Model</label>
          <input type="text" id="assetFormModel" class="asset-pill-input" value="${escapeHtml(d.model || '')}" placeholder="e.g. M3 Pro 14, ThinkPad E14">
        </div>
      </div>
      <div class="asset-field-group">
        <label class="asset-field-label"><span class="asset-label-icon">${specIcon}</span> Specifications / Description (RAM, SSD, ROM, Processor, etc.)</label>
        <textarea id="assetFormSpecs" class="asset-pill-textarea" rows="2" placeholder="e.g. 16GB RAM · 512GB SSD, Intel Core i7...">${escapeHtml(d.specifications || d.description || '')}</textarea>
      </div>
      <div class="asset-field-group">
        <label class="asset-field-label"><span class="asset-label-icon">${serialIcon}</span> Serial Number / IMEI</label>
        <input type="text" id="assetFormSerial" class="asset-pill-input" value="${escapeHtml(d.serialNumber || d.licenseKey || '')}" placeholder="e.g. C02XYZ123456">
      </div>
      <div class="asset-grid-2">
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${calIcon}</span> Purchase Date</label>
          <input type="date" id="assetFormPurchaseDate" class="asset-pill-input" value="${escapeHtml(d.purchaseDate || '')}">
        </div>
        <div class="asset-field-group">
          <label class="asset-field-label"><span class="asset-label-icon">${costIcon}</span> Purchase Cost (₹)</label>
          <input type="number" id="assetFormCost" class="asset-pill-input" value="${d.purchaseCost !== undefined && d.purchaseCost !== null ? escapeHtml(d.purchaseCost) : ''}" placeholder="0" min="0">
        </div>
      </div>
      <div class="asset-grid-2">
        <div class="asset-field-group" style="margin-bottom:0;">
          <label class="asset-field-label"><span class="asset-label-icon">${shieldIcon}</span> Warranty Expiry Date</label>
          <input type="date" id="assetFormWarranty" class="asset-pill-input" value="${escapeHtml(d.warrantyExpiry || '')}">
        </div>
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

  const catOptions = allAssetCategories.map(c => `<option value="${escapeHtml(c.categoryId)}">${escapeHtml(c.name)}</option>`).join('');
  const initialCatId = allAssetCategories[0]?.categoryId || 'CAT001';

  const laptopHeaderIcon = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/><line x1="7" y1="16" x2="17" y2="16"/></svg>`;
  const noteIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>`;
  const folderIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(30,27,75,0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content asset-neumorph-modal" onclick="event.stopPropagation()">
        <div class="asset-modal-header">
          <div class="asset-modal-icon-box" aria-hidden="true">
            ${laptopHeaderIcon}
          </div>
          <div class="asset-modal-vdivider" aria-hidden="true"></div>
          <div class="asset-modal-title-wrap">
            <h2 class="asset-modal-title">Add New Asset</h2>
            <p class="asset-modal-subtitle">Fill in the details to register a new asset</p>
          </div>
        </div>

        <form id="addAssetForm" onsubmit="event.preventDefault(); handleAddAsset();">
          <div class="asset-grid-2" style="margin-bottom: 0.35rem;">
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${folderIcon}</span> Asset Category *</label>
              <select id="assetFormCategory" class="asset-pill-input asset-pill-select" onchange="onAssetCategorySelectChanged()" required>
                ${catOptions}
              </select>
            </div>
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Asset Name *</label>
              <input type="text" id="assetFormName" class="asset-pill-input" placeholder="e.g. MacBook Pro 14-inch" required autofocus>
            </div>
          </div>

          <div id="dynamicAssetFieldsContainer">
            ${renderDynamicAssetFormFields(initialCatId, {})}
          </div>

          <div class="asset-field-group" style="margin-top: 0.75rem;">
            <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Notes</label>
            <textarea id="assetFormNotes" class="asset-pill-textarea" rows="2" placeholder="Any additional notes or handover terms..."></textarea>
          </div>

          <div class="asset-modal-footer">
            <button type="button" class="task-btn-cancel" onclick="closeAssetModal()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              <span>Cancel</span>
            </button>
            <button type="submit" id="addAssetSubmitBtn" class="task-btn-submit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>Add Asset</span>
            </button>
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
    `<option value="${escapeHtml(c.categoryId)}" ${c.categoryId === asset.categoryId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
  ).join('');

  const laptopHeaderIcon = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/><line x1="7" y1="16" x2="17" y2="16"/></svg>`;
  const noteIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>`;
  const folderIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(30,27,75,0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content asset-neumorph-modal" onclick="event.stopPropagation()">
        <div class="asset-modal-header">
          <div class="asset-modal-icon-box" aria-hidden="true">
            ${laptopHeaderIcon}
          </div>
          <div class="asset-modal-vdivider" aria-hidden="true"></div>
          <div class="asset-modal-title-wrap">
            <h2 class="asset-modal-title">Edit Asset — ${escapeHtml(asset.name)}</h2>
            <p class="asset-modal-subtitle">Update registered asset specifications and status</p>
          </div>
        </div>

        <form id="editAssetForm" onsubmit="event.preventDefault(); handleEditAsset('${typeof escapeJsAttr === 'function' ? escapeJsAttr(assetId) : escapeHtml(assetId)}');">
          <div class="asset-grid-2" style="margin-bottom: 0.35rem;">
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${folderIcon}</span> Asset Category *</label>
              <select id="assetFormCategory" class="asset-pill-input asset-pill-select" onchange="onAssetCategorySelectChanged()" required>
                ${catOptions}
              </select>
            </div>
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Asset Name *</label>
              <input type="text" id="assetFormName" class="asset-pill-input" value="${escapeHtml(asset.name || '')}" required>
            </div>
          </div>

          <div id="dynamicAssetFieldsContainer">
            ${renderDynamicAssetFormFields(asset.categoryId, asset)}
          </div>

          <div class="asset-field-group" style="margin-top: 0.65rem;">
            <label class="asset-field-label"><span class="asset-label-icon">${folderIcon}</span> Status</label>
            <select id="assetFormStatus" class="asset-pill-input asset-pill-select">
              <option value="available" ${asset.status === 'available' ? 'selected' : ''}>Available</option>
              <option value="assigned" ${asset.status === 'assigned' ? 'selected' : ''}>Assigned</option>
              <option value="damaged" ${asset.status === 'damaged' ? 'selected' : ''}>Damaged</option>
              <option value="lost" ${asset.status === 'lost' ? 'selected' : ''}>Lost</option>
              <option value="returned" ${asset.status === 'returned' ? 'selected' : ''}>Returned</option>
            </select>
          </div>
          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Notes</label>
            <textarea id="assetFormNotes" class="asset-pill-textarea" rows="2">${escapeHtml(asset.notes || '')}</textarea>
          </div>
          <div class="asset-modal-footer">
            <button type="button" class="task-btn-cancel" onclick="closeAssetModal()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              <span>Cancel</span>
            </button>
            <button type="submit" id="editAssetSubmitBtn" class="task-btn-submit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span>Save Changes</span>
            </button>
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
    `<option value="${escapeHtml(a.assetId)}" ${a.assetId === preselectedAssetId ? 'selected' : ''}>${escapeHtml(a.name)} (${escapeHtml(a.assetId)})</option>`
  ).join('');

  if (!assetOptions) {
    assetOptions = allAssets.map(a =>
      `<option value="${escapeHtml(a.assetId)}">${escapeHtml(a.name)} (${escapeHtml(a.assetId)}) [${escapeHtml(a.status)}]</option>`
    ).join('');
  }

  const activeEmployees = allEmployeesForAssets.filter(e => (e.status || 'active').toLowerCase() === 'active');
  const employeesToDisplay = activeEmployees.length > 0 ? activeEmployees : allEmployeesForAssets;
  let empOptions = employeesToDisplay.map(e =>
    `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.id)}) — ${escapeHtml(e.role || 'User')}</option>`
  ).join('');

  if (!empOptions) {
    empOptions = `<option value="" disabled selected>No active employees found</option>`;
  }

  const assignHeaderIcon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="4"/><rect x="3" y="14" width="12" height="6" rx="3"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/></svg>`;
  const folderIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const userIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><rect x="5" y="14" width="14" height="6" rx="3"/></svg>`;
  const calIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const noteIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(30,27,75,0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content asset-neumorph-modal" onclick="event.stopPropagation()">
        <div class="asset-modal-header">
          <div class="asset-modal-icon-box" aria-hidden="true">
            ${assignHeaderIcon}
          </div>
          <div class="asset-modal-vdivider" aria-hidden="true"></div>
          <div class="asset-modal-title-wrap">
            <h2 class="asset-modal-title">Assign Asset to Employee</h2>
            <p class="asset-modal-subtitle">Select an available asset and assign it to a team member</p>
          </div>
        </div>

        <form id="assignAssetForm" onsubmit="event.preventDefault(); handleAssignAsset();">
          <div class="asset-section-panel">
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${folderIcon}</span> Select Asset *</label>
              <select id="assignFormAsset" class="asset-pill-input asset-pill-select" required>
                <option value="">Choose asset...</option>
                ${assetOptions}
              </select>
            </div>
            <div class="asset-field-group">
              <label class="asset-field-label"><span class="asset-label-icon">${userIcon}</span> Assign To (Employee) *</label>
              <select id="assignFormEmployee" class="asset-pill-input asset-pill-select" required>
                <option value="">Choose employee...</option>
                ${empOptions}
              </select>
            </div>
            <div class="asset-field-group" style="margin-bottom:0;">
              <label class="asset-field-label"><span class="asset-label-icon">${calIcon}</span> Assignment Date</label>
              <input type="date" id="assignFormDate" class="asset-pill-input" value="${new Date().toISOString().split('T')[0]}">
            </div>
          </div>

          <div class="asset-field-group">
            <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Handover Notes</label>
            <textarea id="assignFormNotes" class="asset-pill-textarea" rows="2" placeholder="Condition, reason, accessories provided, etc."></textarea>
          </div>
          <div class="asset-modal-footer">
            <button type="button" class="task-btn-cancel" onclick="closeAssetModal()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              <span>Cancel</span>
            </button>
            <button type="submit" id="assignAssetSubmitBtn" class="task-btn-submit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>Assign Asset</span>
            </button>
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

  const catHeaderIcon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const noteIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(30,27,75,0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content asset-neumorph-modal" onclick="event.stopPropagation()">
        <div class="asset-modal-header">
          <div class="asset-modal-icon-box" aria-hidden="true">
            ${catHeaderIcon}
          </div>
          <div class="asset-modal-vdivider" aria-hidden="true"></div>
          <div class="asset-modal-title-wrap">
            <h2 class="asset-modal-title">Add Asset Category</h2>
            <p class="asset-modal-subtitle">Create a new classification for company assets</p>
          </div>
        </div>

        <form id="addCatForm" onsubmit="event.preventDefault(); handleAddCategory();">
          <div class="asset-section-panel">
            <div class="asset-grid-2">
              <div class="asset-field-group">
                <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Category Name *</label>
                <input type="text" id="catFormName" class="asset-pill-input" placeholder="e.g. Projector" required autofocus>
              </div>
              <div class="asset-field-group">
                <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Icon</label>
                <select id="catFormIcon" class="asset-pill-input asset-pill-select">
                  <option value="laptop">Laptop</option>
                  <option value="smartphone">Mobile Phone</option>
                  <option value="wifi">SIM / Network</option>
                  <option value="key">Software / Key</option>
                  <option value="tablet">Tablet</option>
                  <option value="monitor">Monitor / Display</option>
                  <option value="headphones">Accessories</option>
                  <option value="id-card">ID Card / Badge</option>
                  <option value="package" selected>Package / General</option>
                  <option value="briefcase">Equipment</option>
                  <option value="settings">Hardware / Tools</option>
                </select>
              </div>
            </div>
            <div class="asset-field-group" style="margin-bottom:0;">
              <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Description</label>
              <textarea id="catFormDesc" class="asset-pill-textarea" rows="2" placeholder="What kind of assets belong in this category?"></textarea>
            </div>
          </div>
          <div class="asset-modal-footer">
            <button type="button" class="task-btn-cancel" onclick="closeAssetModal()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              <span>Cancel</span>
            </button>
            <button type="submit" class="task-btn-submit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>Add Category</span>
            </button>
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

  const catHeaderIcon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const noteIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;

  container.innerHTML = `
    <div class="modal-overlay active" style="position:fixed;inset:0;background:rgba(30,27,75,0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;opacity:1;visibility:visible;padding:1rem;" onclick="closeAssetModal()">
      <div class="modal-content asset-neumorph-modal" onclick="event.stopPropagation()">
        <div class="asset-modal-header">
          <div class="asset-modal-icon-box" aria-hidden="true">
            ${catHeaderIcon}
          </div>
          <div class="asset-modal-vdivider" aria-hidden="true"></div>
          <div class="asset-modal-title-wrap">
            <h2 class="asset-modal-title">Edit Category — ${escapeHtml(cat.name)}</h2>
            <p class="asset-modal-subtitle">Update category label, icon, and description</p>
          </div>
        </div>

        <form id="editCatForm" onsubmit="event.preventDefault(); handleEditCategory('${typeof escapeJsAttr === 'function' ? escapeJsAttr(categoryId) : escapeHtml(categoryId)}');">
          <div class="asset-section-panel">
            <div class="asset-grid-2">
              <div class="asset-field-group">
                <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Category Name *</label>
                <input type="text" id="catFormName" class="asset-pill-input" value="${escapeHtml(cat.name)}" required>
              </div>
              <div class="asset-field-group">
                <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Icon</label>
                <select id="catFormIcon" class="asset-pill-input asset-pill-select">
                  ${[
                    ['laptop', 'Laptop'],
                    ['smartphone', 'Mobile Phone'],
                    ['wifi', 'SIM / Network'],
                    ['key', 'Software / Key'],
                    ['tablet', 'Tablet'],
                    ['monitor', 'Monitor / Display'],
                    ['headphones', 'Accessories'],
                    ['id-card', 'ID Card / Badge'],
                    ['package', 'Package / General'],
                    ['briefcase', 'Equipment'],
                    ['settings', 'Hardware / Tools']
                  ].map(([k, lbl]) => {
                    const currentKey = typeof normalizeLucideKey === 'function' ? normalizeLucideKey(cat.icon, 'package') : (cat.icon || 'package');
                    return `<option value="${k}" ${currentKey === k ? 'selected' : ''}>${lbl}</option>`;
                  }).join('')}
                </select>
              </div>
            </div>
            <div class="asset-field-group" style="margin-bottom:0;">
              <label class="asset-field-label"><span class="asset-label-icon">${noteIcon}</span> Description</label>
              <textarea id="catFormDesc" class="asset-pill-textarea" rows="2">${escapeHtml(cat.description || '')}</textarea>
            </div>
          </div>
          <div class="asset-modal-footer">
            <button type="button" class="task-btn-cancel" onclick="closeAssetModal()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              <span>Cancel</span>
            </button>
            <button type="submit" class="task-btn-submit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span>Save Changes</span>
            </button>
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
    icon: icon || 'package',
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
    const res = await apiCall('updateAssetCategory', { categoryId, name, icon: icon || 'package', description: desc || '' });
    if (res && res.success) {
      const cat = allAssetCategories.find(c => c.categoryId === categoryId);
      if (cat) {
        cat.name = name;
        cat.icon = icon || 'package';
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

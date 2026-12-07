'use client';

import { useCallback } from 'react';
import { ClipboardList, FolderOpen, Link2 } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_ASSETS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/assets.js',
];

export default function AdminAssetsPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('assets');
    w.initAssetManagementPage?.();
  }, []);

  return (
    <>
          <div className="asset-stats" id="assetStatsRow">
            <div className="asset-stat-card">
              <div className="stat-value" id="statTotalAssets">0</div>
              <div className="stat-label">Total Assets</div>
            </div>
            <div className="asset-stat-card" style={{ borderLeftColor: '#10B981' }}>
              <div className="stat-value" id="statAssigned">0</div>
              <div className="stat-label">Currently Assigned</div>
            </div>
            <div className="asset-stat-card" style={{ borderLeftColor: '#3B82F6' }}>
              <div className="stat-value" id="statAvailable">0</div>
              <div className="stat-label">Available</div>
            </div>
            <div className="asset-stat-card" style={{ borderLeftColor: '#F59E0B' }}>
              <div className="stat-value" id="statCategories">0</div>
              <div className="stat-label">Categories</div>
            </div>
          </div>

          <div className="asset-tabs">
            <button
              className="asset-tab active"
              onClick={() => (window as any).switchAssetTab?.('inventory')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <ClipboardList size={15} strokeWidth={2.2} aria-hidden="true" /> Inventory
            </button>
            <button
              className="asset-tab"
              onClick={() => (window as any).switchAssetTab?.('assignments')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Link2 size={15} strokeWidth={2.2} aria-hidden="true" /> Assignments
            </button>
            <button
              className="asset-tab"
              onClick={() => (window as any).switchAssetTab?.('categories')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <FolderOpen size={15} strokeWidth={2.2} aria-hidden="true" /> Categories
            </button>
          </div>

          <div className="asset-tab-content active" id="tab-inventory">
            <div className="search-bar-asset">
              <input
                type="text"
                id="assetSearchInput"
                placeholder="Search assets by name, serial, or assignee..."
                onInput={() => (window as any).filterAssets?.()}
              />
              <select
                id="assetCategoryFilter"
                onChange={() => (window as any).filterAssets?.()}
              >
                <option value="">All Categories</option>
              </select>
              <select
                id="assetStatusFilter"
                onChange={() => (window as any).filterAssets?.()}
              >
                <option value="">All Statuses</option>
                <option value="available">Available</option>
                <option value="assigned">Assigned</option>
                <option value="returned">Returned</option>
                <option value="damaged">Damaged</option>
                <option value="lost">Lost</option>
              </select>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).openAddAssetModal?.()}
                id="addAssetBtn"
              >
                + Add Asset
              </button>
            </div>

            <div className="card">
              <div className="card-body" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Asset Name</th>
                      <th>Category</th>
                      <th>Serial / License</th>
                      <th>Assigned To</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody id="assetsTableBody">
                    <tr>
                      <td colSpan={7} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading assets...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="asset-tab-content" id="tab-assignments">
            <div className="search-bar-asset">
              <input
                type="text"
                id="assignmentSearchInput"
                placeholder="Search by employee name or asset..."
                onInput={() => (window as any).filterAssignments?.()}
              />
              <select
                id="assignmentStatusFilter"
                onChange={() => (window as any).filterAssignments?.()}
              >
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="returned">Returned</option>
              </select>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).openAssignAssetModal?.()}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Link2 size={15} strokeWidth={2.2} aria-hidden="true" /> Assign Asset
              </button>
            </div>

            <div className="card">
              <div className="card-body" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Asset</th>
                      <th>Category</th>
                      <th>Assigned Date</th>
                      <th>Return Date</th>
                      <th>Status</th>
                      <th>Notes</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody id="assignmentsTableBody">
                    <tr>
                      <td colSpan={8} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading assignments...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="asset-tab-content" id="tab-categories">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1rem',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Asset Categories</h3>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).openAddCategoryModal?.()}
              >
                + Add Category
              </button>
            </div>
            <div className="asset-category-grid" id="categoriesGrid">
              <div style={{ padding: '2rem', color: 'var(--text-gray)', textAlign: 'center' }}>
                Loading categories...
              </div>
            </div>
          </div>

          <div id="assetModalContainer"></div>

      <ScriptRunner scripts={ADMIN_ASSETS_SCRIPTS} onReady={handleInit} />
    </>
  );
}

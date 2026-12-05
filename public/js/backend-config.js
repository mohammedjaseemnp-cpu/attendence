/**
 * ============================================================
 * Techythrone Academy — Super Admin Backend Configuration
 * Allows switching Google Apps Script Web App deployments
 * safely from the UI without developer assistance.
 * ============================================================
 */

let currentBackendState = null;

async function initBackendConfigPage() {
  const session = (typeof checkAdmin === 'function') ? checkAdmin() : getSession();
  if (!session || !session.userId) {
    if (typeof window.appNavigate === 'function') {
      window.appNavigate('/');
    } else {
      window.location.href = '/';
    }
    return;
  }

  // Strict Super Admin enforcement
  const isSuperAdmin = (session.userId === 'EMP001') || ((session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '') === 'superadmin');
  if (!isSuperAdmin) {
    if (typeof showToast === 'function') {
      showToast('Access Denied: Only Master Super Admin can access Backend Config.', 'error');
    }
    setTimeout(() => {
      if (typeof window.appNavigate === 'function') {
        window.appNavigate('/admin/dashboard');
      } else {
        window.location.href = '/admin/dashboard';
      }
    }, 1000);
    return;
  }

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) {
    headerUserEl.textContent = session.userName || 'Super Admin';
  }

  await refreshBackendStatus();
}

async function refreshBackendStatus() {
  const healthPill = document.getElementById('liveHealthPill');
  const modeHint = document.getElementById('activeModeHint');
  const modeBadge = document.getElementById('currentModeBadge');
  const idBox = document.getElementById('activeDeploymentIdBox');
  const labelEl = document.getElementById('activeLabelDisplay');
  const updatedEl = document.getElementById('activeLastUpdatedBox');

  try {
    const res = await getBackendConfigStatus();
    if (!res || !res.success || !res.data) {
      const errMsg = (res && res.message) || 'Could not load backend status.';
      if (healthPill) healthPill.textContent = '🔴 Status Error';
      if (modeHint) modeHint.textContent = errMsg;
      if (modeBadge) modeBadge.textContent = 'Auth Required';
      if (idBox) idBox.textContent = '—';
      showToast(errMsg, 'error');
      return;
    }

    const d = res.data;
    currentBackendState = d;

    if (idBox) {
      idBox.textContent = d.deploymentId || d.activeUrl || '—';
      idBox.title = d.activeUrl || '';
    }
    if (labelEl) {
      labelEl.textContent = d.label || (d.isCustom ? 'Custom Deployment' : 'Default Built-in Backend');
    }
    if (updatedEl) {
      updatedEl.textContent = d.updatedAt
        ? `Last updated: ${d.updatedAt} by ${d.updatedBy || 'Super Admin'}`
        : 'Using built-in factory default configuration';
    }
    if (modeBadge) {
      if (d.isCustom) {
        modeBadge.textContent = 'Custom Deployment';
        modeBadge.style.background = '#FEF3C7';
        modeBadge.style.color = '#92400E';
      } else {
        modeBadge.textContent = 'Default Built-In';
        modeBadge.style.background = '#DBEAFE';
        modeBadge.style.color = '#1E40AF';
      }
    }

    if (modeHint) {
      modeHint.textContent = d.environment === 'server-proxy'
        ? 'Proxy Mode (Applies immediately to ALL users)'
        : 'Static Client Mode (Syncs via Settings + Browser)';
    }

    if (healthPill) {
      if (d.health && d.health.connected) {
        healthPill.textContent = `🟢 Connected (${d.health.latencyMs} ms)`;
        healthPill.style.background = 'rgba(16, 185, 129, 0.28)';
      } else {
        healthPill.textContent = `🔴 Offline / Error`;
        healthPill.style.background = 'rgba(239, 68, 68, 0.35)';
      }
    }

    renderBackendHistory(d.history || []);
  } catch (err) {
    console.error('Error loading backend config:', err);
    if (healthPill) healthPill.textContent = '🔴 Connection Error';
  }
}

function renderBackendHistory(history) {
  const tbody = document.getElementById('backendHistoryBody');
  if (!tbody) return;

  if (!Array.isArray(history) || history.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" class="text-center text-muted" style="padding: 2rem;">
          No previous backend switches recorded yet.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = history.map((item) => {
    const depId = item.deploymentId || (normalizeAppsScriptUrl(item.url)?.deploymentId) || item.url || '—';
    const label = escapeHtml(item.label || 'Previous Backend');
    const switchedAt = escapeHtml(item.switchedAt || '—');
    const safeUrl = escapeHtml(item.url || '').replace(/'/g, "\\'");

    return `
      <tr>
        <td><strong>${label}</strong></td>
        <td>
          <span style="font-family: ui-monospace, monospace; font-size: 0.8rem; color: #374151; word-break: break-all;">
            ${escapeHtml(depId)}
          </span>
        </td>
        <td style="font-size: 0.84rem; color: #6B7280;">${switchedAt}</td>
        <td style="text-align: center;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="restoreHistoryBackend('${safeUrl}', '${label.replace(/'/g, "\\'")}')" style="padding: 4px 12px; font-size: 0.8rem;">
            ↩️ Restore
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

async function handleTestConnectionClick() {
  const rawInput = (document.getElementById('newBackendInput')?.value || '').trim();
  const resultBox = document.getElementById('testResultBox');
  const btn = document.getElementById('testConnBtn');

  if (!rawInput) {
    showToast('Please enter a Deployment ID or Web App URL first.', 'warning');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Testing...';
  }
  if (resultBox) {
    resultBox.className = 'test-result-box';
    resultBox.style.display = 'none';
  }

  try {
    const res = await testBackendCandidate(rawInput);
    if (resultBox) {
      if (res && res.success) {
        resultBox.className = 'test-result-box ok';
        resultBox.style.display = 'block';
        resultBox.innerHTML = `
          <strong>✅ Connection Verified (${res.data?.latencyMs || 0} ms)</strong><br>
          <span>${escapeHtml(res.message || 'Endpoint responded cleanly.')}</span><br>
          <span style="font-size: 0.78rem; font-family: monospace;">ID: ${escapeHtml(res.data?.deploymentId || '')}</span>
        `;
      } else {
        resultBox.className = 'test-result-box err';
        resultBox.style.display = 'block';
        resultBox.innerHTML = `
          <strong>❌ Connection Failed</strong><br>
          <span>${escapeHtml((res && res.message) || 'Could not reach endpoint.')}</span>
        `;
      }
    }
  } catch (err) {
    if (resultBox) {
      resultBox.className = 'test-result-box err';
      resultBox.style.display = 'block';
      resultBox.textContent = 'Error: ' + err.message;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔍 Test Connection';
    }
  }
}

async function handleSaveBackendForm(e) {
  if (e) e.preventDefault();

  const rawInput = (document.getElementById('newBackendInput')?.value || '').trim();
  const label = (document.getElementById('newBackendLabel')?.value || '').trim();
  const btn = document.getElementById('saveBackendBtn');
  const resultBox = document.getElementById('testResultBox');

  if (!rawInput) {
    showToast('Please enter a Deployment ID or Web App URL.', 'warning');
    return;
  }

  const norm = normalizeAppsScriptUrl(rawInput);
  if (!norm) {
    showToast('Invalid format. Paste an Apps Script Deployment ID (AKfycb...) or https://script.google.com/macros/s/.../exec URL.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Verifying & Switching...';
  }

  try {
    const res = await saveBackendConfigRemote(norm.url, label || 'Custom Apps Script Deployment', false);
    if (res && res.success) {
      showToast('🚀 ' + (res.message || 'Backend switched successfully!'), 'success');
      document.getElementById('newBackendInput').value = '';
      document.getElementById('newBackendLabel').value = '';
      if (resultBox) {
        resultBox.className = 'test-result-box ok';
        resultBox.style.display = 'block';
        resultBox.textContent = '✅ Active backend switched! All requests now route to ' + norm.deploymentId;
      }
      await refreshBackendStatus();
    } else {
      showToast((res && res.message) || 'Failed to switch backend.', 'error');
      if (resultBox) {
        resultBox.className = 'test-result-box err';
        resultBox.style.display = 'block';
        resultBox.textContent = '❌ ' + ((res && res.message) || 'Could not switch backend.');
      }
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 Save & Switch Backend';
    }
  }
}

async function handleResetBackendClick() {
  if (!confirm('Reset backend to the built-in default Google Apps Script deployment?')) {
    return;
  }

  const btn = document.getElementById('resetBackendBtn');
  if (btn) btn.disabled = true;

  try {
    const res = await resetBackendConfigRemote();
    if (res && res.success) {
      showToast('🔄 ' + (res.message || 'Restored default backend!'), 'success');
      const resultBox = document.getElementById('testResultBox');
      if (resultBox) resultBox.style.display = 'none';
      await refreshBackendStatus();
    } else {
      showToast((res && res.message) || 'Failed to reset backend.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function restoreHistoryBackend(url, label) {
  if (!url) return;
  if (!confirm(`Restore backend to "${label}"?`)) return;

  showToast('Restoring previous backend...', 'info');
  const res = await saveBackendConfigRemote(url, label, false);
  if (res && res.success) {
    showToast('↩️ Previous backend restored successfully!', 'success');
    await refreshBackendStatus();
  } else {
    showToast((res && res.message) || 'Could not restore previous backend.', 'error');
  }
}

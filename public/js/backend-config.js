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

  await Promise.all([refreshBackendStatus(), loadCodeGsSource()]);
}

let cachedCodeGsSource = '';

async function loadCodeGsSource() {
  const badge = document.getElementById('codeGsLineCountBadge');
  const textarea = document.getElementById('codeGsTextarea');
  try {
    const session = (typeof getSession === 'function') ? getSession() : null;
    const token = (session && session.userToken) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';
    if (!token) {
      if (badge) badge.textContent = 'Auth Required';
      return;
    }
    const res = await fetch('/api/backend-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'getCodeGs', token })
    });
    const json = await res.json();
    if (json && json.success && json.data && json.data.code) {
      cachedCodeGsSource = json.data.code;
      if (textarea) textarea.value = cachedCodeGsSource;
      if (badge) badge.textContent = `${json.data.lineCount || cachedCodeGsSource.split('\n').length} Lines • Ready`;
    } else {
      if (badge) badge.textContent = 'Unavailable';
    }
  } catch (err) {
    console.warn('Could not load Code.gs source:', err);
    if (badge) badge.textContent = 'Error loading script';
  }
}

function handleToggleCodeGsViewer() {
  const container = document.getElementById('codeGsViewerContainer');
  const btn = document.getElementById('toggleCodeGsBtn');
  if (!container) return;
  const isHidden = container.style.display === 'none';
  container.style.display = isHidden ? 'block' : 'none';
  if (btn) btn.textContent = isHidden ? 'Hide Code' : 'Show Code';
}

async function handleCopyCodeGs() {
  if (!cachedCodeGsSource) {
    await loadCodeGsSource();
  }
  if (!cachedCodeGsSource) {
    showToast('Code.gs source not loaded yet.', 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(cachedCodeGsSource);
    showToast('Full Code.gs script copied to clipboard!', 'success');
  } catch (_) {
    const textarea = document.getElementById('codeGsTextarea');
    const container = document.getElementById('codeGsViewerContainer');
    if (container) container.style.display = 'block';
    if (textarea) {
      textarea.select();
      document.execCommand('copy');
      showToast('Full Code.gs script copied to clipboard!', 'success');
    }
  }
}

async function handleDownloadCodeGs() {
  if (!cachedCodeGsSource) {
    await loadCodeGsSource();
  }
  if (!cachedCodeGsSource) {
    showToast('Code.gs source not loaded yet.', 'error');
    return;
  }
  const blob = new Blob([cachedCodeGsSource], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Code.gs';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Downloaded Code.gs!', 'success');
}

window.handleToggleCodeGsViewer = handleToggleCodeGsViewer;
window.handleCopyCodeGs = handleCopyCodeGs;
window.handleDownloadCodeGs = handleDownloadCodeGs;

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
      if (healthPill) healthPill.innerHTML = '<span class="ui-icon-dot" style="background:#EF4444;"></span> Status Error';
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
        healthPill.innerHTML = `<span class="ui-icon-dot" style="background:#10B981;"></span> Connected (${d.health.latencyMs} ms)`;
        healthPill.style.background = 'rgba(16, 185, 129, 0.28)';
      } else {
        healthPill.innerHTML = '<span class="ui-icon-dot" style="background:#EF4444;"></span> Offline / Error';
        healthPill.style.background = 'rgba(239, 68, 68, 0.35)';
      }
    }

    renderBackendHistory(d.history || []);
  } catch (err) {
    console.error('Error loading backend config:', err);
    if (healthPill) healthPill.innerHTML = '<span class="ui-icon-dot" style="background:#EF4444;"></span> Connection Error';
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
    const rawLabel = item.label || 'Previous Backend';
    const label = escapeHtml(rawLabel);
    const switchedAt = escapeHtml(item.switchedAt || '—');
    const jsEsc = typeof escapeJsAttr === 'function'
      ? escapeJsAttr
      : (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/</g, '\\x3c').replace(/>/g, '\\x3e');
    const safeJsUrl = jsEsc(item.url || '');
    const safeJsLabel = jsEsc(rawLabel);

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
          <button type="button" class="btn btn-secondary btn-sm" onclick="restoreHistoryBackend('${safeJsUrl}', '${safeJsLabel}')" style="padding: 4px 12px; font-size: 0.8rem; display: inline-flex; align-items: center; gap: 5px;">
            ${typeof lucideIcon === 'function' ? lucideIcon('rotate-ccw', 13) : ''} Restore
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
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Testing...`;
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
          <strong class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} Connection Verified (${res.data?.latencyMs || 0} ms)</strong><br>
          <span>${escapeHtml(res.message || 'Endpoint responded cleanly.')}</span><br>
          <span style="font-size: 0.78rem; font-family: monospace;">ID: ${escapeHtml(res.data?.deploymentId || '')}</span>
        `;
      } else {
        resultBox.className = 'test-result-box err';
        resultBox.style.display = 'block';
        resultBox.innerHTML = `
          <strong class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('x-circle', 15) : ''} Connection Failed</strong><br>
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
      btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('search', 14) : ''} Test Connection`;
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
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Verifying &amp; Switching...`;
  }

  try {
    const res = await saveBackendConfigRemote(norm.url, label || 'Custom Apps Script Deployment', false);
    if (res && res.success) {
      showToast(res.message || 'Backend switched successfully!', 'success');
      document.getElementById('newBackendInput').value = '';
      document.getElementById('newBackendLabel').value = '';
      if (resultBox) {
        resultBox.className = 'test-result-box ok';
        resultBox.style.display = 'block';
        resultBox.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} Active backend switched! All requests now route to ${escapeHtml(norm.deploymentId)}</span>`;
      }
      await refreshBackendStatus();
    } else {
      showToast((res && res.message) || 'Failed to switch backend.', 'error');
      if (resultBox) {
        resultBox.className = 'test-result-box err';
        resultBox.style.display = 'block';
        resultBox.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('x-circle', 15) : ''} ${escapeHtml((res && res.message) || 'Could not switch backend.')}</span>`;
      }
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('rocket', 14) : ''} Save &amp; Switch Backend`;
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
      showToast(res.message || 'Restored default backend!', 'success');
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
    showToast('Previous backend restored successfully!', 'success');
    await refreshBackendStatus();
  } else {
    showToast((res && res.message) || 'Could not restore previous backend.', 'error');
  }
}

/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * Camera Capture Utility (camera.js)
 * ============================================================
 * Provides openCameraModal() — a promise-based full-screen
 * camera modal that captures a selfie as a base64 JPEG string.
 * ============================================================
 */

/**
 * Open a camera modal, let the user take a selfie, and return
 * the captured image as a base64-encoded JPEG string.
 *
 * Flow:
 *   1. Show live video preview (front-facing, mirrored).
 *   2. User clicks "Capture" → freeze frame shown as still image.
 *   3. User clicks "Retake" to go back, or "Confirm" to accept.
 *   4. Promise resolves with the base64 string (or null on cancel).
 *
 * @returns {Promise<string|null>} Base64 JPEG data URL, or null.
 */
async function openCameraModal(options = {}) {
  return new Promise((resolve) => {
    // ── State ────────────────────────────────────────────────
    let mediaStream = null; // active camera stream
    let resolvedLoc = null;
    let activeLocPromise = (options && options.locationPromise) || null;
    let isCancelled = false;

    // ── Helper: stop all media tracks ────────────────────────
    const stopCamera = () => {
      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());
        mediaStream = null;
      }
    };

    // ── Helper: tear down the modal DOM & stop camera ────────
    const destroyModal = (cancelGeo = false) => {
      stopCamera();
      if (cancelGeo && typeof cancelPendingLocationAcquisition === 'function') {
        cancelPendingLocationAcquisition();
      }
      if (overlay && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
    };

    // ── Build the overlay ────────────────────────────────────
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 10000;
      background: rgba(0, 0, 0, 0.6);
      display: flex; align-items: center; justify-content: center;
      animation: cameraFadeIn 0.2s ease;
    `;

    // ── Build the modal card ─────────────────────────────────
    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #FFFFFF; border-radius: 12px;
      padding: 24px; width: 90%; max-width: 480px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      position: relative; font-family: 'Inter', sans-serif;
    `;

    // ── Title bar ────────────────────────────────────────────
    const header = document.createElement('div');
    header.style.cssText = `
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 16px;
    `;

    const title = document.createElement('h3');
    title.textContent = 'Capture Photo';
    title.style.cssText = `
      margin: 0; font-size: 18px; font-weight: 600; color: #1F2937;
    `;

    // Close (X) button
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '&times;';
    closeBtn.style.cssText = `
      background: none; border: none; font-size: 28px; color: #6B7280;
      cursor: pointer; line-height: 1; padding: 0 4px;
      transition: color 0.3s ease;
    `;
    closeBtn.addEventListener('mouseenter', () => (closeBtn.style.color = '#1F2937'));
    closeBtn.addEventListener('mouseleave', () => (closeBtn.style.color = '#6B7280'));
    closeBtn.addEventListener('click', () => {
      isCancelled = true;
      destroyModal(true);
      resolve(null);
    });

    header.appendChild(title);
    header.appendChild(closeBtn);

    // ── Video preview ────────────────────────────────────────
    const video = document.createElement('video');
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.style.cssText = `
      width: 100%; border-radius: 8px; background: #000;
      transform: scaleX(-1); display: block;
    `;

    // ── Hidden canvas (for frame capture) ────────────────────
    const canvas = document.createElement('canvas');
    canvas.style.display = 'none';

    // ── Captured image preview ───────────────────────────────
    const imgPreview = document.createElement('img');
    imgPreview.style.cssText = `
      width: 100%; border-radius: 8px; display: none;
    `;

    // ── Error message area ───────────────────────────────────
    const errorMsg = document.createElement('p');
    errorMsg.style.cssText = `
      color: #EF4444; font-size: 14px; text-align: center;
      margin: 12px 0 0; display: none;
    `;

    // ── Button container ─────────────────────────────────────
    const btnContainer = document.createElement('div');
    btnContainer.style.cssText = `
      display: flex; gap: 12px; margin-top: 16px; justify-content: center;
    `;

    // Shared button style helper
    const createButton = (text, bgColor, textColor = '#FFFFFF') => {
      const btn = document.createElement('button');
      btn.textContent = text;
      btn.style.cssText = `
        padding: 12px 28px; border: none; border-radius: 8px;
        font-size: 15px; font-weight: 600; cursor: pointer;
        font-family: 'Inter', sans-serif;
        background: ${bgColor}; color: ${textColor};
        transition: all 0.3s ease;
      `;
      return btn;
    };

    // "Capture" button (shown during live preview)
    const captureBtn = createButton('📸  Capture', '#7C3AED');
    captureBtn.style.width = '100%';

    // "Retake" button (shown after capture)
    const retakeBtn = createButton('Retake', '#6B7280');
    retakeBtn.style.display = 'none';

    // "Confirm" button (shown after capture)
    const confirmBtn = createButton('Confirm', '#10B981');
    confirmBtn.style.display = 'none';

    // ── Button hover effects ─────────────────────────────────
    captureBtn.addEventListener('mouseenter', () => (captureBtn.style.background = '#6D28D9'));
    captureBtn.addEventListener('mouseleave', () => (captureBtn.style.background = '#7C3AED'));
    retakeBtn.addEventListener('mouseenter', () => (retakeBtn.style.background = '#4B5563'));
    retakeBtn.addEventListener('mouseleave', () => (retakeBtn.style.background = '#6B7280'));
    confirmBtn.addEventListener('mouseenter', () => (confirmBtn.style.background = '#059669'));
    confirmBtn.addEventListener('mouseleave', () => (confirmBtn.style.background = '#10B981'));

    // ── Capture action ───────────────────────────────────────
    let capturedBase64 = null;

    captureBtn.addEventListener('click', () => {
      // Resize captured selfie to max 480px width for fast Drive upload (~25KB vs 300KB)
      const rawW = video.videoWidth || 640;
      const rawH = video.videoHeight || 480;
      const maxW = 480;
      const scale = rawW > maxW ? (maxW / rawW) : 1;
      canvas.width = Math.round(rawW * scale);
      canvas.height = Math.round(rawH * scale);
      const ctx = canvas.getContext('2d');

      // Mirror the capture to match the mirrored preview
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Convert to compact base64 JPEG
      capturedBase64 = canvas.toDataURL('image/jpeg', 0.72);

      // Show still image, hide video
      imgPreview.src = capturedBase64;
      imgPreview.style.display = 'block';
      video.style.display = 'none';

      // Swap buttons
      captureBtn.style.display = 'none';
      retakeBtn.style.display = 'inline-block';
      confirmBtn.style.display = 'inline-block';
    });

    // ── Retake action ────────────────────────────────────────
    retakeBtn.addEventListener('click', () => {
      capturedBase64 = null;
      imgPreview.style.display = 'none';
      video.style.display = 'block';

      captureBtn.style.display = 'block';
      captureBtn.style.width = '100%';
      retakeBtn.style.display = 'none';
      confirmBtn.style.display = 'none';
    });

    // ── Confirm action ───────────────────────────────────────
    confirmBtn.addEventListener('click', async () => {
      if (!capturedBase64) return;
      errorMsg.style.display = 'none';

      // Wait at most 2 seconds for active location capture to finish if still in progress
      if (activeLocPromise && typeof activeLocPromise.then === 'function' && !resolvedLoc) {
        confirmBtn.disabled = true;
        const origLabel = confirmBtn.textContent;
        confirmBtn.textContent = '⏳ Locating...';
        try {
          const waitedLoc = await Promise.race([
            activeLocPromise,
            new Promise((r) => setTimeout(() => r(null), 2000))
          ]);
          if (!resolvedLoc && waitedLoc) {
            resolvedLoc = waitedLoc;
          }
        } catch (_) {}
        confirmBtn.disabled = false;
        confirmBtn.textContent = origLabel;
      }

      if (isCancelled) return;

      if (options && typeof options.onLocationSelected === 'function' && resolvedLoc) {
        options.onLocationSelected(resolvedLoc);
      }
      destroyModal(false);
      resolve(capturedBase64);
    });

    // ── Live Location Status Strip (Phase 3 & 5) ──
    const locBar = document.createElement('div');
    locBar.style.cssText = `
      margin-top: 10px; padding: 10px 12px; border-radius: 8px;
      font-size: 12.5px; line-height: 1.45; display: none;
      background: #F3F4F6; border: 1px solid #E5E7EB; color: #374151;
    `;

    let renderLocState = null;

    if (options && typeof options.bindProgress === 'function') {
      options.bindProgress((prog) => {
        if (!prog || resolvedLoc) return;
        locBar.style.display = 'block';
        locBar.style.background = '#EEF2FF';
        locBar.style.borderColor = '#C7D2FE';
        locBar.style.color = '#3730A3';
        const acc = Number.isFinite(prog.accuracy) ? `±${Math.round(prog.accuracy)}m` : '--';
        locBar.innerHTML = `⏳ <strong>Locating...</strong> current ${acc} (max 2s)`;
      });
    }

    const bindLocPromise = (p) => {
      if (!p || typeof p.then !== 'function') return;
      activeLocPromise = p;
      resolvedLoc = null;
      locBar.style.display = 'block';
      locBar.style.background = '#EEF2FF';
      locBar.style.borderColor = '#C7D2FE';
      locBar.style.color = '#3730A3';
      locBar.innerHTML = '⏳ <strong>Locating...</strong> Racing cached warm-up, Wi-Fi/GPS &amp; Office IP (max 2s)...';

      renderLocState = (loc) => {
        if (isCancelled) return;
        resolvedLoc = loc;
        if (options && typeof options.onLocationSelected === 'function' && loc) {
          options.onLocationSelected(loc);
        }

        const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const safeAddr = esc((loc && loc.address) || '');
        const hasCoords = loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng));
        const osmUrl = (typeof getLocationLink === 'function' && hasCoords)
          ? getLocationLink(loc.lat, loc.lng)
          : (hasCoords ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(loc.lat)}&mlon=${encodeURIComponent(loc.lng)}#map=17/${encodeURIComponent(loc.lat)}/${encodeURIComponent(loc.lng)}` : null);
        const mapLink = osmUrl
          ? ` <a href="${osmUrl}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline;font-weight:600;margin-left:4px;">OpenStreetMap ↗</a>`
          : '';
        const accText = (loc && Number.isFinite(Number(loc.accuracy))) ? ` (±${Math.round(Number(loc.accuracy))}m)` : '';
        const statusLabel = (typeof derivePhase5StatusLabel === 'function')
          ? derivePhase5StatusLabel(loc || {})
          : ((loc && loc.statusLabel) || (hasCoords ? 'APPROXIMATE' : 'NO_LOCATION'));
        const sourceTag = (loc && loc.source) ? ` • source: ${esc(loc.source)}` : '';

        if (statusLabel === 'IN_OFFICE') {
          locBar.style.background = '#ECFDF5';
          locBar.style.borderColor = '#A7F3D0';
          locBar.style.color = '#065F46';
          const branchInfo = (loc && loc.branchName) ? ` (${esc(loc.branchName)})` : ' (network verified)';
          locBar.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <span><strong>✅ IN_OFFICE${branchInfo}${accText}</strong> <span style="font-size:11px;opacity:0.85;">[${esc(statusLabel)}${sourceTag}]</span>${mapLink}</span>
              <button type="button" id="camLocRetryBtn" style="background:#fff;border:1px solid #10B981;color:#065F46;padding:2px 8px;border-radius:5px;font-size:11px;font-weight:600;cursor:pointer;">🔄 Refresh</button>
            </div>
            <div style="margin-top:3px;">${safeAddr || (hasCoords ? (loc.lat + ', ' + loc.lng) : 'Office network verified')}</div>
          `;
        } else {
          const isNoLoc = statusLabel === 'NO_LOCATION';
          locBar.style.background = isNoLoc ? '#FEF2F2' : '#FFFBEB';
          locBar.style.borderColor = isNoLoc ? '#FECACA' : '#FDE68A';
          locBar.style.color = isNoLoc ? '#991B1B' : '#92400E';

          const badgeLabel = statusLabel === 'APPROXIMATE'
            ? `📍 APPROXIMATE${accText}`
            : (statusLabel === 'OUTSIDE_OFFICE_REVIEW'
                ? `⚠️ OUTSIDE_OFFICE_REVIEW${accText} (needs admin review)`
                : `⚠️ NO_LOCATION (${esc((loc && loc.errorMessage) || 'Check-in still allowed — flagged for admin review')})`);
          const detailText = (loc && loc.errorMessage)
            ? esc(loc.errorMessage)
            : 'Check-in is never blocked by location failure; server will verify Office IP on submit.';
          const borderBtn = isNoLoc ? '#DC2626' : '#D97706';
          const textBtn = isNoLoc ? '#991B1B' : '#92400E';

          locBar.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <span><strong>${badgeLabel}</strong> <span style="font-size:11px;opacity:0.85;">[${esc(statusLabel)}${sourceTag}]</span>${mapLink}</span>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                <button type="button" id="camLocRetryBtn" style="background:#fff;border:1px solid ${borderBtn};color:${textBtn};padding:2px 8px;border-radius:5px;font-size:11.5px;font-weight:600;cursor:pointer;">🔄 Retry (2s)</button>
                <button type="button" id="camPickLocBtn" style="background:#fff;border:1px solid ${borderBtn};color:${textBtn};padding:2px 8px;border-radius:5px;font-size:11.5px;font-weight:600;cursor:pointer;">📍 Manual Place</button>
              </div>
            </div>
            <div style="margin-top:4px;">${safeAddr ? `<div>${safeAddr}</div>` : ''}<div style="font-size:11.5px;opacity:0.9;">${detailText}</div></div>
            <div id="camSearchBox" style="display:${isNoLoc ? 'block' : 'none'};margin-top:6px;">
              <div style="display:flex;gap:4px;">
                <input type="text" id="camLocQuery" placeholder="Search your office, street, or city..." style="flex:1;padding:5px 8px;border:1px solid #D97706;border-radius:6px;font-size:12px;">
                <button type="button" id="camLocGoBtn" style="background:#D97706;color:#fff;border:none;padding:5px 10px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">Find</button>
              </div>
              <div id="camLocResults" style="margin-top:4px;max-height:110px;overflow-y:auto;"></div>
            </div>
          `;
        }

        const retryBtn = locBar.querySelector('#camLocRetryBtn');
        if (retryBtn) {
          retryBtn.onclick = () => {
            errorMsg.style.display = 'none';
            const nextPromise = (options && typeof options.onRetryLocation === 'function')
              ? options.onRetryLocation()
              : (typeof getCurrentLocation === 'function' ? getCurrentLocation({ forceFresh: true }) : null);
            if (nextPromise) bindLocPromise(nextPromise);
          };
        }

        const pickBtn = locBar.querySelector('#camPickLocBtn');
        const searchBox = locBar.querySelector('#camSearchBox');
        const qInput = locBar.querySelector('#camLocQuery');
        const goBtn = locBar.querySelector('#camLocGoBtn');
        const resDiv = locBar.querySelector('#camLocResults');
        if (pickBtn && searchBox) {
          pickBtn.onclick = () => {
            searchBox.style.display = searchBox.style.display === 'none' ? 'block' : 'none';
            if (qInput) qInput.focus();
          };
        }
        if (goBtn && qInput && resDiv) {
          const doSearch = async () => {
            const q = qInput.value.trim();
            if (!q) return;
            resDiv.innerHTML = '<div style="font-size:11px;color:#6B7280;">Searching...</div>';
            try {
              let items = [];
              try {
                const r = await fetch(`/api/place-search?q=${encodeURIComponent(q)}`);
                const j = await r.json();
                items = (j && j.data) || [];
              } catch (_) {}
              if (!items.length) {
                const pRes = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`);
                if (pRes && pRes.ok) {
                  const pData = await pRes.json();
                  items = ((pData && pData.features) || []).map(f => {
                    const p = f.properties || {};
                    const coords = (f.geometry && f.geometry.coordinates) || [];
                    const label = [p.name, p.street, p.city || p.locality || p.district, p.state, p.country].filter(Boolean).join(', ');
                    return { address: label, lat: Number(coords[1]), lng: Number(coords[0]) };
                  }).filter(x => x.address && Number.isFinite(x.lat) && Number.isFinite(x.lng));
                }
              }
              if (!items.length) {
                resDiv.innerHTML = '<div style="font-size:11px;color:#991B1B;">No matching places found.</div>';
                return;
              }
              resDiv.innerHTML = '';
              items.forEach(item => {
                const opt = document.createElement('button');
                opt.type = 'button';
                opt.textContent = '📌 ' + item.address;
                opt.style.cssText = 'display:block;width:100%;text-align:left;background:#fff;border:1px solid #E5E7EB;padding:5px 8px;margin-top:3px;border-radius:5px;font-size:11.5px;cursor:pointer;color:#1F2937;';
                opt.onclick = () => {
                  const manualLoc = (typeof createManualSelectedLocation === 'function')
                    ? createManualSelectedLocation(item)
                    : {
                        lat: item.lat,
                        lng: item.lng,
                        accuracy: null,
                        address: item.address,
                        classification: 'USER_SELECTED',
                        statusLabel: 'OUTSIDE_OFFICE_REVIEW',
                        verified: false,
                        isEstimated: true,
                        source: 'user_selected',
                        gpsTimestamp: new Date().toISOString()
                      };
                  if (manualLoc) renderLocState(manualLoc);
                };
                resDiv.appendChild(opt);
              });
            } catch (_) {
              resDiv.innerHTML = '<div style="font-size:11px;color:#991B1B;">Search failed.</div>';
            }
          };
          goBtn.onclick = doSearch;
          qInput.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); doSearch(); } };
        }
      };

      p.then((loc) => {
        if (activeLocPromise === p) {
          renderLocState(loc);
        }
      }).catch(() => {
        if (activeLocPromise === p) {
          renderLocState({
            lat: null, lng: null, accuracy: null, address: 'NO_LOCATION (Location acquisition failed)',
            classification: 'LOCATION_UNAVAILABLE', statusLabel: 'NO_LOCATION', verified: false, isEstimated: true,
            errorCode: 'LOCATION_ERROR', errorMessage: 'Location acquisition failed. Click Retry (2s) or confirm selfie directly.'
          });
        }
      });
    };
    if (options && options.locationPromise) {
      bindLocPromise(options.locationPromise);
    }

    // ── Assemble the DOM tree ────────────────────────────────
    btnContainer.appendChild(captureBtn);
    btnContainer.appendChild(retakeBtn);
    btnContainer.appendChild(confirmBtn);

    modal.appendChild(header);
    modal.appendChild(video);
    modal.appendChild(imgPreview);
    modal.appendChild(canvas);
    modal.appendChild(errorMsg);
    modal.appendChild(locBar);
    modal.appendChild(btnContainer);
    overlay.appendChild(modal);

    // Click on overlay backdrop to cancel
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        isCancelled = true;
        destroyModal(true);
        resolve(null);
      }
    });

    // Append to body
    document.body.appendChild(overlay);

    // ── Inject fade-in keyframes (once) ──────────────────────
    if (!document.getElementById('camera-modal-styles')) {
      const style = document.createElement('style');
      style.id = 'camera-modal-styles';
      style.textContent = `
        @keyframes cameraFadeIn {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
      `;
      document.head.appendChild(style);
    }

    // ── Start the camera ─────────────────────────────────────
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((stream) => {
        mediaStream = stream;
        video.srcObject = stream;
      })
      .catch((err) => {
        console.error('[Camera] Access error:', err);

        // Show a friendly error inside the modal
        let message = 'Unable to access the camera.';
        if (err.name === 'NotAllowedError') {
          message = 'Camera permission was denied. Please allow camera access and try again.';
        } else if (err.name === 'NotFoundError') {
          message = 'No camera found on this device.';
        } else if (err.name === 'NotReadableError') {
          message = 'Camera is in use by another application.';
        }

        video.style.display = 'none';
        captureBtn.style.display = 'none';
        errorMsg.textContent = message;
        errorMsg.style.display = 'block';
      });
  });
}

/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * Camera Capture & Native Browser Geolocation Modal (camera.js)
 * ============================================================
 * - Displays "Fetching location..." while waiting for
 *   navigator.geolocation.getCurrentPosition({
 *     enableHighAccuracy: true,
 *     timeout: 10000,
 *     maximumAge: 0
 *   }).
 * - Displays Latitude, Longitude, Accuracy in meters, and
 *   Location timestamp once fetched.
 * - If location permission is denied, location is unavailable,
 *   or the request times out, displays a clear error message
 *   and allows the employee to retry.
 * - Does not allow submitting attendance without actual browser
 *   geolocation coordinates and never substitutes an IP or
 *   manual/simulated location.
 * ============================================================
 */

async function openCameraModal(options = {}) {
  return new Promise((resolve) => {
    let mediaStream = null;
    let resolvedLoc = null;
    let isFetchingLocation = false;
    let activeLocPromise = (options && options.locationPromise) || null;
    let isCancelled = false;

    const stopCamera = () => {
      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());
        mediaStream = null;
      }
    };

    const destroyModal = (cancelGeo = false) => {
      stopCamera();
      if (cancelGeo && typeof cancelPendingLocationAcquisition === 'function') {
        cancelPendingLocationAcquisition();
      }
      if (overlay && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
    };

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 10000;
      background: rgba(0, 0, 0, 0.6);
      display: flex; align-items: center; justify-content: center;
      animation: cameraFadeIn 0.2s ease;
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #FFFFFF; border-radius: 12px;
      padding: 24px; width: 90%; max-width: 480px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      position: relative; font-family: 'Inter', sans-serif;
    `;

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

    const video = document.createElement('video');
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.style.cssText = `
      width: 100%; border-radius: 8px; background: #000;
      transform: scaleX(-1); display: block;
    `;

    const canvas = document.createElement('canvas');
    canvas.style.display = 'none';

    const imgPreview = document.createElement('img');
    imgPreview.style.cssText = `
      width: 100%; border-radius: 8px; display: none;
    `;

    const errorMsg = document.createElement('p');
    errorMsg.id = 'cameraModalErrorMsg';
    errorMsg.style.cssText = `
      color: #DC2626; font-size: 13.5px; font-weight: 600; text-align: center;
      margin: 12px 0 0; display: none; background: #FEF2F2; border: 1px solid #FECACA;
      padding: 8px 12px; border-radius: 8px;
    `;

    const btnContainer = document.createElement('div');
    btnContainer.style.cssText = `
      display: flex; gap: 12px; margin-top: 16px; justify-content: center;
    `;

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

    const captureBtn = createButton('Capture', '#7C3AED');
    captureBtn.innerHTML = `<span class="ui-icon-inline" style="justify-content:center;">${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Capture</span>`;
    captureBtn.style.width = '100%';

    const retakeBtn = createButton('Retake', '#6B7280');
    retakeBtn.style.display = 'none';

    const confirmBtn = createButton('Confirm', '#10B981');
    confirmBtn.style.display = 'none';

    captureBtn.addEventListener('mouseenter', () => (captureBtn.style.background = '#6D28D9'));
    captureBtn.addEventListener('mouseleave', () => (captureBtn.style.background = '#7C3AED'));
    retakeBtn.addEventListener('mouseenter', () => (retakeBtn.style.background = '#4B5563'));
    retakeBtn.addEventListener('mouseleave', () => (retakeBtn.style.background = '#6B7280'));
    confirmBtn.addEventListener('mouseenter', () => (confirmBtn.style.background = '#059669'));
    confirmBtn.addEventListener('mouseleave', () => (confirmBtn.style.background = '#10B981'));

    let capturedBase64 = null;

    captureBtn.addEventListener('click', () => {
      const rawW = video.videoWidth || 640;
      const rawH = video.videoHeight || 480;
      const maxW = 480;
      const scale = rawW > maxW ? (maxW / rawW) : 1;
      canvas.width = Math.round(rawW * scale);
      canvas.height = Math.round(rawH * scale);
      const ctx = canvas.getContext('2d');

      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      capturedBase64 = canvas.toDataURL('image/jpeg', 0.72);

      imgPreview.src = capturedBase64;
      imgPreview.style.display = 'block';
      video.style.display = 'none';

      captureBtn.style.display = 'none';
      retakeBtn.style.display = 'inline-block';
      confirmBtn.style.display = 'inline-block';
    });

    retakeBtn.addEventListener('click', () => {
      capturedBase64 = null;
      imgPreview.style.display = 'none';
      video.style.display = 'block';

      captureBtn.style.display = 'block';
      captureBtn.style.width = '100%';
      retakeBtn.style.display = 'none';
      confirmBtn.style.display = 'none';
    });

    const isValidResolvedLoc = (loc) => {
      return Boolean(
        loc &&
        loc.ok !== false &&
        loc.lat !== null &&
        loc.lng !== null &&
        Number.isFinite(Number(loc.lat)) &&
        Number.isFinite(Number(loc.lng)) &&
        !(Math.abs(Number(loc.lat)) < 1e-6 && Math.abs(Number(loc.lng)) < 1e-6)
      );
    };

    confirmBtn.addEventListener('click', async () => {
      if (!capturedBase64) return;
      errorMsg.style.display = 'none';

      if (isFetchingLocation && activeLocPromise && typeof activeLocPromise.then === 'function') {
        confirmBtn.disabled = true;
        const origHtml = confirmBtn.innerHTML;
        confirmBtn.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Processing...</span>`;
        try {
          const waitedLoc = await activeLocPromise;
          if (waitedLoc) {
            resolvedLoc = waitedLoc;
          }
        } catch (_) {}
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = origHtml;
      }

      if (isCancelled) return;

      if (!isValidResolvedLoc(resolvedLoc)) {
        const retryPromise = (options && typeof options.onRetryLocation === 'function')
          ? options.onRetryLocation()
          : (typeof getCurrentLocation === 'function' ? getCurrentLocation() : null);

        if (retryPromise && typeof retryPromise.then === 'function') {
          confirmBtn.disabled = true;
          const origHtml = confirmBtn.innerHTML;
          confirmBtn.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Processing...</span>`;
          try {
            bindLocPromise(retryPromise);
            const retriedLoc = await retryPromise;
            if (retriedLoc) {
              resolvedLoc = retriedLoc;
            }
          } catch (_) {}
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = origHtml;
        }
      }

      if (isCancelled) return;

      if (!isValidResolvedLoc(resolvedLoc)) {
        const failReason =
          (resolvedLoc && resolvedLoc.errorMessage) ||
          'Unable to verify your location. Please allow location access and click Confirm again.';
        errorMsg.textContent = failReason;
        errorMsg.style.display = 'block';
        return;
      }

      if (options && typeof options.onLocationSelected === 'function') {
        options.onLocationSelected(resolvedLoc);
      }
      destroyModal(false);
      resolve(capturedBase64);
    });

    // ── Silent Background Browser Geolocation Resolution ──
    const bindLocPromise = (p) => {
      if (!p || typeof p.then !== 'function') return;
      activeLocPromise = p;
      resolvedLoc = null;
      isFetchingLocation = true;
      errorMsg.style.display = 'none';

      const handleLocState = (loc) => {
        if (isCancelled) return;
        isFetchingLocation = false;
        resolvedLoc = loc;

        if (options && typeof options.onLocationSelected === 'function' && isValidResolvedLoc(loc)) {
          options.onLocationSelected(loc);
        }
      };

      p.then((loc) => {
        if (activeLocPromise === p) {
          handleLocState(loc);
        }
      }).catch((err) => {
        if (activeLocPromise === p) {
          handleLocState({
            ok: false,
            lat: null,
            lng: null,
            accuracy: null,
            timestamp: null,
            errorCode: 'LOCATION_ERROR',
            errorMessage: (err && err.message) || 'Location request failed. Please allow location access and try again.'
          });
        }
      });
    };

    if (options && options.locationPromise) {
      bindLocPromise(options.locationPromise);
    }

    btnContainer.appendChild(captureBtn);
    btnContainer.appendChild(retakeBtn);
    btnContainer.appendChild(confirmBtn);

    modal.appendChild(header);
    modal.appendChild(video);
    modal.appendChild(imgPreview);
    modal.appendChild(canvas);
    modal.appendChild(errorMsg);
    modal.appendChild(btnContainer);
    overlay.appendChild(modal);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        isCancelled = true;
        destroyModal(true);
        resolve(null);
      }
    });

    document.body.appendChild(overlay);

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

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((stream) => {
        mediaStream = stream;
        video.srcObject = stream;
      })
      .catch((err) => {
        console.error('[Camera] Access error:', err);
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

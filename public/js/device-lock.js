/**
 * ============================================================
 * Techythrone Academy — Device Restriction Gate
 * Enforces Desktop & Laptop Access Only (Blocks Mobile & Tablets)
 * ============================================================
 */
(function() {
  function isMobileDevice() {
    const ua = navigator.userAgent || navigator.vendor || window.opera || '';

    // 1. Explicit Mobile / Tablet User-Agent Regex
    const mobileUARegex = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|mobile|CriOS|FxiOS|Windows Phone/i;
    if (mobileUARegex.test(ua)) {
      return true;
    }

    // 2. Modern Client Hints (Chromium Mobile on Android / iOS)
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
      if (navigator.userAgentData.mobile) {
        return true;
      }
    }

    // 3. iPadOS Detection (iPads on iOS 13+ report 'Macintosh' but have touch screen)
    const isIPadOS = (navigator.platform === 'MacIntel' || ua.includes('Macintosh')) && navigator.maxTouchPoints > 1;
    if (isIPadOS) {
      return true;
    }

    // 4. Android Tablets (which might contain 'Android' without 'Mobile')
    if (/Android/i.test(ua)) {
      return true;
    }

    // 5. Handheld device screen & pointer heuristics (coarse pointer touch devices under 900px width)
    if (window.matchMedia) {
      const isCoarseTouchSmall = window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches;
      const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
      if (isCoarseTouchSmall && !hasFinePointer) {
        return true;
      }
    }

    // Device is a Laptop or Desktop PC
    return false;
  }

  function showDeviceLockScreen() {
    window.__DEVICE_BLOCKED__ = true;

    const css = `
      #device-block-overlay {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        background: radial-gradient(circle at 50% 20%, #1e1035 0%, #0d0718 100%) !important;
        z-index: 2147483647 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        padding: 1.5rem !important;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        color: #f1f5f9 !important;
        box-sizing: border-box !important;
        overflow-y: auto !important;
        text-align: center !important;
      }
      #device-block-card {
        background: rgba(30, 20, 50, 0.75) !important;
        border: 1px solid rgba(139, 92, 246, 0.35) !important;
        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 40px rgba(124, 58, 237, 0.2) !important;
        backdrop-filter: blur(20px) !important;
        -webkit-backdrop-filter: blur(20px) !important;
        border-radius: 24px !important;
        max-width: 480px !important;
        width: 100% !important;
        padding: 2.5rem 2rem !important;
        box-sizing: border-box !important;
        animation: deviceLockFadeIn 0.4s ease-out !important;
      }
      @keyframes deviceLockFadeIn {
        from { opacity: 0; transform: scale(0.95) translateY(10px); }
        to { opacity: 1; transform: scale(1) translateY(0); }
      }
      .device-lock-badge {
        display: inline-flex !important;
        align-items: center !important;
        gap: 0.5rem !important;
        background: rgba(239, 68, 68, 0.15) !important;
        border: 1px solid rgba(239, 68, 68, 0.3) !important;
        color: #f87171 !important;
        font-size: 0.8rem !important;
        font-weight: 700 !important;
        text-transform: uppercase !important;
        letter-spacing: 0.08em !important;
        padding: 0.35rem 0.85rem !important;
        border-radius: 9999px !important;
        margin-bottom: 1.5rem !important;
      }
      .device-lock-badge::before {
        content: '' !important;
        width: 8px !important;
        height: 8px !important;
        background: #ef4444 !important;
        border-radius: 50% !important;
        display: inline-block !important;
        box-shadow: 0 0 8px #ef4444 !important;
      }
      .device-lock-icons {
        display: flex !important;
        justify-content: center !important;
        align-items: center !important;
        gap: 1.25rem !important;
        margin-bottom: 1.5rem !important;
      }
      .device-lock-icon-box {
        width: 72px !important;
        height: 72px !important;
        border-radius: 18px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        position: relative !important;
      }
      .device-lock-icon-box.allowed {
        background: rgba(16, 185, 129, 0.12) !important;
        border: 1px solid rgba(16, 185, 129, 0.3) !important;
        color: #34d399 !important;
      }
      .device-lock-icon-box.blocked {
        background: rgba(239, 68, 68, 0.12) !important;
        border: 1px solid rgba(239, 68, 68, 0.3) !important;
        color: #f87171 !important;
      }
      .device-lock-subbadge {
        position: absolute !important;
        bottom: -6px !important;
        right: -6px !important;
        width: 24px !important;
        height: 24px !important;
        border-radius: 50% !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 12px !important;
        font-weight: 800 !important;
      }
      .device-lock-subbadge.check {
        background: #10b981 !important;
        color: #ffffff !important;
      }
      .device-lock-subbadge.cross {
        background: #ef4444 !important;
        color: #ffffff !important;
      }
      .device-lock-title {
        font-size: 1.45rem !important;
        font-weight: 800 !important;
        color: #ffffff !important;
        margin: 0 0 0.75rem 0 !important;
        line-height: 1.3 !important;
      }
      .device-lock-desc {
        font-size: 0.95rem !important;
        color: #94a3b8 !important;
        line-height: 1.6 !important;
        margin: 0 0 1.5rem 0 !important;
      }
      .device-lock-box {
        background: rgba(15, 10, 30, 0.6) !important;
        border: 1px solid rgba(139, 92, 246, 0.2) !important;
        border-radius: 14px !important;
        padding: 1rem 1.25rem !important;
        margin-bottom: 1.5rem !important;
        text-align: left !important;
      }
      .device-lock-box-title {
        font-size: 0.8rem !important;
        font-weight: 700 !important;
        color: #a78bfa !important;
        text-transform: uppercase !important;
        letter-spacing: 0.05em !important;
        margin-bottom: 0.5rem !important;
        display: flex !important;
        align-items: center !important;
        gap: 0.4rem !important;
      }
      .device-lock-item {
        font-size: 0.85rem !important;
        color: #cbd5e1 !important;
        margin: 0.35rem 0 !important;
        display: flex !important;
        align-items: center !important;
        gap: 0.5rem !important;
      }
      .device-lock-item span.green { color: #34d399 !important; font-weight: 600; }
      .device-lock-item span.red { color: #f87171 !important; font-weight: 600; }
      .device-lock-footer {
        font-size: 0.8rem !important;
        color: #64748b !important;
        margin: 0 !important;
      }
    `;

    function renderBlock() {
      if (document.getElementById('device-block-overlay')) return;

      if (document.body) {
        document.body.innerHTML = '';
        document.body.style.overflow = 'hidden';
        document.body.style.margin = '0';
        document.body.style.background = '#0d0718';
      }

      const style = document.createElement('style');
      style.textContent = css;
      document.head.appendChild(style);

      const overlay = document.createElement('div');
      overlay.id = 'device-block-overlay';
      overlay.innerHTML = `
        <div id="device-block-card">
          <div class="device-lock-badge">Mobile Access Prohibited</div>
          
          <div class="device-lock-icons">
            <div class="device-lock-icon-box allowed" title="Allowed: Laptop & PC">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                <line x1="2" y1="20" x2="22" y2="20"></line>
              </svg>
              <div class="device-lock-subbadge check">✓</div>
            </div>

            <div style="color: #64748b; font-size: 1.5rem; font-weight: 300;">/</div>

            <div class="device-lock-icon-box blocked" title="Blocked: Mobile & Tablets">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect>
                <line x1="12" y1="18" x2="12.01" y2="18"></line>
              </svg>
              <div class="device-lock-subbadge cross">✕</div>
            </div>
          </div>

          <h2 class="device-lock-title">Laptop or PC Access Only</h2>
          <p class="device-lock-desc">
            This attendance portal is strictly restricted to <strong>Desktop and Laptop computers</strong>. Access via smartphones, tablets, or handheld devices is disabled.
          </p>

          <div class="device-lock-box">
            <div class="device-lock-box-title">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
              Allowed Device Categories:
            </div>
            <div class="device-lock-item">
              <span class="green">✔ Allowed:</span> Windows, macOS, Linux, Chromebook Laptops & PCs
            </div>
            <div class="device-lock-item">
              <span class="red">✖ Blocked:</span> Android Phones, iPhones, iPads, Tablets
            </div>
          </div>

          <p class="device-lock-footer">
            Techythrone Academy Cybersecurity Policy • Device Restriction
          </p>
        </div>
      `;

      if (document.body) {
        document.body.appendChild(overlay);
      } else {
        document.addEventListener('DOMContentLoaded', () => {
          document.body.innerHTML = '';
          document.body.appendChild(overlay);
        });
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderBlock);
    } else {
      renderBlock();
    }
  }

  // Initial check
  if (isMobileDevice()) {
    showDeviceLockScreen();
  }

  // Re-check on viewport changes
  window.addEventListener('resize', function() {
    if (isMobileDevice() && !document.getElementById('device-block-overlay')) {
      showDeviceLockScreen();
    }
  });
})();

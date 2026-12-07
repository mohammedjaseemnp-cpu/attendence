/**
 * ============================================================
 * Techythrone Academy — Cross-Device Compatibility Shim
 * Mobile phones, tablets, laptops, and desktops are all permitted.
 * ============================================================
 */
(function() {
  if (typeof window !== 'undefined') {
    window.__DEVICE_BLOCKED__ = false;
  }

  function cleanupLegacyOverlay() {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById('device-block-overlay');
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    const style = document.getElementById('device-lock-styles');
    if (style && style.parentNode) {
      style.parentNode.removeChild(style);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', cleanupLegacyOverlay);
    } else {
      cleanupLegacyOverlay();
    }
  }
})();

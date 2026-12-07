'use client';

import { useEffect, useRef } from 'react';

interface ScriptRunnerProps {
  scripts: string[];
  onReady: () => void;
}

const scriptLoadPromises = new Map<string, Promise<void>>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tryLoadViaScriptTag(src: string, cacheBust?: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(
      `script[data-legacy-src="${src}"]`
    ) as HTMLScriptElement | null;

    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      if (existing.dataset.loading === 'true') {
        existing.addEventListener(
          'load',
          () => {
            resolve();
          },
          { once: true }
        );
        existing.addEventListener(
          'error',
          () => {
            reject(new Error(`Failed to load ${src}`));
          },
          { once: true }
        );
        return;
      }
      // Stale/failed script tag from an earlier attempt — remove it before retrying
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = cacheBust ? `${src}${src.includes('?') ? '&' : '?'}retry=${cacheBust}` : src;
    script.async = false;
    script.dataset.legacySrc = src;
    script.dataset.loading = 'true';

    script.onload = () => {
      delete script.dataset.loading;
      script.dataset.loaded = 'true';
      resolve();
    };

    script.onerror = () => {
      delete script.dataset.loading;
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };

    document.body.appendChild(script);
  });
}

async function tryLoadViaFetch(src: string): Promise<void> {
  const res = await fetch(src, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${src}`);
  }
  const code = await res.text();
  const stale = document.querySelector(`script[data-legacy-src="${src}"]`);
  if (stale) stale.remove();

  const script = document.createElement('script');
  script.dataset.legacySrc = src;
  script.dataset.loaded = 'true';
  script.textContent = code;
  document.body.appendChild(script);
}

export function loadSingleScript(src: string): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.resolve();
  }

  const existing = document.querySelector(
    `script[data-legacy-src="${src}"]`
  ) as HTMLScriptElement | null;

  if (existing && existing.dataset.loaded === 'true') {
    const resolved = Promise.resolve();
    scriptLoadPromises.set(src, resolved);
    return resolved;
  }

  const cachedPromise = scriptLoadPromises.get(src);
  if (cachedPromise) {
    return cachedPromise;
  }

  const promise = (async () => {
    const backoffs = [0, 250, 600, 1200];
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < backoffs.length; attempt++) {
      if (backoffs[attempt] > 0) {
        await delay(backoffs[attempt]);
      }
      try {
        if (attempt === 0) {
          await tryLoadViaScriptTag(src);
        } else {
          try {
            await tryLoadViaFetch(src);
          } catch {
            await tryLoadViaScriptTag(src, Date.now() + attempt);
          }
        }
        return;
      } catch (err) {
        lastErr = err;
      }
    }

    scriptLoadPromises.delete(src);
    throw lastErr || new Error(`Failed to load ${src}`);
  })();

  scriptLoadPromises.set(src, promise);
  return promise;
}

export async function ensureScriptsLoaded(scripts: string[]): Promise<void> {
  await loadSingleScript('/js/lucide-icons.js');
  for (const src of scripts) {
    if (src === '/js/lucide-icons.js') continue;
    await loadSingleScript(src);
  }
}

export default function ScriptRunner({ scripts, onReady }: ScriptRunnerProps) {
  const completedRef = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    if (completedRef.current) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const runLoad = async () => {
      try {
        await ensureScriptsLoaded(scripts);
        if (!cancelled && !completedRef.current) {
          completedRef.current = true;
          requestAnimationFrame(() => {
            if (!cancelled) {
              onReadyRef.current();
            }
          });
        }
      } catch {
        if (!cancelled && !completedRef.current) {
          retryTimer = setTimeout(() => {
            if (!cancelled && !completedRef.current) {
              runLoad();
            }
          }, 1500);
        }
      }
    };

    runLoad();

    return () => {
      cancelled = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
    };
  }, [scripts]);

  return null;
}

'use client';

import { useEffect, useRef } from 'react';

interface ScriptRunnerProps {
  scripts: string[];
  onReady: () => void;
}

const scriptLoadPromises = new Map<string, Promise<void>>();

export function loadSingleScript(src: string): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.resolve();
  }

  const cachedPromise = scriptLoadPromises.get(src);
  if (cachedPromise) {
    return cachedPromise;
  }

  const existing = document.querySelector(
    `script[data-legacy-src="${src}"]`
  ) as HTMLScriptElement | null;

  if (existing && existing.dataset.loaded === 'true') {
    const resolved = Promise.resolve();
    scriptLoadPromises.set(src, resolved);
    return resolved;
  }

  const promise = new Promise<void>((resolve, reject) => {
    if (existing) {
      existing.addEventListener(
        'load',
        () => {
          existing.dataset.loaded = 'true';
          resolve();
        },
        { once: true }
      );
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromises.delete(src);
          reject(new Error(`Failed to load ${src}`));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.legacySrc = src;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => {
      scriptLoadPromises.delete(src);
      reject(new Error(`Failed to load ${src}`));
    };
    document.body.appendChild(script);
  });

  scriptLoadPromises.set(src, promise);
  return promise;
}

export async function ensureScriptsLoaded(scripts: string[]): Promise<void> {
  for (const src of scripts) {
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

    (async () => {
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
      } catch (err) {
        console.error('[ScriptRunner]', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scripts]);

  return null;
}

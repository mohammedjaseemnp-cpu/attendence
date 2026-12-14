'use client';

import { useEffect } from 'react';

export type InputFieldCategory = 'skip' | 'password' | 'email' | 'general';

const SKIP_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'hidden',
  'range',
  'color',
  'date',
  'time',
  'month',
  'week',
  'datetime-local',
  'file',
  'button',
  'submit',
  'reset',
  'image',
  'number',
]);

const EXEMPT_ELEMENT_IDS = new Set([
  'newBackendInput',
  'codeGsTextarea',
  'gmapsApiKeyInput',
  'googleMapsApiKeyInput',
  'settingGoogleMapsKey',
]);

export const PASSWORD_DISALLOWED_GLOBAL_RE = /[-,"']/g;
export const EMAIL_DISALLOWED_GLOBAL_RE = /[^A-Za-z0-9@._\-]/g;
export const GENERAL_INPUT_DISALLOWED_GLOBAL_RE = /[^A-Za-z0-9 .\-\/]/g;
export const GENERAL_TEXTAREA_DISALLOWED_GLOBAL_RE = /[^A-Za-z0-9 \t\r\n.\-\/]/g;

export function classifyFormElement(
  el: EventTarget | null
): { category: InputFieldCategory; isTextarea: boolean } {
  if (!el || !(el instanceof HTMLElement)) {
    return { category: 'skip', isTextarea: false };
  }

  const isInput = el instanceof HTMLInputElement;
  const isTextarea = el instanceof HTMLTextAreaElement;
  if (!isInput && !isTextarea) {
    return { category: 'skip', isTextarea: false };
  }

  if (el.readOnly || el.disabled) {
    return { category: 'skip', isTextarea };
  }

  if (el.dataset.allowRawInput === 'true' || EXEMPT_ELEMENT_IDS.has(el.id)) {
    return { category: 'skip', isTextarea };
  }

  if (isInput) {
    const rawType = (el.getAttribute('type') || el.type || 'text').toLowerCase();
    const idAndName = `${el.id || ''} ${el.name || ''} ${el.autocomplete || ''}`;

    // Identify password inputs even when toggled to type="text" via show-password eye button
    if (
      rawType === 'password' ||
      el.dataset.inputRule === 'password' ||
      /(password|passcode|userformpass|pwd)/i.test(idAndName)
    ) {
      return { category: 'password', isTextarea: false };
    }

    if (SKIP_INPUT_TYPES.has(rawType)) {
      return { category: 'skip', isTextarea: false };
    }

    if (rawType === 'email' || el.dataset.inputRule === 'email') {
      return { category: 'email', isTextarea: false };
    }
  }

  return { category: 'general', isTextarea };
}

export function sanitizeFieldValue(
  value: string,
  category: InputFieldCategory,
  isTextarea: boolean
): string {
  if (category === 'skip') return value;
  if (category === 'password') {
    return value.replace(PASSWORD_DISALLOWED_GLOBAL_RE, '');
  }
  if (category === 'email') {
    const cleaned = value.replace(EMAIL_DISALLOWED_GLOBAL_RE, '');
    const atIdx = cleaned.indexOf('@');
    if (atIdx === -1) return cleaned;
    return cleaned.slice(0, atIdx + 1) + cleaned.slice(atIdx + 1).replace(/@/g, '');
  }
  return value.replace(
    isTextarea ? GENERAL_TEXTAREA_DISALLOWED_GLOBAL_RE : GENERAL_INPUT_DISALLOWED_GLOBAL_RE,
    ''
  );
}

export function getDisallowedFeedbackMessage(category: InputFieldCategory): string {
  if (category === 'password') {
    return `Password cannot contain -, ,, ", or ' symbols.`;
  }
  if (category === 'email') {
    return 'Email can only contain letters, numbers, and @ . - _ characters.';
  }
  return 'Only letters, numbers, spaces, and - . / symbols are allowed.';
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
}

export default function FormInputGuard() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typeof e.key !== 'string' || e.key.length !== 1) {
        return;
      }
      const { category, isTextarea } = classifyFormElement(e.target);
      if (category === 'skip') return;

      const cleaned = sanitizeFieldValue(e.key, category, isTextarea);
      if (cleaned !== e.key) {
        e.preventDefault();
      }
    };

    const handleBeforeInput = (e: InputEvent) => {
      const data = typeof e.data === 'string' ? e.data : '';
      if (!data) return;
      const { category, isTextarea } = classifyFormElement(e.target);
      if (category === 'skip') return;

      const cleaned = sanitizeFieldValue(data, category, isTextarea);
      if (cleaned !== data && cleaned.length === 0) {
        e.preventDefault();
      }
    };

    const handleInput = (e: Event) => {
      const target = e.target;
      const { category, isTextarea } = classifyFormElement(target);
      if (category === 'skip') return;

      const el = target as HTMLInputElement | HTMLTextAreaElement;
      const current = typeof el.value === 'string' ? el.value : '';
      const cleaned = sanitizeFieldValue(current, category, isTextarea);

      if (cleaned !== current) {
        const start = el.selectionStart;
        let nextCaret: number | null = null;
        if (typeof start === 'number') {
          const beforeCaret = current.slice(0, start);
          nextCaret = sanitizeFieldValue(beforeCaret, category, isTextarea).length;
        }

        setNativeInputValue(el, cleaned);
        if (nextCaret !== null) {
          try {
            el.setSelectionRange(nextCaret, nextCaret);
          } catch {
            // Some input types (e.g. email in certain browsers) do not support setSelectionRange
          }
        }

        // Notify React controlled inputs of the sanitized value
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };

    const handleSubmit = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;

      const elements = Array.from(form.elements);
      for (const field of elements) {
        const { category, isTextarea } = classifyFormElement(field);
        if (category === 'skip') continue;

        const el = field as HTMLInputElement | HTMLTextAreaElement;
        const current = typeof el.value === 'string' ? el.value : '';
        const cleaned = sanitizeFieldValue(current, category, isTextarea);
        if (cleaned !== current) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setNativeInputValue(el, cleaned);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.focus();
          return;
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('beforeinput', handleBeforeInput, true);
    document.addEventListener('input', handleInput, true);
    document.addEventListener('submit', handleSubmit, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('beforeinput', handleBeforeInput, true);
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('submit', handleSubmit, true);
    };
  }, []);

  return null;
}

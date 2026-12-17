'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ScriptRunner, { ensureScriptsLoaded } from '@/components/ScriptRunner';

const LOGIN_SCRIPTS = ['/js/device-lock.js', '/js/api.js', '/js/auth.js'];

interface LoginRateLimitNotice {
  title: string;
  accountId: string;
  detail: string;
  resetAt: string;
  scope: string;
  repeatCount?: number;
  alertTriggered?: boolean;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [rateLimitNotice, setRateLimitNotice] = useState<LoginRateLimitNotice | null>(null);

  const buildNoticeFromMeta = useCallback((meta: any, fallbackEmail?: string): LoginRateLimitNotice | null => {
    if (!meta || !meta.resetAt) return null;
    const isBurst = meta.scope === 'burst';
    const resetClock = meta.resetClock || '12:00 AM';
    const waitLabel = meta.waitLabel || 'a moment';
    const accountId = String(meta.email || meta.subjectKey || fallbackEmail || '').trim().toLowerCase();
    const repeatCount = Number(meta.repeatCount || 0);
    return {
      title: isBurst ? 'Too many login requests' : 'Daily login limit reached (3/3)',
      accountId,
      detail: isBurst
        ? `Please wait ${waitLabel} before trying again.`
        : `3 failed attempts reached today. Resets at ${resetClock} (in ${waitLabel}).`,
      resetAt: meta.resetAt,
      scope: meta.scope || 'daily',
      repeatCount,
      alertTriggered: Boolean(meta.alertTriggered),
    };
  }, []);

  const syncSavedLoginLock = useCallback(
    (emailVal: string) => {
      const w = window as any;
      const cleanEmail = (emailVal || '').trim().toLowerCase();
      if (!cleanEmail || typeof w.getClientFormRateLimitLock !== 'function') {
        setRateLimitNotice(null);
        return;
      }
      const saved = w.getClientFormRateLimitLock('login', cleanEmail);
      setRateLimitNotice(saved ? buildNoticeFromMeta(saved, cleanEmail) : null);
      if (saved && typeof w.checkFormRateLimitStatus === 'function') {
        w.checkFormRateLimitStatus('login', cleanEmail)
          .then((res: any) => {
            if (res && res.success && res.data) {
              const unlocked = !res.data.locked || Number(res.data.unlockVersion || 0) > Number(saved.unlockVersion || 0);
              if (unlocked) {
                if (typeof w.clearClientFormRateLimitLock === 'function') {
                  w.clearClientFormRateLimitLock('login', cleanEmail);
                }
                if ((emailRef.current?.value || '').trim().toLowerCase() === cleanEmail) {
                  setRateLimitNotice(null);
                }
              }
            }
          })
          .catch(() => {});
      }
    },
    [buildNoticeFromMeta]
  );

  useEffect(() => {
    if (!rateLimitNotice?.resetAt) return;
    const resetMs = new Date(rateLimitNotice.resetAt).getTime();
    if (!Number.isFinite(resetMs)) return;
    const remainingMs = resetMs - Date.now();
    if (remainingMs <= 0) {
      setRateLimitNotice(null);
      return;
    }
    if (remainingMs <= 120_000) {
      const timer = window.setTimeout(() => {
        setRateLimitNotice(null);
      }, remainingMs + 250);
      return () => window.clearTimeout(timer);
    }
  }, [rateLimitNotice]);

  const redirectByRole = useCallback(
    (role: string) => {
      const r = (role || '').toLowerCase().replace(/[\s_-]/g, '');
      if (r === 'trainee' || r === 'student') {
        navigate('/student/dashboard');
      } else {
        navigate('/admin/dashboard');
      }
    },
    [navigate]
  );

  const handleInit = useCallback(() => {
    const w = window as any;
    if (typeof w.getSession === 'function') {
      const session = w.getSession();
      if (session && session.userToken) {
        redirectByRole(session.userRole);
      } else if (session && !session.userToken && typeof w.clearSession === 'function') {
        w.clearSession();
      }
    }
    if (emailRef.current?.value) {
      syncSavedLoginLock(emailRef.current.value);
    }
  }, [redirectByRole, syncSavedLoginLock]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage('');

    const email = (emailRef.current?.value || '').trim();
    const password = passwordRef.current?.value || '';

    if (!email) {
      setErrorMessage('Please enter your email address.');
      emailRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMessage('Please enter a valid email address.');
      emailRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      passwordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await ensureScriptsLoaded(LOGIN_SCRIPTS);
      const w = window as any;
      if (typeof w.login !== 'function') {
        throw new Error('Authentication module not initialized.');
      }
      const response = await w.login(email, password);
      if (response && response.success && response.data) {
        setRateLimitNotice(null);
        if (typeof w.clearClientFormRateLimitLock === 'function') {
          w.clearClientFormRateLimitLock('login', email);
        }
        if (typeof w.saveSession === 'function') {
          w.saveSession(response.data);
        }
        redirectByRole(response.data.role);
      } else {
        setIsSubmitting(false);
        if (typeof w.isRateLimitResponse === 'function' && w.isRateLimitResponse(response)) {
          const meta = typeof w.extractRateLimitMeta === 'function'
            ? w.extractRateLimitMeta(response, 'login')
            : null;
          if (meta && meta.scope !== 'burst' && typeof w.saveClientFormRateLimitLock === 'function') {
            w.saveClientFormRateLimitLock('login', email, { ...meta, email: email.toLowerCase() });
          }
          const notice = buildNoticeFromMeta(meta, email);
          if (notice) {
            setRateLimitNotice(notice);
            setErrorMessage('');
          } else {
            setErrorMessage(
              (response && response.message) || `Daily login limit reached for ${email}. Please try again tomorrow.`
            );
          }
        } else {
          setErrorMessage(
            (response && response.message) || 'Invalid email or password. Please try again.'
          );
        }
      }
    } catch (err) {
      setIsSubmitting(false);
      setErrorMessage('Something went wrong. Please try again later.');
      console.error('[Login]', err);
    }
  };

  const isSubmitDisabled = isSubmitting;

  return (
    <>
      <div className="login-page">
        <div className="login-orb"></div>

        <div style={{ width: '100%', maxWidth: '395px' }}>
          <div className="login-card">
            <div className="login-logo-circle">
              <img
                src="/assets/logo-mark.png?v=1.0"
                alt="Techythrone Academy"
                className="login-logo"
              />
            </div>

            <h2 className="login-title">Welcome Back</h2>
            <p className="login-subtitle">Attendance Management System</p>

            <div
              className={`login-error${errorMessage ? ' active' : ''}`}
              id="loginError"
            >
              <span className="error-icon">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="15" y1="9" x2="9" y2="15"></line>
                  <line x1="9" y1="9" x2="15" y2="15"></line>
                </svg>
              </span>
              <span id="errorText">
                {errorMessage || 'Invalid email or password. Please try again.'}
              </span>
            </div>

            <form id="loginForm" autoComplete="on" onSubmit={handleSubmit} noValidate>
              <div className="input-group">
                <span className="input-icon">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="8" r="4"></circle>
                    <rect x="4" y="14" width="16" height="6" rx="3"></rect>
                  </svg>
                </span>
                <input
                  ref={emailRef}
                  type="email"
                  id="email"
                  placeholder="Enter your email"
                  autoComplete="email"
                  onChange={(ev) => {
                    if (errorMessage) setErrorMessage('');
                    syncSavedLoginLock(ev.target.value);
                  }}
                  required
                />
              </div>

              <div className="input-group">
                <span className="input-icon">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2.5"></rect>
                    <circle cx="12" cy="16" r="1.3" fill="currentColor"></circle>
                    <line x1="8" y1="11" x2="8" y2="7.5"></line>
                    <line x1="16" y1="11" x2="16" y2="7.5"></line>
                    <line x1="8" y1="7.5" x2="16" y2="7.5"></line>
                  </svg>
                </span>
                <input
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  onChange={() => {
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  id="togglePassword"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  <svg
                    id="eyeOpen"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ display: showPassword ? 'none' : 'block' }}
                  >
                    <rect x="2" y="7" width="20" height="10" rx="5"></rect>
                    <circle cx="12" cy="12" r="2.8"></circle>
                  </svg>
                  <svg
                    id="eyeClosed"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ display: showPassword ? 'block' : 'none' }}
                  >
                    <rect x="2" y="7" width="20" height="10" rx="5"></rect>
                    <line x1="3" y1="3" x2="21" y2="21"></line>
                  </svg>
                </button>
              </div>

              {rateLimitNotice && (
                <div
                  role="alert"
                  id="loginRateLimitNotice"
                  style={{
                    margin: '0 0 12px 0',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: '#FEF2F2',
                    border: '1px solid #FCA5A5',
                    color: '#991B1B',
                    fontSize: '0.82rem',
                    lineHeight: 1.45,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    fontVariantNumeric: 'tabular-nums',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ flexShrink: 0, marginTop: '1px', display: 'inline-flex' }}>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                      <line x1="12" y1="8" x2="12" y2="12"></line>
                      <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                  </span>
                  <div>
                    <div style={{ fontWeight: 700 }}>{rateLimitNotice.title}</div>
                    {rateLimitNotice.accountId && (
                      <div style={{ fontWeight: 700, color: '#7F1D1D', marginTop: '2px', wordBreak: 'break-all' }}>
                        Trying Login ID: {rateLimitNotice.accountId}
                      </div>
                    )}
                    <div style={{ color: '#B91C1C', marginTop: '2px' }}>{rateLimitNotice.detail}</div>
                    {rateLimitNotice.scope !== 'burst' && (
                      <div style={{ color: '#991B1B', marginTop: '3px', fontSize: '0.76rem', fontWeight: 600 }}>
                        {rateLimitNotice.repeatCount && rateLimitNotice.repeatCount > 0
                          ? `Blocked retries after limit (${rateLimitNotice.repeatCount}) — Administrator alerted.`
                          : 'Administrator notified. An Admin can reset this Login ID to allow sign-in again.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                className={`btn-signin${rateLimitNotice ? ' is-rate-limited' : ''}`}
                id="btnSignIn"
                disabled={isSubmitDisabled}
              >
                <span id="btnText">
                  {isSubmitting
                    ? 'Signing in…'
                    : rateLimitNotice
                      ? 'Retry Sign In (Locked)'
                      : 'Sign In'}
                </span>
                <div
                  className={`spinner${isSubmitting ? ' active' : ''}`}
                  id="spinner"
                ></div>
              </button>

              <div className="login-card-caption">
                <span>Authorized Portal</span>
                <strong>&bull;</strong>
                <span>Techythrone Academy</span>
              </div>
            </form>
          </div>

          <p className="login-footer">&copy; 2026 Techythrone Academy</p>
        </div>
      </div>
      <ScriptRunner scripts={LOGIN_SCRIPTS} onReady={handleInit} />
    </>
  );
}

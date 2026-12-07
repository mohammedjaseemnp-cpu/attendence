'use client';

import React, { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ScriptRunner, { ensureScriptsLoaded } from '@/components/ScriptRunner';

const LOGIN_SCRIPTS = ['/js/device-lock.js', '/js/api.js', '/js/auth.js'];

export default function LoginPage() {
  const navigate = useNavigate();
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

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
      if (session) {
        redirectByRole(session.userRole);
      }
    }
  }, [redirectByRole]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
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
        if (typeof w.saveSession === 'function') {
          w.saveSession(response.data);
        }
        redirectByRole(response.data.role);
      } else {
        setIsSubmitting(false);
        setErrorMessage(
          (response && response.message) || 'Invalid email or password. Please try again.'
        );
      }
    } catch (err) {
      setIsSubmitting(false);
      setErrorMessage('Something went wrong. Please try again later.');
      console.error('[Login]', err);
    }
  };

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
                  onChange={() => {
                    if (errorMessage) setErrorMessage('');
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

              <button
                type="submit"
                className="btn-signin"
                id="btnSignIn"
                disabled={isSubmitting}
              >
                <span id="btnText">{isSubmitting ? 'Signing in…' : 'Sign In'}</span>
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

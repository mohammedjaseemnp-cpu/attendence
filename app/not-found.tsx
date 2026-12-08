import React from 'react';

export default function NotFoundPage() {
  return (
    <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0F172A', marginBottom: '8px' }}>
        404 — Page Not Found
      </h1>
      <p style={{ fontSize: '0.9rem', color: '#64748B', marginBottom: '20px' }}>
        The requested page could not be found.
      </p>
      <a
        href="/"
        style={{
          display: 'inline-block',
          padding: '10px 18px',
          borderRadius: '8px',
          background: '#4F46E5',
          color: '#FFFFFF',
          textDecoration: 'none',
          fontWeight: 600,
          fontSize: '0.85rem',
        }}
      >
        Return to Dashboard
      </a>
    </div>
  );
}

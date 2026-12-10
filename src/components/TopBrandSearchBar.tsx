import React, { useState } from 'react';

interface TopBrandSearchBarProps {
  onSearch?: (query: string) => void;
}

export const TopBrandSearchBar: React.FC<TopBrandSearchBarProps> = ({ onSearch }) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch?.(query.trim());
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        padding: '8px 14px',
        borderRadius: 10,
        background: '#ffffff',
        border: '1px solid #e5e7eb',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          fontWeight: 700,
          fontSize: 13,
          color: '#111827',
        }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          aria-hidden="true"
          style={{ flexShrink: 0 }}
        >
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#ff444f" />
          <path
            d="M14.5 7v10h-2.4v-1.1c-.6.8-1.5 1.3-2.6 1.3-2.1 0-3.6-1.7-3.6-3.9s1.5-3.9 3.6-3.9c1.1 0 2 .5 2.6 1.3V7h2.4zm-2.4 6.3c0-1.1-.8-1.9-1.8-1.9s-1.8.8-1.8 1.9.8 1.9 1.8 1.9 1.8-.8 1.8-1.9z"
            fill="#ffffff"
          />
        </svg>
        <span>Automate your trades / masiaigoldenhub.site</span>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '5px 10px',
          borderRadius: 999,
          background: '#f3f4f6',
          border: '1px solid #e5e7eb',
          minWidth: 200,
        }}
      >
        <span style={{ fontSize: 12, color: '#6b7280' }} aria-hidden="true">
          🔍
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            onSearch?.(e.target.value);
          }}
          placeholder="Search"
          style={{
            border: 'none',
            background: 'transparent',
            outline: 'none',
            fontSize: 13,
            color: '#111827',
            width: '100%',
          }}
        />
      </form>
    </div>
  );
};

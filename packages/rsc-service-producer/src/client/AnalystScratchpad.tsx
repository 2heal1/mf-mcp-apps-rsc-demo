'use client';

import React, { useState } from 'react';

export function AnalystScratchpad({ defaultHint }: { defaultHint?: string }) {
  const [note, setNote] = useState('');
  const [pinnedCount, setPinnedCount] = useState(0);

  return (
    <div
      data-testid="client-scratchpad"
      style={{
        marginTop: '14px',
        padding: '12px 14px',
        borderRadius: '10px',
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '12px',
          fontWeight: 600,
          color: '#1e293b',
        }}
      >
        <span>Client Island · Local Session Scratchpad (State Preserved Across Flight Updates)</span>
        <button
          type="button"
          data-testid="pin-btn"
          onClick={() => setPinnedCount((c) => c + 1)}
          style={{
            padding: '3px 10px',
            borderRadius: '999px',
            border: '1px solid #2563eb',
            background: '#eff6ff',
            color: '#1d4ed8',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Pin Insight ({pinnedCount})
        </button>
      </div>
      <input
        type="text"
        data-testid="scratchpad-input"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          defaultHint ||
          'Type an approval note (e.g. VIP20), then trigger another MCP tool call...'
        }
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: '7px 10px',
          borderRadius: '6px',
          border: '1px solid #94a3b8',
          fontSize: '12.5px',
          fontFamily: 'inherit',
          background: '#ffffff',
          color: '#0f172a',
        }}
      />
    </div>
  );
}

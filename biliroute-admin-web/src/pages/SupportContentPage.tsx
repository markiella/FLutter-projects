import React, { useState } from 'react';
import { EmergencyContactsTab } from '../components/support/EmergencyContactsTab';
import { FaqTab } from '../components/support/FaqTab';
import { ContentPagesTab } from '../components/support/ContentPagesTab';
import { GatewaysTab } from '../components/support/GatewaysTab';

type Tab = 'emergency' | 'faq' | 'gateways' | 'pages';

const TABS: { key: Tab; label: string }[] = [
  { key: 'emergency', label: 'Emergency Contacts' },
  { key: 'faq', label: 'Help & FAQ' },
  { key: 'gateways', label: 'Getting to Biliran' },
  { key: 'pages', label: 'Legal, About & Contact' },
];

export const SupportContentPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('emergency');

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
          Support Content
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
          Everything on the tourist app's Profile tab that isn't personal data — emergency numbers, help,
          legal text, and contact details. Changes go live immediately.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            style={{
              padding: '0.5rem 1rem', borderRadius: '9999px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
              border: tab === t.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: tab === t.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: tab === t.key ? '#FFFFFF' : 'var(--text-primary)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'emergency' && <EmergencyContactsTab />}
      {tab === 'faq' && <FaqTab />}
      {tab === 'gateways' && <GatewaysTab />}
      {tab === 'pages' && <ContentPagesTab />}
    </div>
  );
};

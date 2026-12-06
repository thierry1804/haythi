import { useId, useState } from 'react';
import BackupsTab from '../journal/BackupsTab';
import JournalTab from '../journal/JournalTab';
import './Journal.css';

type Tab = 'journal' | 'backups';

/** Page back-office : journal d'activité et état des sauvegardes. */
export default function Journal({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [tab, setTab] = useState<Tab>('journal');
  const id = useId();
  const tabs: { key: Tab; label: string }[] = [
    { key: 'journal', label: 'Journal' },
    { key: 'backups', label: 'Sauvegardes' },
  ];

  return (
    <div className="page journal">
      <div className="page-head">
        <div>
          <h1>Journal et sauvegardes</h1>
          <p className="page-sub">Qui a fait quoi dans le back-office, et l'état des copies de sécurité du site.</p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${id}-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                const next = tab === 'journal' ? 'backups' : 'journal';
                setTab(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} className="journal-panel">
        {tab === 'journal' ? <JournalTab onUnauthorized={onUnauthorized} /> : <BackupsTab onUnauthorized={onUnauthorized} />}
      </div>
    </div>
  );
}

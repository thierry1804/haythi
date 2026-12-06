import { useEffect, useState } from 'react';
import { ApiError, apiDelete, apiGet, apiPost, apiPut } from '../api';

type KeyState = { configured: boolean; source: 'admin' | 'server' | null; updatedAt: string | null };

/** Clé du service de traduction automatique : écrite seulement, jamais réaffichée. */
function TranslationKey() {
  const [state, setState] = useState<KeyState | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    apiGet<KeyState>('/settings/translate')
      .then(setState)
      .catch(() => setNote({ ok: false, text: 'État indisponible.' }));
  }, []);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      await action();
      setValue('');
      setState(await apiGet<KeyState>('/settings/translate'));
      setNote({ ok: true, text: done });
    } catch (err) {
      const text =
        err instanceof ApiError && err.status === 400
          ? 'Clé invalide : elle commence par « sk-ant- » et ne contient ni espace ni retour à la ligne.'
          : err instanceof ApiError && err.status === 429
            ? 'Trop d’essais, réessayez dans quelques minutes.'
            : 'Échec, réessayez.';
      setNote({ ok: false, text });
    } finally {
      setBusy(false);
    }
  }

  const status = !state
    ? 'Chargement…'
    : state.source === 'admin'
      ? 'Clé enregistrée depuis le back-office.'
      : state.source === 'server'
        ? 'Clé fournie par la configuration du serveur.'
        : 'Aucune clé : la traduction automatique est désactivée.';

  return (
    <section className="panel account-panel">
      <h2>Traduction automatique</h2>
      <p>
        {status} Les textes à traduire sont envoyés à l’API d’Anthropic ; la clé est chiffrée sur le serveur
        et n’est jamais réaffichée.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => apiPut('/settings/translate', { apiKey: value.trim() }), 'Clé enregistrée.');
        }}
      >
        <label htmlFor="translate-key">{state?.configured ? 'Remplacer la clé API' : 'Clé API Anthropic'}</label>
        <input
          id="translate-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="actions">
          <button type="submit" className="btn" disabled={busy || value.trim().length < 20}>
            Enregistrer la clé
          </button>
          {state?.source === 'admin' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => void run(() => apiDelete('/settings/translate'), 'Clé supprimée.')}
            >
              Supprimer la clé
            </button>
          )}
        </div>
      </form>
      {note && (
        <p role={note.ok ? 'status' : 'alert'} className={note.ok ? undefined : 'error'}>
          {note.text}
        </p>
      )}
    </section>
  );
}

export default function Account({ email, onLoggedOut }: { email: string; onLoggedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await apiPost('/logout');
      onLoggedOut();
    } catch {
      setError('Déconnexion impossible');
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Compte</h1>
          <p className="page-sub">Session et réglages liés à votre accès.</p>
        </div>
      </div>
      <section className="panel account-panel">
        <dl className="details">
          <dt>E-mail</dt>
          <dd>{email}</dd>
        </dl>
        {error && <p className="error">{error}</p>}
        <button type="button" className="btn secondary" onClick={logout} disabled={busy}>
          Se déconnecter
        </button>
      </section>
      <TranslationKey />
    </div>
  );
}

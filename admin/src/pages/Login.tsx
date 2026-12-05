import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ApiError, apiPost } from '../api';

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Identifiants ou code TOTP invalides',
  rate_limit: 'Trop de tentatives. Réessayez dans quelques minutes.',
  invalid_payload: 'Formulaire incomplet',
};

const TOTP_LENGTH = 6;

export default function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Après un échec, le mot de passe est vidé : on y replace le curseur
  // une fois les champs réactivés.
  useEffect(() => {
    if (error && !busy) passwordRef.current?.focus();
  }, [error, busy]);

  function trackCapsLock(e: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(e.getModifierState('CapsLock'));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiPost('/login', { email, password, totp });
      onLoggedIn();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(MESSAGES[err.message] ?? 'Connexion impossible');
      } else {
        setError('Erreur réseau');
      }
      setPassword('');
      setTotp('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login-card">
        <header className="login-head">
          <img src="/mark-light.webp?v=2" alt="" className="login-mark" />
          <div>
            <h1 className="login-brand">HAYTHI</h1>
            <p className="login-sub">Accès back-office</p>
          </div>
        </header>

        <form onSubmit={onSubmit} aria-busy={busy}>
          <fieldset className="login-fields" disabled={busy}>
            <label className="field">
              <span>E-mail</span>
              <input
                type="email"
                name="email"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            <div className="field">
              <label htmlFor="login-password">Mot de passe</label>
              <div className="password-wrap">
                <input
                  id="login-password"
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={trackCapsLock}
                  onKeyUp={trackCapsLock}
                  onBlur={() => setCapsLock(false)}
                  aria-describedby={capsLock ? 'login-caps' : undefined}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-controls="login-password"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? 'Masquer' : 'Afficher'}
                </button>
              </div>
              {capsLock && (
                <p id="login-caps" className="field-hint warn">
                  Verrouillage majuscules activé
                </p>
              )}
            </div>

            <label className="field">
              <span>Code TOTP</span>
              <input
                type="text"
                name="totp"
                className="totp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern={`[0-9]{${TOTP_LENGTH}}`}
                title={`${TOTP_LENGTH} chiffres`}
                placeholder="000000"
                value={totp}
                // Accepte un code collé avec espaces ("123 456").
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, '').slice(0, TOTP_LENGTH))}
                required
              />
              <small className="field-hint">6 chiffres affichés par votre application d’authentification</small>
            </label>

            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn block login-submit">
              {busy ? 'Connexion…' : 'Se connecter'}
            </button>
          </fieldset>
        </form>
      </div>
    </main>
  );
}

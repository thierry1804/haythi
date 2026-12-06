import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { ApiError, apiPost } from '../api';
import type { Theme } from '../theme';

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Identifiants ou code TOTP invalides',
  rate_limit: 'Trop de tentatives. Réessayez dans quelques minutes.',
  invalid_payload: 'Formulaire incomplet',
};

const TOTP_LENGTH = 6;

export default function Login({
  onLoggedIn,
  theme,
  onToggleTheme,
}: {
  onLoggedIn: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'credentials' | 'totp'>('credentials');
  const passwordRef = useRef<HTMLInputElement>(null);
  const totpRef = useRef<HTMLInputElement>(null);

  // Après un échec, le mot de passe est vidé : on y replace le curseur
  // une fois les champs réactivés.
  useEffect(() => {
    if (error && !busy) passwordRef.current?.focus();
  }, [error, busy]);

  useEffect(() => {
    if (step === 'totp') totpRef.current?.focus();
  }, [step]);

  function backToCredentials() {
    setTotp('');
    setStep('credentials');
  }

  function trackCapsLock(e: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(e.getModifierState('CapsLock'));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Les trois facteurs partent ensemble : le serveur ne révèle jamais
    // lequel est faux.
    if (step === 'credentials') {
      setError(null);
      setStep('totp');
      return;
    }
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
      backToCredentials();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <aside className="login-aside">
        <button
          type="button"
          className="btn ghost icon login-theme"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
        >
          {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </button>
        <div className="login-id">
          <img src="/mark-light.webp?v=2" alt="" className="login-mark" />
          <span className="login-brand">HAYTHI</span>
        </div>
        <div>
          <p className="login-pitch">Back-office</p>
          <p className="login-sub">Demandes de contact et audience du site haythi.mg.</p>
        </div>
        <p className="login-notice">
          Accès réservé aux personnes autorisées. Les tentatives de connexion sont journalisées.
        </p>
      </aside>

      <section className="login-main">
        <div className="login-panel">
          <p className="login-step">Étape {step === 'credentials' ? 1 : 2} sur 2</p>
          <h1>{step === 'credentials' ? 'Connexion' : 'Vérification'}</h1>
          <p className="login-lead">
            {step === 'credentials'
              ? 'Saisissez vos identifiants.'
              : 'Saisissez le code de votre application d’authentification.'}
          </p>

          <form onSubmit={onSubmit} aria-busy={busy}>
            <fieldset className="login-fields" disabled={busy}>
              {/* Masqué plutôt que démonté : les gestionnaires de mots de passe
                  gardent les champs. */}
              <div hidden={step !== 'credentials'}>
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
              </div>

              {step === 'totp' && (
                <label className="field">
                  <span>Code TOTP</span>
                  <input
                    ref={totpRef}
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
              )}

              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className="btn block login-submit">
                {step === 'credentials' ? 'Continuer' : busy ? 'Vérification…' : 'Se connecter'}
              </button>

              {step === 'totp' && (
                <button type="button" className="login-back" onClick={backToCredentials}>
                  Modifier les identifiants
                </button>
              )}
            </fieldset>
          </form>

          <p className="login-session">
            La session se ferme après 30 minutes d’inactivité, et au plus tard après 12 heures.
          </p>
        </div>
      </section>
    </main>
  );
}

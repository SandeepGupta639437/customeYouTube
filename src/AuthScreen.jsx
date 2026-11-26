import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, KeyRound, ListMusic, Mail, Moon, Sun, UserRound } from 'lucide-react'
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth'
import { auth, firebaseConfigured } from './firebase'

function getAuthMessage(error) {
  const messages = {
    'auth/email-already-in-use': 'An account already uses this email. Try signing in instead.',
    'auth/invalid-credential': 'That email and password combination was not recognized.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Choose a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a little and try again.',
    'auth/operation-not-allowed': 'Email and password sign-in is not enabled in Firebase yet.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your internet connection.',
    'auth/unauthorized-domain': 'Add localhost to Firebase Authentication > Settings > Authorized domains.',
    'auth/invalid-api-key': 'Firebase rejected the API key. Copy the Web app config from this same Firebase project into .env.local.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase rejected the API key. Copy the Web app config from this same Firebase project into .env.local.',
    'auth/app-not-authorized': 'This API key is restricted. Allow Firebase Authentication in its Google Cloud API key settings.',
    'auth/configuration-not-found': 'Enable Firebase Authentication and the Email/Password sign-in provider for this project.',
  }
  return messages[error.code] || `Firebase returned ${error.code || 'an unknown error'}. Check Authentication settings and the browser console.`
}

export default function AuthScreen({ theme = 'light', onToggleTheme }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setMessage('')
    if (!firebaseConfigured) return

    setBusy(true)
    try {
      if (mode === 'signup') await createUserWithEmailAndPassword(auth, email.trim(), password)
      else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim())
        setMessage('Password reset email sent. Check your inbox.')
      } else await signInWithEmailAndPassword(auth, email.trim(), password)
    } catch (error) {
      setMessage(getAuthMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Welcome back'

  return (
    <main className="auth-screen" data-theme={theme}>
      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="auth-brand-row">
          <div className="auth-brand">
            <span className="brand-mark"><ListMusic size={19} strokeWidth={2.2} /></span>
            <span>sideplay<span className="brand-period">.</span></span>
          </div>
          <button className="icon-button auth-theme-toggle" type="button" title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        <span className="eyebrow">YOUR LIBRARY, YOURS</span>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-intro">Sign in to keep your playlists private and available wherever you go.</p>

        {mode !== 'reset' && (
          <div className="auth-tabs" role="tablist" aria-label="Account action">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setShowPassword(false); setMessage('') }}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setShowPassword(false); setMessage('') }}>Sign up</button>
          </div>
        )}

        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="auth-email">Email</label>
          <div className="auth-input-wrap"><Mail size={17} /><input id="auth-email" autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
          {mode !== 'reset' && <>
            <label htmlFor="auth-password">Password</label>
            <div className="auth-input-wrap"><KeyRound size={17} /><input id="auth-password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} type={showPassword ? 'text' : 'password'} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
          </>}
          {message && <p className={`auth-message ${message.startsWith('Password reset') ? 'success' : ''}`} role="status">{message}</p>}
          {!firebaseConfigured && <p className="auth-message setup-message" role="status">Firebase isn’t connected yet. Add your project settings to <code>.env.local</code>, then restart the app.</p>}
          <button className="auth-submit" type="submit" disabled={busy || !firebaseConfigured}>
            {busy ? 'Please wait...' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Log in'}
            {!busy && <ArrowRight size={17} />}
          </button>
        </form>

        {mode === 'login' && <button className="auth-text-button" type="button" onClick={() => { setMode('reset'); setMessage('') }}>Forgot password?</button>}
        {mode === 'reset' && <button className="auth-text-button" type="button" onClick={() => { setMode('login'); setMessage('') }}>Back to log in</button>}
        <div className="auth-private-note"><UserRound size={15} /><span>Your playlists are only visible to your account unless you share one.</span></div>
      </section>
    </main>
  )
}
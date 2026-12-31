import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  type Auth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  deleteUser
} from 'firebase/auth';
import {
  getFirestore,
  type Firestore,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';

// ============================================================================
// FIREBASE INITIALISIERUNG (LIEST .env.local IN VITE, FALLBACK IN VORSCHAU)
// ============================================================================
const viteEnv =
  (typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    : undefined) ?? {};

const firebaseConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY,
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID,
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: viteEnv.VITE_FIREBASE_APP_ID
};

const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
const googleClientId = viteEnv.VITE_GOOGLE_CLIENT_ID || '';

let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  const firebaseApp = initializeApp(firebaseConfig);
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  if (googleClientId) {
    googleProvider.setCustomParameters({
      prompt: 'select_account',
      login_hint: ''
    });
  }
}

// ============================================================================
// STATISCHER KATALOG: RÖMISCHE SEHENSWÜRDIGKEITEN & MUSEEN IN DEUTSCHLAND
// ============================================================================
const wm = (file: string): string =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=640`;

const SITES: RomanSite[] = [
  { id: 'porta-nigra-trier', name: 'Porta Nigra Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Tor & Stadtmauer', lat: 49.7596, lng: 6.6441, isFree: false, priceEur: 10, xp: 220, website: 'https://www.trier-info.de/sehenswuerdigkeiten/porta-nigra', image: wm('1957_Volkswagen_Beetle,_export_model,_in_front_of_Porta_Nigra_in_Trier_2023-05-01.jpg'), imageCredit: 'Palauenc05, CC BY 4.0, via Wikimedia Commons', description: 'Monumentales römisches Stadttor aus Grausandstein (ca. 170–200 n. Chr.). UNESCO-Welterbe und Wahrzeichen von Augusta Treverorum.', descriptionEn: 'Monumental Roman city gate built from grey sandstone (c. 170–200 CE). UNESCO World Heritage site and landmark of Augusta Treverorum.' },
  { id: 'kaiserthermen-trier', name: 'Kaiserthermen Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Thermen & Villa', lat: 49.7518, lng: 6.6462, isFree: false, priceEur: 8, xp: 180, website: 'https://www.trier-info.de/sehenswuerdigkeiten/kaiserthermen', image: wm('Kaiserthermen_Trier_01.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Spätantike Thermenanlage mit erhaltenen Apsiden und unterirdischen Bedienungsgängen (UNESCO).', descriptionEn: 'Late antique imperial bath complex with towering apses and accessible underground service tunnels (UNESCO).' },
  { id: 'amphitheater-trier', name: 'Amphitheater Trier', city: 'Trier', region: 'Mosel / Saar', category: 'Amphitheater & Theater', lat: 49.7495, lng: 6.6542, isFree: false, priceEur: 8, xp: 180, website: 'https://www.trier-info.de/sehenswuerdigkeiten/amphitheater', image: wm('Amphitheater_Trier_2012.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Antike Arena für rund 18.000 Zuschauer mit begehbaren Kellergewölben am Petrisberg (UNESCO).', descriptionEn: 'Ancient arena once seating around 18,000 spectators with walk-in vaulted cellar chambers on the Petrisberg (UNESCO).' },
  { id: 'roemisches-theater-mainz', name: 'Römisches Bühnentheater Mainz', city: 'Mainz', region: 'Rhein-Main / Taunus', category: 'Amphitheater & Theater', lat: 49.9945, lng: 8.2768, isFree: true, priceEur: 0, xp: 150, website: 'https://www.mainz.de/', image: wm('Roemisches_Theater_Mainz_2014.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Einst größtes römisches Bühnentheater nördlich der Alpen (ca. 10.000 Plätze) in Mogontiacum.', descriptionEn: 'Once the largest Roman stage theatre north of the Alps (approx. 10,000 seats) in ancient Mogontiacum.' },
  { id: 'kastell-saalburg', name: 'Römerkastell Saalburg (Archäologischer Park)', city: 'Bad Homburg v. d. Höhe', region: 'Rhein-Main / Taunus', category: 'Kastell & Limes', lat: 50.2736, lng: 8.5678, isFree: false, priceEur: 8, xp: 220, website: 'https://www.saalburgmuseum.de/', image: wm('Saalburg_Porta_Praetoria.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Weltweit einziges vollständig wiederaufgebautes römisches Kohortenkastell am UNESCO-Welterbe Limes.', descriptionEn: 'The world’s only completely reconstructed Roman cohort fort along the UNESCO World Heritage Limes frontier.' },
  { id: 'apx-xanten', name: 'LVR-Archäologischer Park Xanten (APX) & RömerMuseum', city: 'Xanten', region: 'Rheinland / Niederrhein', category: 'Museum & Park', lat: 51.6675, lng: 6.4472, isFree: false, priceEur: 11, xp: 240, website: 'https://apx.lvr.de/', image: wm('APX_Amphitheater.jpg'), imageCredit: 'Wikimedia Commons (CC BY-SA 3.0)', description: 'Deutschlands größtes archäologisches Freilichtmuseum auf dem Areal der Colonia Ulpia Traiana mit Amphitheater, Hafentempel und Thermen.', descriptionEn: 'Germany’s largest archaeological open-air park on the site of Colonia Ulpia Traiana, featuring a reconstructed amphitheatre, harbor temple, and baths.' }
];

const ROMAN_RANKS: RomanRank[] = [
  { level: 1, title: 'Fußsoldat', titleEn: 'Foot Soldier', latin: 'Miles Gregarius', minXp: 0, icon: '🛡️', desc: 'Dein Dienst an den Grenzen Germaniens beginnt.', descEn: 'Your service along the borders of Germania begins.' },
  { level: 2, title: 'Optio', titleEn: 'Optio', latin: 'Optio', minXp: 250, icon: '⚔️', desc: 'Stellvertreter des Centurio – erste Stätten erkundet.', descEn: 'Deputy to the Centurion — first Roman sites explored.' },
  { level: 3, title: 'Centurio', titleEn: 'Centurion', latin: 'Centurio', minXp: 600, icon: '🦅', desc: 'Befehlshaber einer Hundertschaft am Limes.', descEn: 'Commander of a century guarding the Limes frontier.' },
  { level: 4, title: 'Militärtribun', titleEn: 'Military Tribune', latin: 'Tribunus Militum', minXp: 1100, icon: '🏛️', desc: 'Stabsoffizier einer römischen Legion.', descEn: 'Senior staff officer of a Roman legion.' },
  { level: 5, title: 'Quästor', titleEn: 'Quaestor', latin: 'Quaestor', minXp: 1750, icon: '📜', desc: 'Eintritt in den römischen Senat und Cursus Honorum.', descEn: 'Entry into the Roman Senate and the Cursus Honorum.' },
  { level: 6, title: 'Ädil', titleEn: 'Aedile', latin: 'Aedilis', minXp: 2550, icon: '🏟️', desc: 'Hüter der Thermen, Tempel und öffentlichen Spiele.', descEn: 'Curator of Roman baths, temples, and public games.' },
  { level: 7, title: 'Prätor', titleEn: 'Praetor', latin: 'Praetor', minXp: 3550, icon: '⚖️', desc: 'Hoher Magistrat mit Imperium in den Provinzen.', descEn: 'High magistrate holding Imperium across the provinces.' },
  { level: 8, title: 'Konsul', titleEn: 'Consul', latin: 'Consul Romanus', minXp: 4800, icon: '🌿', desc: 'Höchstes Amt Roms!', descEn: 'Highest office of Rome!' }
];

const STORAGE_STATE_KEY = 'roemisches_deutschland_react_state_v2';
const STORAGE_MEMBER_KEY = 'roemisches_deutschland_react_member_v2';
const STORAGE_USERS_KEY = 'roemisches_deutschland_react_users_v2';
const STORAGE_LANG_KEY = 'roemisches_deutschland_react_lang_v2';

const PREVIEW_TEST_MEMBER: MemberProfile = {
  uid: 'preview-tester-01',
  email: 'tester@roemer-map.de',
  displayName: 'Tester (Vorschau)'
};

function createEmptyState(): UserPersistedState {
  return {
    itinerary: [],
    visited: [],
    startType: 'none',
    startSpotId: SITES[0].id,
    homeAddress: null
  };
}

function sanitizePersistedState(raw: unknown): UserPersistedState {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const validIds = new Set(SITES.map((s) => s.id));
  if (Array.isArray(r.itinerary)) {
    base.itinerary = Array.from(new Set(r.itinerary.filter((id): id is string => typeof id === 'string' && validIds.has(id))));
  }
  if (Array.isArray(r.visited)) {
    base.visited = Array.from(new Set(r.visited.filter((id): id is string => typeof id === 'string' && validIds.has(id))));
  }
  if (r.startType === 'none' || r.startType === 'spot' || r.startType === 'address') {
    base.startType = r.startType;
  }
  if (typeof r.startSpotId === 'string' && validIds.has(r.startSpotId)) {
    base.startSpotId = r.startSpotId;
  }
  if (r.homeAddress && typeof r.homeAddress === 'object') {
    const h = r.homeAddress as Record<string, unknown>;
    if (typeof h.lat === 'number' && typeof h.lng === 'number') {
      base.homeAddress = {
        label: String(h.label || ''),
        lat: h.lat,
        lng: h.lng,
        kind: h.kind === 'hotel' ? 'hotel' : 'home'
      };
    }
  }
  return base;
}

function readInitialMember(): MemberProfile | null {
  if (isFirebaseConfigured) return null;
  try {
    const raw = localStorage.getItem(STORAGE_MEMBER_KEY);
    if (raw === 'null') return null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.email === 'string') return parsed;
    }
  } catch {
    // Fallback
  }
  return PREVIEW_TEST_MEMBER;
}

function readInitialState(): UserPersistedState {
  if (isFirebaseConfigured) return createEmptyState();
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) return sanitizePersistedState(JSON.parse(raw));
  } catch {
    // Fallback
  }
  return createEmptyState();
}

function getRankProgress(xp: number) {
  let current = ROMAN_RANKS[0];
  let next: RomanRank | null = null;
  for (let i = 0; i < ROMAN_RANKS.length; i++) {
    if (xp >= ROMAN_RANKS[i].minXp) {
      current = ROMAN_RANKS[i];
      next = ROMAN_RANKS[i + 1] || null;
    }
  }
  return { current, next };
}

export default function App() {
  const [lang, setLang] = useState<Language>('de');
  const [member, setMember] = useState<MemberProfile | null>(() => readInitialMember());
  const [persistedState, setPersistedState] = useState<UserPersistedState>(() => readInitialState());
  const [profileOpen, setProfileOpen] = useState<boolean>(true);
  const [legalOpen, setLegalOpen] = useState<boolean>(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('imprint');
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [nameInput, setNameInput] = useState<string>('');
  const [emailInput, setEmailInput] = useState<string>('');
  const [passInput, setPassInput] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ msg: string; err: boolean } | null>(null);

  const cloudReadyRef = useRef<boolean>(false);
  const skipNextCloudWriteRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) return undefined;
    const activeAuth = auth;
    const activeDb = db;
    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(activeAuth, (firebaseUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
      if (firebaseUser) {
        setMember({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Member')
        });
        cloudReadyRef.current = false;
        unsubscribeSnapshot = onSnapshot(doc(activeDb, 'users', firebaseUser.uid), (snap) => {
          if (snap.exists()) {
            skipNextCloudWriteRef.current = true;
            setPersistedState(sanitizePersistedState(snap.data()));
          }
          cloudReadyRef.current = true;
        });
      } else {
        cloudReadyRef.current = false;
        setMember(null);
        setPersistedState(createEmptyState());
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  useEffect(() => {
    if (isFirebaseConfigured) {
      if (!member || !db || !cloudReadyRef.current) return;
      if (skipNextCloudWriteRef.current) {
        skipNextCloudWriteRef.current = false;
        return;
      }
      setDoc(doc(db, 'users', member.uid), { ...persistedState, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
      return;
    }
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(persistedState));
      localStorage.setItem(STORAGE_MEMBER_KEY, member ? JSON.stringify(member) : 'null');
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // Ignorieren
    }
  }, [persistedState, member, lang]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailInput.trim().toLowerCase();
    if (!email || passInput.length < 6) return;

    const runLocalAuthFallback = (notice?: string) => {
      try {
        const users = JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || '{}');
        if (authTab === 'register') {
          if (users[email]) {
            setFeedback({ msg: 'Konto existiert bereits.', err: true });
            return;
          }
          users[email] = {
            uid: 'mem-' + Math.random().toString(36).slice(2, 10),
            name: nameInput.trim() || email.split('@')[0],
            password: passInput
          };
          localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
        } else if (!users[email] || users[email].password !== passInput) {
          setFeedback({ msg: 'E-Mail oder Passwort ungültig.', err: true });
          return;
        }
        setMember({ uid: users[email].uid, email, displayName: users[email].name });
        setPassInput('');
        setFeedback({ msg: notice || 'Lokal angemeldet.', err: false });
      } catch {
        setFeedback({ msg: 'Storage error', err: true });
      }
    };

    if (isFirebaseConfigured && auth) {
      setAuthBusy(true);
      setFeedback(null);
      try {
        if (authTab === 'register') {
          const cred = await createUserWithEmailAndPassword(auth, email, passInput);
          const cleanName = nameInput.trim();
          if (cleanName) await updateProfile(cred.user, { displayName: cleanName });
          setMember({
            uid: cred.user.uid,
            email: cred.user.email || email,
            displayName: cleanName || email.split('@')[0]
          });
        } else {
          await signInWithEmailAndPassword(auth, email, passInput);
        }
        setPassInput('');
        setFeedback({ msg: 'Erfolgreich in der Firebase-Cloud angemeldet.', err: false });
      } catch (err: unknown) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
        const message = err instanceof Error ? err.message : 'Auth error';
        if (code.includes('auth/configuration-not-found') || message.toLowerCase().includes('configuration-not-found')) {
          runLocalAuthFallback('Firebase-Auth-Konfiguration nicht gefunden — lokal angemeldet.');
        } else {
          setFeedback({ msg: message, err: true });
        }
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    runLocalAuthFallback();
  };

  const handlePasswordReset = async () => {
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      setFeedback({ msg: 'Bitte zuerst E-Mail eingeben.', err: true });
      return;
    }
    if (isFirebaseConfigured && auth) {
      try { await sendPasswordResetEmail(auth, email); } catch {}
    }
    setFeedback({ msg: 'Falls ein Konto existiert, wurde ein Reset-Link gesendet.', err: false });
  };

  const handleLogout = async () => {
    if (isFirebaseConfigured && auth) {
      try { await signOut(auth); } catch {}
    }
    setMember(null);
    setPersistedState(createEmptyState());
  };

  const handleDeleteAllData = async () => {
    if (isFirebaseConfigured && auth && db && member) {
      try { await deleteDoc(doc(db, 'users', member.uid)); } catch {}
      if (auth.currentUser) {
        try {
          await deleteUser(auth.currentUser);
        } catch (err: unknown) {
          const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
          if (code === 'auth/requires-recent-login') {
            await handleLogout();
            setFeedback({ msg: 'Profildaten gelöscht. Bitte erneut anmelden, um das Login-Konto zu löschen.', err: false });
            return;
          }
        }
      }
    }
    await handleLogout();
    setFeedback({ msg: 'Alle Profildaten gelöscht.', err: false });
  };

  const xp = member
    ? persistedState.visited.reduce((acc, id) => acc + (SITES.find((s) => s.id === id)?.xp || 0), 0)
    : 0;
  const { current, next } = getRankProgress(xp);

  if (!profileOpen) {
    return (
      <div className="p-6">
        <button type="button" onClick={() => setProfileOpen(true)} className="px-4 py-2 rounded-xl bg-stone-900 text-white text-sm font-semibold">
          Profil öffnen
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3efe6] text-stone-900 p-6 space-y-6">
      <header className="bg-stone-900 text-stone-50 rounded-2xl p-4 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold">Member-Portal</h1>
          <p className="text-xs text-stone-400">{member ? `${member.displayName} · ${xp} XP · ${current.title}` : 'Gast'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setLang((l) => (l === 'de' ? 'en' : 'de'))} className="px-3 py-1.5 rounded-lg bg-stone-800 text-xs font-semibold">
            {lang.toUpperCase()}
          </button>
          {member && (
            <button type="button" onClick={handleLogout} className="px-3 py-1.5 rounded-lg bg-stone-700 text-xs font-semibold">
              Logout
            </button>
          )}
        </div>
      </header>

      {feedback && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${feedback.err ? 'border-red-300 bg-red-50 text-red-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>
          {feedback.msg}
        </div>
      )}

      {!member ? (
        <form onSubmit={handleAuthSubmit} className="bg-white border border-stone-300 rounded-2xl p-5 max-w-md mx-auto space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-xl">
            <button type="button" onClick={() => setAuthTab('login')} className={`py-1.5 rounded-lg font-semibold ${authTab === 'login' ? 'bg-white shadow-sm' : ''}`}>Login</button>
            <button type="button" onClick={() => setAuthTab('register')} className={`py-1.5 rounded-lg font-semibold ${authTab === 'register' ? 'bg-white shadow-sm' : ''}`}>Registrieren</button>
          </div>
          {authTab === 'register' && (
            <input type="text" value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="Name" className="w-full border border-stone-300 rounded-xl px-3 py-2" />
          )}
          <input type="email" required value={emailInput} onChange={(e) => setEmailInput(e.target.value)} placeholder="E-Mail" className="w-full border border-stone-300 rounded-xl px-3 py-2" />
          <input type="password" required minLength={6} value={passInput} onChange={(e) => setPassInput(e.target.value)} placeholder="Passwort" className="w-full border border-stone-300 rounded-xl px-3 py-2" />
          <button type="submit" disabled={authBusy} className="w-full py-2.5 rounded-xl bg-amber-700 text-white font-semibold">
            {authTab === 'register' ? 'Konto erstellen' : 'Einloggen'}
          </button>
          {isFirebaseConfigured && googleProvider && auth && (
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                setAuthBusy(true);
                try {
                  const cred = await signInWithPopup(auth!, googleProvider!);
                  setMember({
                    uid: cred.user.uid,
                    email: cred.user.email || '',
                    displayName: cred.user.displayName || 'Google Member'
                  });
                } catch (err: unknown) {
                  setFeedback({ msg: err instanceof Error ? err.message : 'Google Login fehlgeschlagen', err: true });
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-stone-50 active:bg-stone-100 border border-[#dadce0] text-[#3c4043] font-medium text-xs shadow-sm flex items-center justify-center gap-2.5 transition disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.5-1.14 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.48z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.26v3.11C3.23 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.61H1.26A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.02-3.11z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.23 2.7 1.26 6.61l4.02 3.11c.95-2.85 3.6-4.97 6.72-4.97z" />
              </svg>
              <span>Mit Google anmelden</span>
            </button>
          )}
          <button type="button" onClick={handlePasswordReset} className="text-[11px] text-stone-500 hover:underline">
            Passwort vergessen?
          </button>
        </form>
      ) : (
        <div className="bg-white border border-stone-300 rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <strong>{current.icon} {current.title}</strong> · {xp} XP {next ? `(nächster: ${next.title} ab ${next.minXp} XP)` : ''}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setLegalTab('imprint'); setLegalOpen(true); }} className="px-3 py-1.5 rounded-lg bg-stone-100 border border-stone-300 font-semibold">
                Impressum
              </button>
              <button type="button" onClick={handleDeleteAllData} className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 font-semibold">
                Profil-Daten löschen
              </button>
            </div>
          </div>
        </div>
      )}

      {legalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm">{legalTab === 'imprint' ? 'Impressum' : 'Datenschutz'}</h2>
              <button type="button" onClick={() => setLegalOpen(false)}>✕</button>
            </div>
            <p className="text-stone-600">Nicht-kommerzielles Bildungsprojekt (§ 5 DDG).</p>
          </div>
        </div>
      )}
    </div>
  );
}
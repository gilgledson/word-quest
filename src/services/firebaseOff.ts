/**
 * Firebase de mentira para os portais fechados (Playgama): o `vite.config.ts` aponta todo
 * `firebase/*` para cá no build deles. Lá o jogo nunca fala com o servidor (`firebaseApp()` já
 * recusa com "firebase-off-portal"), então o SDK inteiro (~280 KB) só atrasava a abertura.
 * Cada nome usado no código existe aqui e recusa do mesmo jeito se alguém chegar a chamar.
 */
const off = (): never => {
  throw new Error("firebase-off-portal");
};
class Off {
  constructor() {
    off();
  }
}

// firebase/app
export const initializeApp = off;
export const getApps = (): never[] => [];
export const deleteApp = off;
// firebase/app-check
export const initializeAppCheck = off;
export const getToken = off;
export const CustomProvider = Off;
export const ReCaptchaEnterpriseProvider = Off;
// firebase/auth
export const getAuth = off;
export const initializeAuth = off;
export const inMemoryPersistence = {};
export const indexedDBLocalPersistence = {};
export const signInAnonymously = off;
export const signInWithCustomToken = off;
export const signInWithCredential = off;
export const signOut = off;
export const getRedirectResult = off;
export const linkWithCredential = off;
export const linkWithPopup = off;
export const linkWithRedirect = off;
export const unlink = off;
export const updateCurrentUser = off;
export const GoogleAuthProvider = Off;
export const OAuthProvider = Off;
// firebase/functions
export const getFunctions = off;
export const httpsCallable = off;
// firebase/database
export const getDatabase = off;
export const ref = off;
export const get = off;
export const set = off;
export const update = off;
export const push = off;
export const remove = off;
export const onValue = off;
export const onDisconnect = off;
export const query = off;
export const orderByChild = off;
export const limitToLast = off;
export const startAt = off;
export const runTransaction = off;
export const serverTimestamp = off;
// firebase/analytics
export const initializeAnalytics = off;
export const isSupported = async () => false;
export const logEvent = off;
export const setUserProperties = off;

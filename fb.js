// Firebase adapter: every database call the app makes goes through here.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut, browserLocalPersistence, setPersistence } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, writeBatch } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAhvDa9brPCWfDqSM-AgL9KbbYFvKqjZC8',
  authDomain: 'pyw-exam-school.firebaseapp.com',
  projectId: 'pyw-exam-school',
  storageBucket: 'pyw-exam-school.firebasestorage.app',
  messagingSenderId: '127605542449',
  appId: '1:127605542449:web:974d85e86ed3f102d8cf10'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(app, {}); }

const all = async q => (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() }));
const one = async p => { const s = await getDoc(doc(db, p)); return s.exists() ? { id: s.id, ...s.data() } : null; };

export const api = {
  onUser(cb) { return onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: (u.email || '').toLowerCase(), name: u.displayName || '', verified: u.emailVerified } : null)); },
  async signIn() { await setPersistence(auth, browserLocalPersistence); const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); },
  signOut() { return signOut(auth); },

  getConfig: () => one('meta/config'),
  setConfig: v => setDoc(doc(db, 'meta/config'), v, { merge: true }),
  createConfig: v => setDoc(doc(db, 'meta/config'), v),

  getAllow: email => one('allow/' + email),
  listAllow: () => all(collection(db, 'allow')),
  putAllow: (email, v) => setDoc(doc(db, 'allow/' + email), v),
  delAllow: email => deleteDoc(doc(db, 'allow/' + email)),

  listRooms: () => all(collection(db, 'rooms')),
  putRoom: (id, v) => setDoc(doc(db, 'rooms/' + id), v),
  delRoom: id => deleteDoc(doc(db, 'rooms/' + id)),

  listMyExams: uid => all(query(collection(db, 'exams'), where('owner', '==', uid))),
  listAllExams: () => all(collection(db, 'exams')),
  putExam: (id, v) => setDoc(doc(db, 'exams/' + id), v),
  patchExam: (id, v) => setDoc(doc(db, 'exams/' + id), v, { merge: true }),
  delExam: id => deleteDoc(doc(db, 'exams/' + id)),

  listResults: (examId, uid) => all(query(collection(db, 'results'), where('examId', '==', examId), where('owner', '==', uid))),
  listResultsAdmin: examId => all(query(collection(db, 'results'), where('examId', '==', examId))),
  putResult: (id, v) => setDoc(doc(db, 'results/' + id), v),
  delResult: id => deleteDoc(doc(db, 'results/' + id)),
  async delResults(ids) {
    for (let i = 0; i < ids.length; i += 400) { const b = writeBatch(db); ids.slice(i, i + 400).forEach(id => b.delete(doc(db, 'results/' + id))); await b.commit(); }
  }
};

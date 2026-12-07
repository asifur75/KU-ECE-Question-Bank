/**
 * Firebase Configuration & Firestore Helpers
 * KU ECE Question Bank
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, getDocs, addDoc, setDoc, updateDoc, deleteDoc, doc, query, orderBy, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyBPdvrq4U0MXRcmp5AmA-FeOy6P8xT7HV8",
  authDomain: "spark-cbd11.firebaseapp.com",
  projectId: "spark-cbd11",
  storageBucket: "spark-cbd11.firebasestorage.app",
  messagingSenderId: "931568091733",
  appId: "1:931568091733:web:5cfb2b02b339e9ad680adc",
  measurementId: "G-QFPN5QNQYS"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const storage = getStorage(app);

// ─── Papers Collection Helpers ─────────────────────────────────

/** Fetch all papers once */
async function getAllPapers() {
  const q = query(collection(db, 'papers'), orderBy('subject'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
}

/** Build a readable Firestore document ID from paper metadata */
function makeReadableId(paperData) {
  if (paperData.id && String(paperData.id).trim()) {
    return String(paperData.id).trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  }
  const code = (paperData.code || paperData.subject || 'paper')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const sess = (paperData.session || '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const type = (paperData.examType || 'Term').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return [code, sess, type].filter(Boolean).join('_') || `paper_${Date.now()}`;
}

/** Add a new paper with a readable document ID, returns the new document */
async function addPaper(paperData) {
  const customId = makeReadableId(paperData);
  const dataToSave = { ...paperData, createdAt: Date.now() };
  delete dataToSave.id;
  await setDoc(doc(db, 'papers', customId), dataToSave);
  return { id: customId, ...paperData };
}

/** Update an existing paper by Firestore document ID (creates if missing) */
async function updatePaper(paperId, paperData) {
  const docRef = doc(db, 'papers', paperId);
  const dataToSave = { ...paperData, updatedAt: Date.now() };
  delete dataToSave.id;
  await setDoc(docRef, dataToSave, { merge: true });
}

/** Delete a paper by Firestore document ID */
async function deletePaper(paperId) {
  await deleteDoc(doc(db, 'papers', paperId));
}

/** Upload a circuit image to Firebase Storage, returns download URL */
async function uploadCircuitImage(file, paperId) {
  const storageRef = ref(storage, `circuits/${paperId}/${Date.now()}_${file.name}`);
  const snapshot = await uploadBytes(storageRef, file);
  return await getDownloadURL(snapshot.ref);
}

/** Delete a circuit image from Firebase Storage by its full path/URL */
async function deleteCircuitImage(url) {
  const storageRef = ref(storage, url);
  await deleteObject(storageRef);
}

// ─── Auth Helpers ──────────────────────────────────────────────

/** Login with email and password */
async function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

/** Logout */
async function firebaseLogout() {
  return signOut(auth);
}

/** Listen to auth state changes */
function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// ─── Export to window ──────────────────────────────────────────
window.FirebaseDB = {
  getAllPapers,
  addPaper,
  updatePaper,
  deletePaper,
  uploadCircuitImage,
  deleteCircuitImage,
};

window.FirebaseAuth = {
  loginWithEmail,
  logout: firebaseLogout,
  onAuthChange,
  currentUser: () => auth.currentUser,
};

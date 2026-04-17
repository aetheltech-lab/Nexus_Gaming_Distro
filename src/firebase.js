import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  // Use your actual Aetheltech Firebase details here:
  apiKey: "AIzaSyAoSn2XpGginBfnFMdBPFQ1ksKalbt77Fw", 
  authDomain: "aetheltech-portal.firebaseapp.com",
  projectId: "aetheltech-portal",
  storageBucket: "aetheltech-portal.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
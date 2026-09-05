import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const factoryFirebaseConfig = {
  apiKey: "AIzaSyC3ecd8UfuJ3zYD6K6BCZq5EsKdOYf6ux4",
  authDomain: "nexus-factory-9dcf3.firebaseapp.com",
  projectId: "nexus-factory-9dcf3",
  storageBucket: "nexus-factory-9dcf3.firebasestorage.app",
  messagingSenderId: "962794707863",
  appId: "1:962794707863:web:14b40bc5f21eaea3a382d2",
  measurementId: "G-GEQ3MPRW44"
};

// 2. The Hot-Reload Armor: Check if the app exists before building it.
const factoryApp = getApps().find(app => app.name === "NexusFactory") 
    ? getApp("NexusFactory") 
    : initializeApp(factoryFirebaseConfig, "NexusFactory");

// 3. Export the secure connection
export const factoryDb = getFirestore(factoryApp);
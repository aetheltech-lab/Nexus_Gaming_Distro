import { useState, useEffect, useCallback } from 'react';
import { collection, query, orderBy, limit, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';
// IMPORTANT: This import must point to your actual Firebase config file
import { db } from '../firebaseConfig.js'; 

export const useNeuralLink = (userId = null) => {
    const [commsLog, setCommsLog] = useState([]);

    useEffect(() => {
        if (!db || !userId) {
            setCommsLog([]);
            return;
        }

        console.log("[NEURAL_LINK] Establishing encrypted tunnel to mobile unit...");

        // Listen to the last 50 messages in real-time, ordered by time
        const q = query(
            collection(db, 'users', userId, 'nexus_secure_comms'),
            orderBy('timestamp', 'desc'),
            limit(50)
        );

        // This listener fires automatically the millisecond a new message hits the database
        const unsubscribe = onSnapshot(
            q,
            (snapshot) => {
                const messages = [];
                snapshot.forEach((docSnap) => {
                    messages.push({ id: docSnap.id, ...docSnap.data() });
                });
                // Reverse so the newest messages are at the bottom of the chat UI
                setCommsLog(messages.reverse());
            },
            (error) => {
                console.error("[NEURAL_LINK] Listener error:", error);
            }
        );

        // Cleanup the listener if the app closes
        return () => unsubscribe();
    }, [userId]);

    // The Actuator: Used to push messages from the PC to the Mobile app
    const transmitToMobile = useCallback(async (text, sender = 'NEXUS_PC') => {
        if (!db || !userId || !text) return;
        try {
            await addDoc(collection(db, 'users', userId, 'nexus_secure_comms'), {
                text,
                sender,
                timestamp: serverTimestamp(),
                read: false
            });
            console.log("[NEURAL_LINK] Payload encrypted and transmitted.");
        } catch (error) {
            console.error("[NEURAL_LINK_ERROR] Transmission failure:", error);
        }
    }, [userId]);

    return { commsLog, transmitToMobile };
};
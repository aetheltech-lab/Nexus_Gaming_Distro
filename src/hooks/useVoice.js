import { useState, useEffect, useRef } from 'react';

const COMMANDS = {
  'OPEN EMAIL': 'OPEN_EMAIL',
  'CHECK EMAIL': 'OPEN_EMAIL',
  'SYSTEM STATUS': 'REPORT_STATUS',
  'STATUS REPORT': 'REPORT_STATUS',
  'REPORT': 'REPORT_STATUS',
  'GO TO SLEEP': 'MINIMIZE',
  'WAKE UP': 'MAXIMIZE'
};

const useVoice = (onCommand) => {
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    // 1. Setup Recognition Engine
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false; // 🟢 One command at a time
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript.trim().toUpperCase();
      console.log("Heard:", transcript);

      // 🟢 DIRECT COMMAND MATCHING (No "Jarvis" needed, just say the command)
      for (const [trigger, action] of Object.entries(COMMANDS)) {
        if (transcript.includes(trigger)) {
          onCommand(action);
          return;
        }
      }
    };

    recognitionRef.current = recognition;
  }, [onCommand]);

  // 🟢 MANUAL TRIGGER FUNCTIONS
  const startListening = () => {
    if (recognitionRef.current && !isListening) {
      try { recognitionRef.current.start(); } catch(e) {}
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  };

  return { isListening, startListening, stopListening };
};

export default useVoice;
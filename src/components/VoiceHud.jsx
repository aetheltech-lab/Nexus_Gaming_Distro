import React, { useEffect, useState } from 'react';
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import { Mic, Activity, AlertTriangle, Zap } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const VoiceHud = ({ onCommand }) => {
  const { botName, playSound } = useNexus();
  const {
    transcript,
    listening,
    resetTranscript,
    browserSupportsSpeechRecognition,
    isMicrophoneAvailable
  } = useSpeechRecognition();

  const [lastCommand, setLastCommand] = useState('');

  // --- DIAGNOSTIC LOGS ---
  useEffect(() => {
    if (listening) console.log(`[${botName}_VOICE] Status: SENSORS_ACTIVE`);
    else console.log(`[${botName}_VOICE] Status: SENSORS_OFFLINE`);
  }, [listening, botName]);

  useEffect(() => {
    if (transcript) console.log(`[${botName}_VOICE] Hearing: "${transcript}"`);
  }, [transcript, botName]);

  // --- NEXUS INTENT PARSER ---
  useEffect(() => {
    if (!transcript || !browserSupportsSpeechRecognition) return;

    const lowerText = transcript.toLowerCase();
    
    // Buffer timer to allow user to finish the sentence
    const handler = setTimeout(() => {
        handleNexusIntent(lowerText);
    }, 1500); 

    return () => clearTimeout(handler);
  }, [transcript, browserSupportsSpeechRecognition]);

  if (!browserSupportsSpeechRecognition) {
    return <div className="fixed bottom-4 right-4 text-red-400 font-bold bg-zinc-950 px-4 py-2 border border-red-500/50 rounded-md text-[11px] shadow-sm uppercase tracking-wider font-sans">SPEECH ENGINE NOT SUPPORTED</div>;
  }

  const handleNexusIntent = (text) => {
    // 1. SYSTEM SECURITY (SENTINEL)
    if (text.includes('system status') || text.includes('hardware') || text.includes('security monitor')) {
        setLastCommand("SECURITY REGISTRY");
        onCommand('SECURITY_MONITOR', ""); 
        resetTranscript();
        playSound('success');
    }
    // 2. CONFIGURATION
    else if (text.includes('settings') || text.includes('config')) {
        setLastCommand("SYS CONFIGURATION");
        onCommand('NAV', 'SETTINGS');
        resetTranscript();
        playSound('click');
    }
    // 3. RETURNING TO HUD
    else if (text.includes('home') || text.includes('main') || text.includes('hud')) {
        setLastCommand("RETURNING TO BASE");
        onCommand('NAV', 'HOME');
        resetTranscript();
        playSound('click');
    }
    // 4. POWER PROTOCOLS
    else if (text.includes('shutdown') || text.includes('power down')) {
        setLastCommand("POWER OFF");
        onCommand('SYS_SHUTDOWN', null);
        resetTranscript();
    }
  };

  // --- MIC CONTROLS ---
  const toggleListening = () => {
      playSound('click');
      if (listening) {
          SpeechRecognition.stopListening();
      } else {
          SpeechRecognition.startListening({ continuous: true, language: 'en-US' })
            .catch(err => console.error(`[${botName}_ERROR]`, err));
      }
  };

  return (
    <div className="fixed bottom-6 right-6 flex flex-col items-end pointer-events-none z-[200] font-sans">
        
        {/* ERROR BUBBLE */}
        {!isMicrophoneAvailable && (
             <div className="bg-red-500/10 border border-red-500/50 text-red-400 px-4 py-2.5 rounded-lg mb-3 flex items-center gap-2 text-[11px] font-bold shadow-sm uppercase tracking-wider">
                 <AlertTriangle size={14} /> <span>Mic Sensor Failure</span>
             </div>
        )}
        
        {/* TRANSCRIPT BUBBLE */}
        {transcript && (
            <div className="bg-zinc-950/90 border border-zinc-800 text-zinc-200 px-5 py-3 rounded-xl mb-3 backdrop-blur-md max-w-sm text-right shadow-lg">
                <span className="text-[10px] text-zinc-500 font-bold block tracking-widest uppercase mb-0.5">Input Stream</span>
                <span className="text-[14px] italic text-zinc-100 font-medium leading-relaxed">"{transcript}"</span>
            </div>
        )}

        {/* FEEDBACK BUBBLE */}
        {lastCommand && !listening && (
            <div className="bg-blue-600 border border-blue-500 text-white px-4 py-1.5 rounded-md mb-3 flex items-center gap-2 shadow-sm">
                <Zap size={12} className="animate-pulse" />
                <span className="font-bold text-[10px] tracking-widest uppercase">{lastCommand}</span>
            </div>
        )}

        {/* HUD MIC TRIGGER */}
        <button 
            onClick={toggleListening}
            className={`
                pointer-events-auto p-4 rounded-full border transition-all duration-300 shadow-md group
                ${listening 
                    ? 'bg-red-500 border-red-400 text-white animate-pulse' 
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-white hover:bg-zinc-800'
                }
            `}
        >
            {listening ? <Activity size={22} /> : <Mic size={22} className="group-hover:scale-110 transition-transform" />}
        </button>
    </div>
  );
};

export default VoiceHud;
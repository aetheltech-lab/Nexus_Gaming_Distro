import React, { useEffect, useState } from 'react';
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import { Mic, Activity, AlertTriangle, Zap } from 'lucide-react';
import { useNexus } from '../context/NexusContext'; // Linked to Nexus Registry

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

  if (!browserSupportsSpeechRecognition) {
    return <div className="fixed bottom-4 right-4 text-red-500 font-black bg-black p-2 border border-red-500 text-[10px]">SPEECH_ENGINE_NOT_SUPPORTED</div>;
  }

  // --- NEXUS INTENT PARSER ---
  useEffect(() => {
    if (!transcript) return;

    const lowerText = transcript.toLowerCase();
    
    // Buffer timer to allow user to finish the sentence
    const handler = setTimeout(() => {
        handleNexusIntent(lowerText);
    }, 1500); 

    return () => clearTimeout(handler);
  }, [transcript]);

  const handleNexusIntent = (text) => {
    // 1. SYSTEM SECURITY (SENTINEL)
    if (text.includes('system status') || text.includes('hardware') || text.includes('security monitor')) {
        setLastCommand("SECURITY_REGISTRY");
        onCommand('SECURITY_MONITOR', ""); 
        resetTranscript();
        playSound('success');
    }
    // 2. CONFIGURATION
    else if (text.includes('settings') || text.includes('config')) {
        setLastCommand("SYS_CONFIGURATION");
        onCommand('NAV', 'SETTINGS');
        resetTranscript();
        playSound('click');
    }
    // 3. RETURNING TO HUD
    else if (text.includes('home') || text.includes('main') || text.includes('hud')) {
        setLastCommand("RETURNING_TO_BASE");
        onCommand('NAV', 'HOME');
        resetTranscript();
        playSound('click');
    }
    // 4. POWER PROTOCOLS
    else if (text.includes('shutdown') || text.includes('power down')) {
        setLastCommand("POWER_OFF");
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
    <div className="fixed bottom-4 right-4 flex flex-col items-end pointer-events-none z-50 font-mono">
        
        {/* ERROR BUBBLE */}
        {!isMicrophoneAvailable && (
             <div className="bg-red-950/80 border border-red-500 text-red-200 px-4 py-2 rounded mb-2 flex items-center gap-2 text-[10px] font-bold">
                 <AlertTriangle size={14} /> <span>MIC_SENSOR_FAILURE</span>
             </div>
        )}
        
        {/* TRANSCRIPT BUBBLE */}
        {transcript && (
            <div className="bg-black/90 border border-cyan-500/30 text-cyan-100 px-4 py-3 rounded-lg mb-2 backdrop-blur-xl max-w-sm text-right shadow-[0_0_20px_rgba(6,182,212,0.1)]">
                <span className="text-[9px] text-cyan-600 font-black block tracking-widest uppercase">Input_Stream:</span>
                <span className="text-sm italic text-cyan-300">"{transcript}"</span>
            </div>
        )}

        {/* FEEDBACK BUBBLE */}
        {lastCommand && !listening && (
            <div className="bg-cyan-500/10 border border-cyan-500/50 text-cyan-400 px-4 py-1 rounded-md mb-2 flex items-center gap-2">
                <Zap size={10} className="animate-pulse" />
                <span className="font-black text-[9px] tracking-widest uppercase">{lastCommand}</span>
            </div>
        )}

        {/* HUD MIC TRIGGER */}
        <button 
            onClick={toggleListening}
            className={`
                pointer-events-auto p-4 rounded-full border transition-all duration-500 shadow-lg group
                ${listening 
                    ? 'bg-red-500/20 border-red-500 text-red-500 shadow-[0_0_30px_rgba(239,68,68,0.3)] animate-pulse' 
                    : 'bg-black border-cyan-500/50 text-cyan-500 hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.3)]'
                }
            `}
        >
            {listening ? <Activity size={24} /> : <Mic size={24} className="group-hover:scale-110 transition-transform" />}
        </button>
    </div>
  );
};

export default VoiceHud;
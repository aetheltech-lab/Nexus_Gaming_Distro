import React, { useRef, useEffect, useState } from 'react';
import { X, Zap, Activity } from 'lucide-react';
import * as faceapi from 'face-api.js';

const VisionModule = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  
  const [isInitializing, setIsInitializing] = useState(true);
  const [statusText, setStatusText] = useState("LOADING NEURAL WEIGHTS...");
  const [currentFaceCount, setCurrentFaceCount] = useState(0);
  
  const stableFaceCount = useRef(0);
  const frameCounter = useRef(0);
  const faceMatcherRef = useRef(null); 

  const ipcRenderer = window.require ? window.require('electron').ipcRenderer : null;

  const requestSpeech = (text) => {
      if (ipcRenderer) ipcRenderer.send('vision-speak', text);
  };

  // ⚡ DYNAMIC DATABASE COMPILER
  const loadBiometrics = async () => {
      setStatusText("COMPILING BIOMETRIC DATABASE...");
      const dbString = localStorage.getItem('nexus_personnel_db');
      if (!dbString) return;

      const personnel = JSON.parse(dbString);
      const labeledDescriptors = [];

      for (const person of personnel) {
          if (person.biometricHash) {
              // Convert the saved standard array back to the mathematical Float32Array
              const descriptor = new Float32Array(person.biometricHash);
              // Store both the Name and Title in the label, separated by a double colon
              const label = `${person.name}::${person.title}`;
              labeledDescriptors.push(new faceapi.LabeledFaceDescriptors(label, [descriptor]));
              console.log(`[BIOMETRICS] Loaded hash for: ${person.name}`);
          }
      }

      if (labeledDescriptors.length > 0) {
          // 0.55 makes it slightly stricter so it doesn't falsely ID people
          faceMatcherRef.current = new faceapi.FaceMatcher(labeledDescriptors, 0.55);
          setStatusText("BIOMETRICS COMPILED. AWAITING UPLINK.");
      } else {
          setStatusText("NO BIO-HASHES FOUND IN DATABASE.");
      }
  };

  useEffect(() => {
    const igniteVision = async () => {
      try {
        faceapi.env.monkeyPatch({
          Canvas: HTMLCanvasElement,
          Image: HTMLImageElement,
          ImageData: ImageData,
          Video: HTMLVideoElement,
          createCanvasElement: () => document.createElement('canvas'),
          createImageElement: () => document.createElement('img')
        });

        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri('./models'),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri('./models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('./models')
        ]);
        
        await loadBiometrics(); 

        setStatusText("SECURING OPTICAL UPLINK...");

        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: "user", width: 1280, height: 720 } 
        });
        
        if (videoRef.current) {
            videoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error("Optical System Failure:", error);
        setStatusText("UPLINK FAILED. CHECK LOGS.");
      }
    };

    igniteVision();

    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        videoRef.current.srcObject.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const handleVideoPlay = () => {
    setTimeout(async () => {
      if (!videoRef.current || !canvasRef.current) return;

      setIsInitializing(false);
      setStatusText("OPTICAL UPLINK STABLE. SCANNING...");

      const camWidth = videoRef.current.videoWidth;
      const camHeight = videoRef.current.videoHeight;

      canvasRef.current.width = camWidth;
      canvasRef.current.height = camHeight;
      const displaySize = { width: camWidth, height: camHeight };
      faceapi.matchDimensions(canvasRef.current, displaySize);

      const interval = setInterval(async () => {
        if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) return;

        const detections = await faceapi.detectAllFaces(
          videoRef.current, 
          new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.2 })
        ).withFaceLandmarks(true).withFaceDescriptors();

        const resizedDetections = faceapi.resizeResults(detections, displaySize);
        
        const ctx = canvasRef.current.getContext('2d');
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        
        const results = resizedDetections.map(d => {
            return faceMatcherRef.current 
                ? faceMatcherRef.current.findBestMatch(d.descriptor) 
                : { label: 'unknown', distance: 1.0 };
        });

        results.forEach((result, i) => {
            const box = resizedDetections[i].detection.box;
            // Extract name from our custom label string
            const displayName = result.label === 'unknown' ? 'Unknown Entity' : result.label.split('::')[0];
            const drawBox = new faceapi.draw.DrawBox(box, { 
                label: displayName,
                boxColor: result.label === 'unknown' ? 'red' : 'cyan' 
            });
            drawBox.draw(canvasRef.current);
        });

        const currentCount = detections.length;
        setCurrentFaceCount(currentCount);

        if (currentCount > stableFaceCount.current) {
            if (stableFaceCount.current === 0 && currentCount === 1) {
                const primaryIdentity = results[0]?.label;
                
                // ⚡ DYNAMIC GREETING LOGIC
                if (primaryIdentity && primaryIdentity !== 'unknown') {
                    const [name, title] = primaryIdentity.split('::');
                    requestSpeech(`Visual contact established. Welcome back, ${title} ${name}.`);
                } else {
                    requestSpeech("Visual contact established. Unrecognized entity detected.");
                }
            } else {
                requestSpeech("Sir, I detect an additional presence in the sector.");
            }
            stableFaceCount.current = currentCount;
            frameCounter.current = 0; 
        } 
        else if (currentCount < stableFaceCount.current) {
            frameCounter.current += 1;
            if (frameCounter.current >= 6) {
                if (currentCount === 0) requestSpeech("Visual contact lost. Sector clear.");
                else requestSpeech("An individual has left the optical sector.");
                stableFaceCount.current = currentCount;
                frameCounter.current = 0;
            }
        } else {
            frameCounter.current = 0;
        }
      }, 500); 

    }, 1000); 
  };

  return (
    <div className="w-screen h-screen bg-black/90 border border-cyan-500/30 overflow-hidden flex flex-col">
      <div className="flex justify-between items-center px-4 py-2 border-b border-cyan-500/20 bg-cyan-950/50 select-none font-mono" style={{ WebkitAppRegion: 'drag' }}>
        <div className="flex items-center gap-2">
          <Zap size={14} className={isInitializing ? "text-gray-500 animate-pulse" : "text-cyan-400"} />
          <span className="text-[10px] font-black uppercase tracking-widest text-cyan-100">
            Sentinel_Optical_Grid
          </span>
        </div>
        <button onClick={() => { if (ipcRenderer) ipcRenderer.send('toggle-vision'); }} className="text-gray-400 hover:text-red-400 transition-colors" style={{ WebkitAppRegion: 'no-drag' }}>
          <X size={16} />
        </button>
      </div>

      <div className="relative flex-1 bg-black overflow-hidden group">
        {isInitializing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-30 bg-black/90">
            <div className="w-12 h-12 border-2 border-t-transparent rounded-full animate-spin border-cyan-500"></div>
          </div>
        )}
        <video ref={videoRef} onPlay={handleVideoPlay} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        <canvas ref={canvasRef} className="absolute inset-0 z-10 pointer-events-none w-full h-full" />
      </div>

      <div className="px-4 py-2 text-[9px] flex justify-between items-center uppercase font-mono border-t border-cyan-500/10 bg-cyan-950/20 text-cyan-400">
        <span className="animate-pulse">{statusText}</span>
        <div className="flex items-center gap-2">
            <Activity size={12} />
            <span>Entities Detected: {currentFaceCount}</span>
        </div>
      </div>
    </div>
  );
};

export default VisionModule;
import React, { useState } from 'react';
import { useJarvis } from '../context/JarvisContext';
import * as faceapi from 'face-api.js';

const DatabasePanel = () => {
  const { faceDatabase, deletePerson, updatePerson, addPerson, setActiveMode, playSound, speak } = useJarvis();

  // Mode: 'LIST', 'EDIT', 'ADD'
  const [viewMode, setViewMode] = useState('LIST');
  const [editingIndex, setEditingIndex] = useState(null);
  
  // Form State
  const [formData, setFormData] = useState({ name: '', gender: 'Male', age: '', accessLevel: 'No Access' });
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);

  // 🛡️ CLICK SHIELD
  const blockClicks = (e) => e.stopPropagation();

  // 🎨 CIVIC SOLID STYLE
  const solidWindowStyle = {
    backgroundColor: '#09090b', // zinc-950
    opacity: 1,                 
    zIndex: 60,                 
    position: 'relative',
    borderRadius: '12px'
  };

  // Helper: Open Edit Mode
  const handleEditClick = (index) => {
    const person = faceDatabase[index];
    setFormData({
        name: person.name,
        gender: person.gender || 'Male',
        age: person.age || '',
        accessLevel: person.accessLevel || 'No Access',
        descriptor: person.descriptor // Keep existing biometrics
    });
    setHasBiometrics(!!person.descriptor);
    setEditingIndex(index);
    setViewMode('EDIT');
  };

  // Helper: Open Add Mode
  const handleAddClick = () => {
    setFormData({ name: '', gender: 'Male', age: '', accessLevel: 'No Access' });
    setHasBiometrics(false);
    setViewMode('ADD');
  };

  // Helper: Save
  const handleSave = () => {
    if(!formData.name) return speak("Name is required.");
    
    if (viewMode === 'ADD') {
        addPerson(formData);
    } else {
        updatePerson(editingIndex, formData);
    }
    setViewMode('LIST');
  };

  // PHOTO ANALYSIS LOGIC
  const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsProcessingPhoto(true);
    speak("Analyzing photo for biometric data...");

    try {
        // 1. Load Models (if not already loaded globally)
        const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
            faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL)
        ]);

        // 2. Process Image
        const img = await faceapi.bufferToImage(file);
        const detection = await faceapi.detectSingleFace(img).withFaceLandmarks().withFaceDescriptor();

        if (detection) {
            setFormData(prev => ({ ...prev, descriptor: detection.descriptor }));
            setHasBiometrics(true);
            speak("Face detected and encoded.");
        } else {
            speak("No valid face found in this image.");
        }
    } catch (err) {
        console.error(err);
        speak("Analysis failed.");
    }
    setIsProcessingPhoto(false);
  };

  // Helper: Get Color
  const getAccessColor = (level) => {
    if (level === 'Admin') return 'text-green-500 border-green-500/50 bg-green-500/10';
    if (level === 'Medium') return 'text-orange-500 border-orange-500/50 bg-orange-500/10';
    if (level === 'Missing') return 'text-blue-500 border-blue-500/50 bg-blue-500/10';
    return 'text-gray-400 border-gray-500/50 bg-gray-500/10';
  };

  return (
    // 🌑 CIVIC FULL SCREEN DIMMER
    <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm font-sans">
      
      <div 
        className="w-full max-w-4xl p-4 pointer-events-auto"
        onClick={blockClicks}
      >
        {/* 🧱 THE CIVIC BOX */}
        <div 
           className="border border-zinc-800 shadow-2xl relative overflow-hidden flex flex-col h-[80vh]"
           style={solidWindowStyle}
        >
            {/* Corner Accents */}
            <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-cyan"></div>
            <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-cyan"></div>
            <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-cyan"></div>
            <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-cyan"></div>

            {/* CIVIC HEADER */}
            <div className="flex justify-between items-center px-6 py-5 border-b border-zinc-800 bg-zinc-950 z-10">
                <div className="flex items-center gap-3">
                    <i className="fas fa-database text-blue-500 text-xl"></i>
                    <h2 className="text-zinc-100 font-semibold text-lg tracking-wide uppercase">
                        {viewMode === 'LIST' ? 'Identity Records' : viewMode === 'ADD' ? 'New Entry' : 'Edit Record'}
                    </h2>
                </div>
                <button 
                onClick={() => { playSound('click'); viewMode === 'LIST' ? setActiveMode("HOME") : setViewMode('LIST'); }}
                className="text-zinc-400 hover:text-zinc-100 transition-colors font-medium text-sm"
                >
                    {viewMode === 'LIST' ? 'Close' : 'Back'}
                </button>
            </div>

            {/* --- LIST MODE --- */}
            {viewMode === 'LIST' && (
                <>
                    <div className="px-6 py-4 border-b border-zinc-800 flex justify-between items-center bg-zinc-900/50">
                        <span className="text-zinc-500 font-semibold uppercase tracking-wider text-[11px]">Total Records: {faceDatabase.length}</span>
                        <button 
                            onClick={() => { playSound('click'); handleAddClick(); }}
                            className="px-5 py-2 bg-blue-600 border border-transparent text-white font-bold tracking-wider text-[11px] uppercase rounded-md hover:bg-blue-500 transition-colors shadow-sm"
                        >
                            + Add Manual Entry
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-3 bg-zinc-950">
                        {faceDatabase.length === 0 ? (
                            <div className="text-center text-zinc-600 font-semibold tracking-wider uppercase text-sm mt-20">Database Empty</div>
                        ) : (
                            faceDatabase.map((person, index) => (
                                <div key={index} className={`p-4 border rounded-lg flex justify-between items-center ${getAccessColor(person.accessLevel)}`}>
                                    <div className="flex items-center gap-4">
                                        <div className="w-10 h-10 rounded-full border flex items-center justify-center">
                                            <i className={`fas ${person.descriptor ? 'fa-fingerprint' : 'fa-user'} text-lg`}></i>
                                        </div>
                                        <div>
                                            <div className="font-bold">{person.name.toUpperCase()}</div>
                                            <div className="text-xs opacity-70">{person.gender} | {person.age} | {person.accessLevel}</div>
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        <button onClick={() => handleEditClick(index)} className="w-8 h-8 border rounded hover:bg-white/10"><i className="fas fa-pen text-xs"></i></button>
                                        <button onClick={() => deletePerson(index)} className="w-8 h-8 border border-red-500/50 text-red-500 hover:bg-red-500/20"><i className="fas fa-trash text-xs"></i></button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </>
            )}

            {/* --- EDIT / ADD MODE --- */}
            {viewMode !== 'LIST' && (
                <div className="flex-1 overflow-y-auto p-8 flex flex-col gap-8 bg-zinc-950 custom-scrollbar">
                    
                    {/* 1. PHOTO UPLOAD SECTION */}
                    <div className="p-6 border border-zinc-800 rounded-lg bg-zinc-900/30 text-center">
                        <div className={`w-20 h-20 mx-auto rounded-full border-2 flex items-center justify-center mb-3 ${hasBiometrics ? 'border-green-500 text-green-500 bg-green-500/10' : 'border-zinc-700 text-zinc-500 bg-zinc-800'}`}>
                            {isProcessingPhoto ? <i className="fas fa-circle-notch fa-spin text-2xl"></i> : <i className="fas fa-fingerprint text-3xl"></i>}
                        </div>
                        <div className="font-semibold tracking-wider uppercase text-[11px] mb-4 text-zinc-400">
                            {hasBiometrics ? "Biometric Data Linked" : "No Biometric Data"}
                        </div>
                        
                        <input type="file" id="face-upload" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                        <button 
                            onClick={() => document.getElementById('face-upload').click()}
                            disabled={isProcessingPhoto}
                            className="px-5 py-2.5 bg-zinc-800 border border-zinc-700 rounded-md text-zinc-300 font-bold text-[11px] uppercase tracking-wider hover:bg-zinc-700 hover:text-white transition-colors shadow-sm"
                        >
                            {hasBiometrics ? "Update Photo" : "Upload Photo For Scan"}
                        </button>
                        <div className="text-[11px] text-zinc-500 mt-3 font-medium">
                            * Uploading a clear face photo allows the system to recognize this person in the field.
                        </div>
                    </div>

                    {/* 2. TEXT FIELDS */}
                    <div className="flex flex-col gap-5">
                        <div>
                            <label className="block text-zinc-500 font-semibold tracking-wider text-[11px] uppercase mb-1.5">Full Name</label>
                            <input 
                                type="text" 
                                value={formData.name}
                                onChange={e => setFormData({...formData, name: e.target.value})}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded-md p-3 text-[13px] text-zinc-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 outline-none transition-all"
                                placeholder="Enter Name"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-5">
                            <div>
                                <label className="block text-zinc-500 font-semibold tracking-wider text-[11px] uppercase mb-1.5">Gender</label>
                                <select 
                                    value={formData.gender}
                                    onChange={e => setFormData({...formData, gender: e.target.value})}
                                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md p-3 text-[13px] text-zinc-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 outline-none transition-all appearance-none"
                                >
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-zinc-500 font-semibold tracking-wider text-[11px] uppercase mb-1.5">Age</label>
                                <input 
                                    type="number" 
                                    value={formData.age}
                                    onChange={e => setFormData({...formData, age: e.target.value})}
                                    className="w-full bg-zinc-900 border border-zinc-800 rounded-md p-3 text-[13px] text-zinc-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 outline-none transition-all"
                                    placeholder="00"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-zinc-500 font-semibold tracking-wider text-[11px] uppercase mb-1.5">Access Level</label>
                            <select 
                                value={formData.accessLevel}
                                onChange={e => setFormData({...formData, accessLevel: e.target.value})}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded-md p-3 text-[13px] text-zinc-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 outline-none transition-all appearance-none"
                            >
                                <option value="No Access">No Access (Grey)</option>
                                <option value="Medium">Medium (Orange)</option>
                                <option value="Admin">Admin (Green)</option>
                                <option value="Missing">Missing Person (Blue)</option>
                            </select>
                        </div>
                    </div>

                    {/* SAVE BUTTON */}
                    <button 
                        onClick={handleSave}
                        className="mt-2 w-full py-3.5 bg-blue-600 text-white font-bold tracking-widest uppercase text-[12px] rounded-md hover:bg-blue-500 transition-colors shadow-sm"
                    >
                        Save Record
                    </button>
                </div>
            )}
        </div>
      </div>
    </div>
  );
};

export default DatabasePanel;
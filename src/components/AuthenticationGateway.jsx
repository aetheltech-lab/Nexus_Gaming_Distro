import React, { useState } from 'react';
import { Lock, Mail, Key, Shield, Zap, AlertTriangle, UserPlus, LogIn } from 'lucide-react';
import { auth, db } from '../firebaseConfig';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';

const AuthenticationGateway = () => {
    const [isLogin, setIsLogin] = useState(true);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleAuthenticate = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            if (isLogin) {
                await signInWithEmailAndPassword(auth, email, password);
            } else {
                const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                // Initialize the user's secure cloud document on registration
                await setDoc(doc(db, 'users', userCredential.user.uid), {
                    isProUser: false,
                    proExpiryDate: 0,
                    accountCreated: new Date().toISOString()
                }, { merge: true });
            }
        } catch (err) {
            console.error("[AUTH_FRACTURE]:", err);
            setError(err.message.replace('Firebase: ', ''));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#050505] font-sans relative overflow-hidden select-none pointer-events-auto" data-solid="true">
            
            {/* SPATIAL BACKGROUND LAYER: Glowing orbs and subtle noise for 3D depth */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-cyan-600/10 rounded-full blur-[120px] pointer-events-none"></div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-purple-600/10 rounded-full blur-[100px] pointer-events-none"></div>
            
            {/* SPATIAL FLOATING GLASS CARD */}
            <div className="relative z-10 w-full max-w-md bg-white/[0.03] border border-white/[0.08] rounded-[2rem] p-10 shadow-[0_20px_50px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-3xl transform hover:scale-[1.01] transition-transform duration-500">
                
                <div className="flex flex-col items-center mb-10">
                    <div className="w-16 h-16 rounded-full bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center mb-5 shadow-[0_0_30px_rgba(6,182,212,0.2),inset_0_2px_10px_rgba(255,255,255,0.1)] backdrop-blur-md">
                        <Shield className="text-cyan-300 drop-shadow-[0_0_8px_rgba(6,182,212,0.8)]" size={32} />
                    </div>
                    <h1 className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-b from-white to-white/60 tracking-[0.2em] uppercase drop-shadow-sm">Nexus OS</h1>
                    <p className="text-[10px] text-cyan-400/80 font-bold uppercase tracking-[0.3em] mt-2">Encrypted Access Terminal</p>
                </div>

                {error && (
                    <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 backdrop-blur-md rounded-xl flex items-center gap-3 text-red-400 text-[11px] font-bold uppercase tracking-wider shadow-inner">
                        <AlertTriangle size={16} className="shrink-0" />
                        <p className="leading-relaxed">{error}</p>
                    </div>
                )}

                <form onSubmit={handleAuthenticate} className="space-y-6">
                    <div>
                        <label className="block text-[10px] font-bold text-white/50 uppercase tracking-widest mb-2 ml-1">Operator Email</label>
                        <div className="relative group">
                            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-cyan-400 transition-colors" size={18} />
                            <input 
                                type="email" 
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded-xl pl-12 pr-4 py-3.5 text-[13px] text-zinc-200 outline-none focus:border-cyan-500/50 focus:bg-white/5 transition-all font-mono shadow-inner backdrop-blur-md"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        {/* ⚡ LABEL CORRECTED TO 'PASSWORD' */}
                        <label className="block text-[10px] font-bold text-white/50 uppercase tracking-widest mb-2 ml-1">Password</label>
                        <div className="relative group">
                            <Key className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-cyan-400 transition-colors" size={18} />
                            <input 
                                type="password" 
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded-xl pl-12 pr-4 py-3.5 text-[13px] text-zinc-200 outline-none focus:border-cyan-500/50 focus:bg-white/5 transition-all font-mono shadow-inner backdrop-blur-md"
                                required
                            />
                        </div>
                    </div>

                    <div className="pt-2 space-y-4">
                        {/* PRIMARY ACTION BUTTON */}
                        <button 
                            type="submit" 
                            disabled={loading}
                            className="w-full bg-gradient-to-r from-cyan-600/80 to-cyan-500/80 hover:from-cyan-500 hover:to-cyan-400 text-white border border-cyan-300/30 py-3.5 rounded-xl text-[12px] font-black uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(6,182,212,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-md flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? <span className="animate-pulse">Authenticating...</span> : (
                                <>
                                    {isLogin ? <Lock size={16} /> : <Zap size={16} />}
                                    {isLogin ? 'Initiate Uplink' : 'Register Operator'}
                                </>
                            )}
                        </button>

                        {/* ⚡ SECONDARY SPATIAL TOGGLE BUTTON */}
                        <button 
                            type="button"
                            onClick={() => { setIsLogin(!isLogin); setError(''); }}
                            className={`w-full py-3.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all shadow-sm backdrop-blur-md flex items-center justify-center gap-2 border ${
                                isLogin 
                                ? 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.15)]' 
                                : 'bg-zinc-800/30 hover:bg-zinc-700/50 text-zinc-300 border-white/10'
                            }`}
                        >
                            {isLogin ? (
                                <><UserPlus size={16} /> Create Account</>
                            ) : (
                                <><LogIn size={16} /> Back to Login</>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AuthenticationGateway;
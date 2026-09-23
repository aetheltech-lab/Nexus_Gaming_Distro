import React, { useState } from 'react';

const MomentoAuth = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleEmailLogin = (e) => {
    e.preventDefault();
    console.log('[MOMENTO_AUTH] Mock email login:', email);
    // Add logic here later for Firebase auth
    if(onLoginSuccess) onLoginSuccess({ email });
  };

  const handleSocialLogin = (provider) => {
    console.log(`[MOMENTO_AUTH] Mock social login: ${provider}`);
    // Add logic here later for social auth
    if(onLoginSuccess) onLoginSuccess({ provider });
  };

  return (
    <div className="flex flex-col items-center justify-center p-8 bg-zinc-900 rounded-lg shadow-xl border border-zinc-800 font-sans max-w-sm w-full mx-auto mt-20">
      <h2 className="text-2xl font-bold mb-6 text-white uppercase tracking-wider">Momento Login</h2>
      
      <form onSubmit={handleEmailLogin} className="w-full space-y-4 mb-6">
        <input 
          type="email" 
          placeholder="Enter your email" 
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full p-3 bg-zinc-950 border border-zinc-800 text-zinc-300 rounded-md focus:outline-none focus:border-blue-500 text-[13px]"
          required
        />
        <input 
          type="password" 
          placeholder="Password" 
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full p-3 bg-zinc-950 border border-zinc-800 text-zinc-300 rounded-md focus:outline-none focus:border-blue-500 text-[13px]"
          required
        />
        <button type="submit" className="w-full py-3 bg-blue-600 text-white font-bold uppercase rounded-md hover:bg-blue-500 transition-all text-xs tracking-widest">
          Login via Email
        </button>
      </form>

      <div className="w-full flex items-center mb-6">
        <div className="flex-grow border-t border-zinc-800"></div>
        <span className="mx-4 text-xs text-zinc-500 uppercase tracking-widest">or continue with</span>
        <div className="flex-grow border-t border-zinc-800"></div>
      </div>

      <div className="w-full grid grid-cols-3 gap-3">
        {['google', 'facebook', 'instagram'].map(provider => (
          <button 
            key={provider} 
            onClick={() => handleSocialLogin(provider)}
            className="py-2.5 px-4 bg-zinc-950 border border-zinc-800 text-zinc-400 capitalize text-xs rounded-md hover:border-zinc-700 hover:text-zinc-200 transition-all tracking-wider"
          >
            {provider}
          </button>
        ))}
      </div>
    </div>
  );
};

export default MomentoAuth;
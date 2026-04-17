import React from 'react';

const NeonButton = () => {
  return (
    <div className="flex items-center justify-center p-4">
      <button className="
        relative px-8 py-3 
        font-mono text-lg font-bold text-cyan-400 
        uppercase tracking-widest
        border-2 border-cyan-500 
        rounded-md bg-transparent 
        transition-all duration-300 ease-in-out
        hover:bg-cyan-500 hover:text-black 
        hover:shadow-[0_0_25px_rgba(6,182,212,0.8)] 
        active:translate-y-1 
        focus:outline-none
        before:content-[''] before:absolute before:top-0 before:left-0 before:w-full before:height-full before:bg-cyan-500 before:opacity-0 hover:before:opacity-10 before:transition-opacity
      ">
        Level 2 Online
      </button>
    </div>
  );
};

export default NeonButton;

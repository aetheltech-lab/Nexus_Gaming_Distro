import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNexus } from '../context/NexusContext';

/**
 * OnboardingTour Component
 * 
 * @param {Array} steps - [{ title, description, targetId }]
 * @param {Function} onComplete - Callback when tour ends or is skipped
 */
const OnboardingTour = ({ steps = [], onComplete }) => {
  const { speak } = useNexus();
  const [currentStep, setCurrentStep] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, isAbove: false }); 

  const updatePosition = useCallback(() => {
    if (steps.length === 0) return;
    const targetId = steps[currentStep]?.targetId;
    const element = document.getElementById(targetId);

    if (element) {
      const rect = element.getBoundingClientRect();
      
      const spaceBelow = window.innerHeight - rect.bottom;
      const isAbove = spaceBelow < 300; 

      setCoords({
        top: isAbove ? rect.top + window.scrollY - 20 : rect.bottom + window.scrollY + 20,
        left: rect.left + window.scrollX + rect.width / 2,
        isAbove
      });

      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('ring-4', 'ring-blue-500', 'ring-opacity-50', 'transition-all');
      return () => {
        element.classList.remove('ring-4', 'ring-blue-500', 'ring-opacity-50');
      };
    } else {
      setCoords({
        top: window.innerHeight / 2,
        left: window.innerWidth / 2,
        isAbove: false
      });
    }
  }, [currentStep, steps]);

  useEffect(() => {
    const cleanup = updatePosition();
    
    if (steps[currentStep]) {
      speak(steps[currentStep].description);
    }

    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      if (cleanup) cleanup();
    };
  }, [currentStep, updatePosition, speak, steps]);

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(prev => prev + 1);
    } else {
      onComplete?.();
    }
  };

  const handleSkip = () => {
    onComplete?.();
  };

  if (steps.length === 0) return null;

  const step = steps[currentStep];

  return (
    <div className="fixed inset-0 z-[150] pointer-events-none font-sans">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, scale: 0.9, y: coords.isAbove ? '-90%' : '10%', x: '-50%' }}
          animate={{ opacity: 1, scale: 1, y: coords.isAbove ? '-100%' : '0%', x: '-50%' }}
          exit={{ opacity: 0, scale: 0.9, y: coords.isAbove ? '-90%' : '10%', x: '-50%' }}
          style={{ 
            top: coords.top, 
            left: coords.left,
            position: 'absolute'
          }}
          className="pointer-events-auto w-80 p-6 rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl text-zinc-100"
        >
          <div className="mb-4">
            <span className="text-[11px] uppercase font-bold tracking-wider text-blue-500 mb-1 block">
              Step {currentStep + 1} of {steps.length}
            </span>
            <h3 className="text-lg font-bold text-white tracking-wide">
              {step.title}
            </h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed mb-6 font-medium">
            {step.description}
          </p>

          <div className="flex items-center justify-between">
            <button
              onClick={handleSkip}
              className="text-[12px] font-semibold text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors duration-200"
            >
              Skip Tour
            </button>
            <button
              onClick={handleNext}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-[12px] uppercase tracking-wider font-bold rounded-md transition-all duration-200 shadow-sm active:scale-95"
            >
              {currentStep === steps.length - 1 ? 'Finish' : 'Next'}
            </button>
          </div>

          {coords.isAbove ? (
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 rotate-45 border-b border-r border-zinc-800 bg-zinc-950" />
          ) : (
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 rotate-45 border-t border-l border-zinc-800 bg-zinc-950" />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default OnboardingTour;
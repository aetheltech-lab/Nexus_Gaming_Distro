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
  // ⚡ Added 'isAbove' to track orientation state
  const [coords, setCoords] = useState({ top: 0, left: 0, isAbove: false }); 

  const updatePosition = useCallback(() => {
    if (steps.length === 0) return;
    const targetId = steps[currentStep]?.targetId;
    const element = document.getElementById(targetId);

    if (element) {
      const rect = element.getBoundingClientRect();
      
      // ⚡ SMART COLLISION DETECTION
      // Calculate how much space is left below the element. 
      // If there is less than 300px, flip the tooltip to render ABOVE the element.
      const spaceBelow = window.innerHeight - rect.bottom;
      const isAbove = spaceBelow < 300; 

      setCoords({
        top: isAbove ? rect.top + window.scrollY - 20 : rect.bottom + window.scrollY + 20,
        left: rect.left + window.scrollX + rect.width / 2,
        isAbove
      });

      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Add a temporary highlight effect to the target
      element.classList.add('ring-4', 'ring-cyan-500', 'ring-opacity-50', 'transition-all');
      return () => {
        element.classList.remove('ring-4', 'ring-cyan-500', 'ring-opacity-50');
      };
    } else {
      // Fallback to center screen if element not found
      setCoords({
        top: window.innerHeight / 2,
        left: window.innerWidth / 2,
        isAbove: false
      });
    }
  }, [currentStep, steps]);

  useEffect(() => {
    const cleanup = updatePosition();
    
    // Speak the current step description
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
    <div className="fixed inset-0 z-[50] pointer-events-none">
      {/* Dimmed Overlay */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/20 backdrop-blur-[2px]"
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          // ⚡ DYNAMIC ANIMATION: Transforms upward (-100%) if rendering above the target
          initial={{ opacity: 0, scale: 0.9, y: coords.isAbove ? '-90%' : '10%', x: '-50%' }}
          animate={{ opacity: 1, scale: 1, y: coords.isAbove ? '-100%' : '0%', x: '-50%' }}
          exit={{ opacity: 0, scale: 0.9, y: coords.isAbove ? '-90%' : '10%', x: '-50%' }}
          style={{ 
            top: coords.top, 
            left: coords.left,
            position: 'absolute'
          }}
          className="pointer-events-auto w-80 p-6 rounded-xl border border-cyan-500/50 bg-black/40 backdrop-blur-md shadow-[0_0_20px_rgba(6,182,212,0.2)] text-white"
        >
          {/* Header */}
          <div className="mb-4">
            <span className="text-[10px] uppercase tracking-widest text-cyan-400 font-bold">
              Step {currentStep + 1} of {steps.length}
            </span>
            <h3 className="text-xl font-bold bg-gradient-to-r from-white to-cyan-300 bg-clip-text text-transparent">
              {step.title}
            </h3>
          </div>

          {/* Description */}
          <p className="text-sm text-gray-300 leading-relaxed mb-6">
            {step.description}
          </p>

          {/* Actions */}
          <div className="flex items-center justify-between">
            <button
              onClick={handleSkip}
              className="text-xs text-gray-500 hover:text-white transition-colors duration-200"
            >
              Skip Tour
            </button>
            <button
              onClick={handleNext}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-bold rounded-md transition-all duration-200 shadow-[0_0_10px_rgba(6,182,212,0.4)] active:scale-95"
            >
              {currentStep === steps.length - 1 ? 'Finish' : 'Next'}
            </button>
          </div>

          {/* ⚡ DYNAMIC TOOLTIP ARROW: Flips position based on orientation */}
          {coords.isAbove ? (
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 rotate-45 border-b border-r border-cyan-500/50 bg-black/40 backdrop-blur-md" />
          ) : (
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 rotate-45 border-t border-l border-cyan-500/50 bg-black/40 backdrop-blur-md" />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default OnboardingTour;
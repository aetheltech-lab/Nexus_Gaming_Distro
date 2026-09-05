import React from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[NEXUS SHIELD DETECTED A FRACTURE]:", error, errorInfo);
    this.setState({ errorInfo: error });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black p-6 font-mono text-cyan-500">
            <ShieldAlert size={64} className="text-red-500 mb-6 drop-shadow-[0_0_15px_rgba(239,68,68,0.5)] animate-pulse" />
            <h2 className="text-2xl font-black uppercase tracking-widest text-white mb-2">Module Fracture Detected</h2>
            <p className="text-xs text-gray-400 uppercase tracking-widest mb-8 text-center max-w-md">An async interval or memory suspension caused this component to fail. The matrix remains online.</p>
            <button 
                onClick={() => window.location.reload()} 
                className="flex items-center gap-2 px-6 py-3 bg-red-900/30 border border-red-500 text-red-400 font-black uppercase tracking-widest rounded hover:bg-red-600 hover:text-white transition-all shadow-[0_0_15px_rgba(239,68,68,0.3)]"
            >
                <RefreshCw size={18} /> Reboot Module
            </button>
        </div>
      );
    }
    return this.props.children; 
  }
}

export default ErrorBoundary;
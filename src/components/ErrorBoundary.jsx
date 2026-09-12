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
        <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-950 p-6 font-sans text-zinc-300">
            <ShieldAlert size={60} className="text-red-500 mb-5" />
            <h2 className="text-lg font-semibold uppercase tracking-wider text-zinc-100 mb-2">Module Fracture Detected</h2>
            <p className="text-[13px] text-zinc-400 font-medium mb-8 text-center max-w-md leading-relaxed">
              An async interval or memory suspension caused this component to fail. The core system remains online.
            </p>
            <button 
                onClick={() => window.location.reload()} 
                className="flex items-center gap-2 px-6 py-2.5 bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold uppercase tracking-wider text-[12px] rounded-md hover:bg-red-600 hover:border-red-600 hover:text-white transition-all shadow-sm"
            >
                <RefreshCw size={16} /> Reboot Module
            </button>
        </div>
      );
    }
    return this.props.children; 
  }
}

export default ErrorBoundary;
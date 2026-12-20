import React from 'react';
import {RotateCcw} from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {hasError: false, errorMessage: ''};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('RBUI runtime error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      localStorage.removeItem('rbui_autosave_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen w-screen flex items-center justify-center bg-[#1c1916] text-[#f4efe8] p-6">
        <div className="w-full max-w-md bg-[#24201b] border border-[#f4efe8]/16 rounded-2xl p-7 text-center space-y-4 shadow-2xl">
          <h1 className="font-display text-2xl font-medium text-[#f6f1e8]">
            Something interrupted the assembly
          </h1>
          <p className="text-sm text-[#cbbda9] leading-relaxed">
            Your progress is safe on this device. Reload to return to the Wall of Faces.
          </p>
          {this.state.errorMessage && (
            <p className="text-xs font-mono-num text-[#a89b89] bg-[#1a1713] rounded-lg px-3 py-2 break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-sm hover:bg-[#e7b476] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Game
            </button>
            <button
              onClick={this.handleResetAndReload}
              className="py-2 text-xs text-[#cbbda9] hover:text-[#f4efe8] cursor-pointer"
            >
              Clear current save and start fresh
            </button>
          </div>
        </div>
      </div>
    );
  }
}

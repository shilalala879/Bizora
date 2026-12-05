import {Component, type ErrorInfo, type ReactNode} from 'react';
import {AlertTriangle, RefreshCw} from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Bizora ErrorBoundary caught error:', error, info);
  }

  private getFriendlyDescription(): string {
    try {
      const parsed = JSON.parse(this.state.errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return `Firestore permission check blocked a ${parsed.operationType ?? 'data'} operation${parsed.path ? ` on "${parsed.path}"` : ''}. Verify your account is signed in and owns this resource.`;
        }
        return parsed.error;
      }
    } catch {
      // Plain error message
    }
    return this.state.errorMessage;
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="bizora-canvas flex min-h-screen items-center justify-center px-6 py-12 text-[var(--text)]">
        <div className="bizora-panel-strong w-full max-w-lg border border-rose-500/35 p-8">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-[#FF5C7A]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-[var(--text)]">
                Something went wrong
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                {this.getFriendlyDescription()}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="bizora-btn-primary mt-5 inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Reload Bizora</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

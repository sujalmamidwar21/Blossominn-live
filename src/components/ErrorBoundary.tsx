import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { formatReadableError } from '../lib/firestoreErrors';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: formatReadableError(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 text-[#171412] dark:bg-[#0E0D0C] dark:text-[#F5F2EC]">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm dark:border-stone-800 dark:bg-stone-900">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#C59B43]" />
            <h1 className="mt-4 font-display text-2xl font-semibold">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
              {this.state.message || 'An unexpected error occurred while syncing with Cloud Firestore.'}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#171412] px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 dark:bg-[#C59B43] dark:text-stone-950"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload Application</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

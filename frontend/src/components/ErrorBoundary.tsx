import React from 'react';

/** If a screen fails to draw, say so and offer a reload instead of leaving a blank page. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-screen flex-col items-center justify-center bg-pvpsit-bg text-center px-6">
        <h1 className="text-lg font-bold text-pvpsit-dark">Something went wrong on this screen</h1>
        <p className="text-sm text-slate-500 mt-2">Saved attendance is not affected.</p>
        <button
          onClick={() => window.location.assign('/dashboard')}
          className="mt-4 px-5 py-2 text-sm font-semibold text-white bg-pvpsit-blue rounded-lg"
        >
          Reload
        </button>
      </div>
    );
  }
}

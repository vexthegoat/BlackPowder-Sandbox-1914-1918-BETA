import React from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import type { CrashReport } from '../game/types';

interface CrashOverlayProps {
  report: CrashReport;
  onRecover: () => void;
  onClearField: () => void;
  onMainMenu: () => void;
}

export function CrashOverlay({
  report,
  onRecover,
  onClearField,
  onMainMenu,
}: CrashOverlayProps) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="crash-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0d0f]/92 p-6"
    >
      <div className="w-full max-w-xl border border-[#b83b2b]/60 bg-[#171a1e] p-6 shadow-2xl">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-[#b83b2b]/20 text-[#e05a47]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="crash-title"
              className="font-display text-2xl font-bold tracking-wide text-[#eae4d7]"
            >
              Simulation Fault Intercepted
            </h2>
            <p className="mt-1 text-sm text-[#a6a095]">
              Source: {report.source.toUpperCase()} · {report.timestamp}
            </p>
          </div>
        </div>

        <div className="mt-4 border border-[#2a2f36] bg-[#0f1114] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#e05a47]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="truncate">{report.message}</span>
          </div>
          {report.stack && (
            <pre className="font-mono-tabular mt-3 max-h-40 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-[#959086]">
              {report.stack}
            </pre>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onMainMenu}
            className="whitespace-nowrap border border-[#3a4048] bg-[#21252b] px-4 py-2 text-sm font-medium text-[#eae4d7] transition-colors hover:bg-[#2a2f36]"
          >
            Return to Menu
          </button>
          <button
            type="button"
            onClick={onClearField}
            className="inline-flex items-center gap-2 whitespace-nowrap border border-[#6e5630] bg-[#2a2318] px-4 py-2 text-sm font-medium text-[#e5c17d] transition-colors hover:bg-[#382e1f]"
          >
            <Trash2 className="h-4 w-4" />
            Reset Battlefield
          </button>
          <button
            type="button"
            onClick={onRecover}
            className="inline-flex items-center gap-2 whitespace-nowrap bg-[#c29b57] px-4 py-2 text-sm font-semibold text-[#111315] transition-colors hover:bg-[#d4ad67]"
          >
            <RotateCcw className="h-4 w-4" />
            Recover Session
          </button>
        </div>
      </div>
    </div>
  );
}

interface BoundaryProps {
  children: React.ReactNode;
  onCrash: (report: CrashReport) => void;
}

interface BoundaryState {
  hasError: boolean;
}

export class CrashErrorBoundary extends React.Component<
  BoundaryProps,
  BoundaryState
> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    this.props.onCrash({
      id: `react-${Date.now()}`,
      message: error.message || 'Unhandled React rendering fault',
      stack: error.stack,
      source: 'react',
      timestamp: new Date().toLocaleTimeString(),
    });
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

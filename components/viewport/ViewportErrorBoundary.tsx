'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Isolates WebGL / Three.js runtime errors so Terra Studio controls,
 * saved worlds, and configuration exports remain accessible even if the GPU fails.
 */
export class ViewportErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected 3D rendering error occurred.',
    };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Kept silent in production UI; user receives actionable recovery controls below.
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-[var(--terra-java-deep)] px-6 text-center">
          <p className="font-telemetry text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase">
            3D Viewport Recovery
          </p>
          <h2 className="font-editorial text-3xl font-light text-[var(--terra-cream)]">
            Unable to render 3D terrain
          </h2>
          <p className="max-w-md text-xs leading-relaxed text-[var(--terra-text-secondary)]">
            {this.state.message} Your current world configuration is preserved and can still be
            saved or exported.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="cursor-pointer rounded-full bg-[var(--terra-cream)] px-6 py-2 font-telemetry text-[10px] tracking-[0.2em] text-[var(--terra-java)] uppercase transition-colors hover:bg-[var(--terra-cerulean)]"
          >
            Retry Viewport
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

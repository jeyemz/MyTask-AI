import React, { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { hasError: boolean; errorMessage: string };

export class ProjectRouteErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || "Unknown route error" };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    console.error("ProjectRouteErrorBoundary caught:", error);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="max-w-3xl mx-auto bg-white border border-red-200 rounded-2xl p-6 text-red-700">
          <h2 className="text-xl font-bold mb-2">Project page failed to render</h2>
          <p className="text-sm break-words">{this.state.errorMessage}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

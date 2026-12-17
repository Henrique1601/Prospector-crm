import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Erro inesperado ao renderizar este módulo."
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ProspectorCRM ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="error-banner" role="alert" style={{ display: "grid", gap: "8px", padding: "16px" }}>
        <strong>{this.props.fallbackTitle || "Não foi possível exibir esta seção"}</strong>
        <span style={{ opacity: 0.85, fontSize: "0.9rem" }}>{this.state.message}</span>
        <div>
          <button
            type="button"
            className="ghost"
            onClick={() => this.setState({ hasError: false, message: "" })}
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }
}

// Catches a failure in a lazily loaded view (for example the 3D graph) and lets the app fall back.
import { Component, type ReactNode } from 'react'

export default class ErrorBoundary extends Component<{ onError: (e: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { this.props.onError(e) }
  render() { return this.state.failed ? null : this.props.children }
}

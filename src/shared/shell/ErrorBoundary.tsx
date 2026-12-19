import React, { type ErrorInfo, type ReactNode } from 'react'
import { report } from '@/shared/lib/report'
import { Button } from '@/shared/ds'

// The app's last line: a render error anywhere below shows "Something broke. Reload" in place of a blank page, and
// goes to src/shared/lib/report with React's component stack.

type State = { failed: boolean }

export class ErrorBoundary extends React.Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    report(error, info.componentStack ? `component stack:${info.componentStack}` : '')
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="ff">
        <div role="alert" className="ff-canvas flex min-h-dvh items-center justify-center px-4 text-ff-text">
          <div className="flex items-center gap-3 border border-ff-line2 bg-ff-panel py-2 ps-3 pe-2 text-12.5 text-ff-text2">
            <span>Something broke.</span>
            <Button onClick={() => window.location.reload()}>Reload</Button>
          </div>
        </div>
      </div>
    )
  }
}

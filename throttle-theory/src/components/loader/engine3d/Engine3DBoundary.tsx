import { Component } from 'react'
import type { ReactNode } from 'react'

interface Props {
  /** Called once if the 3D engine cannot be shown at all. */
  onError: () => void
  children: ReactNode
}

/**
 * The 3D engine is a lazily loaded chunk. If that chunk fails to download (a
 * dropped connection, a stale deploy) the import rejects, React rethrows it
 * during render, and with no boundary the WHOLE site unmounts to a blank page.
 * This catches it and hands back to the loader, which puts the 2D engine on.
 */
export default class Engine3DBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

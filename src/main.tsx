import React, { Component, type ReactNode } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Vangt render-crashes op: toon de foutmelding in beeld вместо een wit scherm.
class SchermFout extends Component<{ children: ReactNode }, { fout: string | null }> {
  state: { fout: string | null } = { fout: null }
  static getDerivedStateFromError(e: unknown) { return { fout: String((e as Error)?.message || e) } }
  componentDidCatch(e: unknown) { console.error('Render-fout:', e) }
  render() {
    if (this.state.fout) return (
      <div style={{ padding: 24, fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
        <strong>Er ging iets mis bij het renderen — hier is de foutmelding:</strong>
        <pre style={{ color: '#8a2d2d' }}>{this.state.fout}</pre>
        <button onClick={() => this.setState({ fout: null })} style={{ padding: '8px 16px', cursor: 'pointer' }}>Opnieuw proberen</button>
      </div>
    )
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SchermFout>
      <App />
    </SchermFout>
  </React.StrictMode>,
)

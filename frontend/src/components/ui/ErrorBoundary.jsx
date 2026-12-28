import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

/** Keeps one broken section from blanking the whole page: shows a note and a way to try again. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Raven section failed', error, info.componentStack);
  }

  componentDidUpdate(prev) {
    // Moving to another tab or profile gets a fresh start
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  retry = () => {
    if (this.state.error?.needsReload) window.location.reload();
    else this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className={`panel rounded-2xl p-6 flex flex-col items-start gap-2 ${
        this.props.floating ? 'fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-[110] shadow-2xl' : ''}`}>
        <div className="flex items-center gap-2 font-serif text-lg font-semibold text-ink">
          <AlertTriangle className="w-5 h-5 text-warn" aria-hidden="true" /> This section couldn't be shown
        </div>
        <p className="text-[13px] text-muted max-w-xl">
          Something in the data or the page broke it. The rest of Raven still works. If it keeps happening, please report it
          with a link to this page.
        </p>
        <div className="flex gap-4 text-[13px]">
          <button onClick={this.retry} className="link">Try again</button>
          <a href="https://github.com/kart747/Raven/issues/new" target="_blank" rel="noopener noreferrer" className="link">Report the problem</a>
        </div>
      </div>
    );
  }
}

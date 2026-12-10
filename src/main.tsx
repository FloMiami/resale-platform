import './boot/first';
import { render } from 'preact';

function App() {
  return <main><h1>Flip Tracker</h1><p>Setting up.</p></main>;
}
render(<App />, document.getElementById('app')!);

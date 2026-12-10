// Entry. boot/first.ts must stay the first import: it strips the key from the URL before anything else.
import { bootFragment } from './boot/first';
import { render } from 'preact';
import { App } from './app';
import './ui/styles.css';

render(<App frag={bootFragment} />, document.getElementById('app')!);

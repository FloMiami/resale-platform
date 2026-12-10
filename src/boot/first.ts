// The first module that runs (spec C-6, AC-11, AC-19). It must stay tiny and import nothing heavy:
// 1) frame-buster: reveal the page only when it is the top-level window;
// 2) read the #k= fragment and strip it from the address bar before any other code (and long
//    before the Firebase SDK, which is only loaded later by dynamic import) can see it.
import { parseFragment, type FragmentParse } from '../crypto/link';

if (window.top === window.self) document.documentElement.classList.add('top-ok');

export const bootFragment: FragmentParse = parseFragment(location.hash);
if (location.hash !== '') history.replaceState(history.state, '', location.pathname + location.search);

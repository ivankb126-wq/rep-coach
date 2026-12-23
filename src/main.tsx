import { render } from 'preact';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/space-grotesk/700.css';
import './styles.css';
import { App } from './App';
import { keepStorage, startServiceWorker } from './lib/pwa';

render(<App />, document.getElementById('app')!);
void startServiceWorker();
keepStorage();

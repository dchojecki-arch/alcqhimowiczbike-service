import './setup';
import '@fontsource-variable/instrument-sans/standard.css';
import '../src/ui/styles.css';
import './mini.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MiniApp } from './MiniApp';

createRoot(document.getElementById('root')!).render(<StrictMode><MiniApp /></StrictMode>);

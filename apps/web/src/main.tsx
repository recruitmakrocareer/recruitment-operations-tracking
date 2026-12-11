import { createRoot } from 'react-dom/client';
import App from './App';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import '@fontsource/noto-sans-thai/400.css';
import '@fontsource/noto-sans-thai/500.css';
import '@fontsource/noto-sans-thai/600.css';
import '@fontsource/noto-sans-thai/700.css';
import './theme.css';
import './tailwind.css';
import './styles.css';
import { wantsV2 } from './dashboard-v2/gate';
const root = document.getElementById('root')!;
// Dashboard V2 prototype (mock data only): decided BEFORE V1 renders, so V2 never triggers V1's /api calls. Dev / preview builds only (see dashboard-v2/gate.ts).
if (wantsV2(location.search, location.hash, import.meta.env)) void import('./dashboard-v2/mount').then(m => m.mountV2(root));
else createRoot(root).render(<TooltipProvider delayDuration={200}><App /><Toaster /></TooltipProvider>);

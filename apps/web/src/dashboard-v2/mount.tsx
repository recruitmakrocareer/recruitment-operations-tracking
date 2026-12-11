import { createRoot } from 'react-dom/client';
import { TooltipProvider } from '@/components/ui/tooltip';
import './v2.css';
import { V2App } from './V2App';
export function mountV2(el: HTMLElement) { createRoot(el).render(<TooltipProvider delayDuration={200}><V2App /></TooltipProvider>); }

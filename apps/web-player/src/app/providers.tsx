'use client';
import { MeProvider } from '@/components/MeProvider';
export default function Providers({ children }: { children: React.ReactNode }) { return <MeProvider>{children}</MeProvider>; }

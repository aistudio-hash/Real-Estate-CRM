import type { ReactNode } from 'react';
import { AppShell } from './AppShell';
import { RequireAuth } from './guards';

/** Signed-in area: sign-in check, then the shell around the page. */
export const Frame = ({ children }: { children: ReactNode }) => <RequireAuth><AppShell>{children}</AppShell></RequireAuth>;

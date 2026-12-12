'use client';
import { Navigate } from '@/lib/router';

/** Anything outside the app's routes goes to sign-in, as before. */
export default function NotFound() {
  return <Navigate to="/login" replace />;
}

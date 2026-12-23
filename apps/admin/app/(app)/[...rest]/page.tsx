import { NotFound } from '@/screens';

// Unknown paths inside the app say "Page not found" in the shell (signed-out people are sent to sign-in).
export const generateStaticParams = () => (process.env.NEXT_PUBLIC_EXPORT === '1' ? [{ rest: ['not-found'] }] : []);

export default function Page() {
  return <NotFound />;
}

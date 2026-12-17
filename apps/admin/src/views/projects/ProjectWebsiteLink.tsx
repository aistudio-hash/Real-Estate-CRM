import { Copy, ExternalLink } from 'lucide-react';
import { Globe } from '@/components/ui/icons';
import { Card, CardBody } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';

/** The project's published landing page: its address to share, and the form on it sends leads here. */
export function ProjectWebsiteLink({ path }: { path: string }) {
  const url = `${window.location.origin}${path}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast({ tone: 'success', title: 'Website link copied' }); }
    catch { toast({ tone: 'error', title: 'Couldn’t copy', body: 'Select the link and copy it instead.' }); }
  };
  return (
    <Card><CardBody className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Globe className="size-5 text-fg-muted" aria-hidden />
        <h2 className="font-semibold">Project website</h2>
        <Badge tone="success">Live</Badge>
      </div>
      <p className="select-all break-all rounded-md bg-sunken px-3 py-2 font-medium">{url}</p>
      <p className="text-sm text-fg-secondary">Share this link with buyers. Whoever books a visit on it appears in Leads with the source “3D website”, and gets the AI call, WhatsApp and e-mail.</p>
      <div className="flex flex-wrap gap-2">
        <a href={path} target="_blank" rel="noopener" className={buttonVariants({ variant: 'primary' })}><ExternalLink />Open website<span className="sr-only"> (opens in a new tab)</span></a>
        <Button variant="secondary" onClick={copy}><Copy />Copy link</Button>
      </div>
    </CardBody></Card>
  );
}

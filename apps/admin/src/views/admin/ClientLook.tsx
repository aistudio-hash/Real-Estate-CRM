/** A client's own logo and colour, with the sign-in link that shows them. */
import { useState } from 'react';
import { Copy } from 'lucide-react';
import { brandSchema, LOGO_KB, LOGO_TYPES, type Brand } from '@fms/shared/control';
import { useBrand, useSaveBrand } from '@/data/queries';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ClientMark } from '@/components/shell/ClientMark';

export function ClientLook({ businessId }: { businessId: string }) {
  const q = useBrand(businessId);
  return (
    <Card>
      <CardHeader title="Client’s own look" description="Their name, logo and colour at the top of their menu and on their sign-in page. Buttons keep our colours, so they stay easy to read." />
      <CardBody>{q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-40" /> : <Look key={`${q.data.colour}${q.data.logo?.length}`} businessId={businessId} brand={q.data} />}</CardBody>
    </Card>
  );
}

function Look({ businessId, brand }: { businessId: string; brand: Brand }) {
  const [colour, setColour] = useState(brand.colour), [logo, setLogo] = useState(brand.logo), [wrong, setWrong] = useState<string>();
  const save = useSaveBrand(businessId);
  const link = `${window.location.origin}/login?client=${brand.link}`;
  const pick = (file?: File) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return setWrong('Use a PNG, JPG, WebP or SVG picture');
    if (file.size > LOGO_KB * 1024) return setWrong(`Use a logo under ${LOGO_KB} KB`);
    const reader = new FileReader();
    reader.onload = () => { const r = brandSchema.shape.logo.safeParse(reader.result); if (r.success) { setLogo(r.data); setWrong(undefined); } else setWrong(r.error.issues[0].message); };
    reader.onerror = () => setWrong('This file could not be read. Try another one');
    reader.readAsDataURL(file);
  };
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ colour, logo }, { onSuccess: () => toast({ tone: 'success', title: 'Look saved', body: `${brand.name} sees it the next time a page opens.` }) }); }}>
      <FormError message={save.error?.message ?? null} />
      <div className="flex items-center gap-3 rounded-md bg-[var(--fms-navy)] p-3 text-white" aria-label="Preview" role="group">
        <ClientMark brand={{ name: brand.name, colour, logo }} /><span className="min-w-0 truncate text-sm font-semibold">{brand.name}</span>
      </div>
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <FormField label="Logo" optional hint={`Square works best · under ${LOGO_KB} KB`} error={wrong}>{(p) => <Input type="file" accept={LOGO_TYPES.join(',')} className="py-1.5" {...p} onChange={(e) => pick(e.target.files?.[0])} />}</FormField>
        <FormField label="Colour" optional hint="Behind the logo">{(p) => <Input type="color" className="p-1" {...p} value={colour ?? '#03738c'} onChange={(e) => setColour(e.target.value)} />}</FormField>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.isPending} disabled={colour === brand.colour && logo === brand.logo}>Save look</Button>
        {(colour || logo) && <Button variant="ghost" onClick={() => { setColour(null); setLogo(null); }}>Back to our look</Button>}
        <Button variant="secondary" onClick={() => navigator.clipboard.writeText(link).then(() => toast({ tone: 'success', title: 'Sign-in link copied' }), () => toast({ tone: 'error', title: 'Could not copy', body: link }))}><Copy />Copy sign-in link</Button>
      </div>
      <p className="break-all text-xs text-fg-muted">{link}</p>
    </form>
  );
}

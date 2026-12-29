/** The fields of a resale property, in the three groups the wizard shows one by one and the edit box shows together. */
import { useEffect, useRef } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import type { ProjectDetail } from '@/data/types';
import { resaleTitle, type ResaleInput } from '@/data/schemas';
import { Input, Select, Textarea } from '@/components/ui/input';
import { FormField } from '@/components/ui/form';

const TYPES = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot', 'Shop'] as const;
export const CONDITION_LABEL = { vacant: 'Vacant', owner: 'Owner living there', rented: 'Rented out' } as const;

export const EMPTY_RESALE = {
  configuration: '2 BHK', building: '', name: '2 BHK resale', areaSqft: NaN, floor: '', condition: 'vacant', locality: '', city: 'Navi Mumbai', pincode: '',
  priceLakh: NaN, ownerName: '', ownerPhone: '', ownerNote: '',
} as ResaleInput;
export const resaleInputOf = (p: ProjectDetail): ResaleInput => ({
  configuration: (p.configurations[0] ?? '2 BHK') as ResaleInput['configuration'], building: p.resale?.building ?? '', name: p.name, areaSqft: p.carpetSqft[0], floor: p.resale?.floor ?? '',
  condition: p.resale?.condition ?? 'vacant', locality: p.locality, city: p.city, pincode: p.pincode ?? '', priceLakh: p.startingPrice / 1e5,
  ownerName: p.resale?.owner?.name ?? '', ownerPhone: p.resale?.owner?.phone ?? '', ownerNote: p.resale?.owner?.note ?? '',
});

type Form = UseFormReturn<ResaleInput>;
const GRID = 'grid grid-cols-2 gap-4 max-sm:grid-cols-1';
const WIDE = 'col-span-2 max-sm:col-span-1';

/** Keeps the suggested title in step with the type, building and locality until someone writes their own. */
export function useSuggestedTitle({ watch, setValue, getValues }: Form) {
  const [configuration, building, locality] = watch(['configuration', 'building', 'locality']);
  const last = useRef(getValues('name'));
  useEffect(() => {
    if (getValues('name') !== last.current) return; // their own title
    last.current = resaleTitle(configuration, building, locality);
    setValue('name', last.current);
  }, [configuration, building, locality, getValues, setValue]);
}

export function PropertyFields({ form: { register, watch, formState: { errors } }, focus }: { form: Form; focus?: boolean }) {
  const type = watch('configuration');
  return (
    <div className={GRID}>
      <FormField label="Type" error={errors.configuration?.message}>{(p) => <Select autoFocus={focus} {...p} {...register('configuration')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select>}</FormField>
      <FormField label="Building or society" optional={type === 'Plot'} error={errors.building?.message}>{(p) => <Input placeholder="e.g. Sai Heights" {...p} {...register('building')} />}</FormField>
      <FormField label="Title" error={errors.name?.message} hint="Customers see this in messages. Leave out the flat number and the owner’s name." className={WIDE}>{(p) => <Input {...p} {...register('name')} />}</FormField>
      <FormField label={type === 'Plot' ? 'Plot area (sq ft)' : 'Carpet area (sq ft)'} error={errors.areaSqft?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('areaSqft', { valueAsNumber: true })} />}</FormField>
      <FormField label="Floor" optional error={errors.floor?.message}>{(p) => <Input placeholder="e.g. 4 or Ground" {...p} {...register('floor')} />}</FormField>
      <FormField label="Condition" error={errors.condition?.message}>{(p) => <Select {...p} {...register('condition')}>{Object.entries(CONDITION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</FormField>
    </div>
  );
}

export function LocationFields({ form: { register, formState: { errors } }, focus }: { form: Form; focus?: boolean }) {
  return (
    <div className={GRID}>
      <FormField label="Locality" error={errors.locality?.message} className={WIDE}>{(p) => <Input autoFocus={focus} placeholder="Sector 35, Kharghar" {...p} {...register('locality')} />}</FormField>
      <FormField label="City" error={errors.city?.message}>{(p) => <Input {...p} {...register('city')} />}</FormField>
      <FormField label="PIN code" error={errors.pincode?.message}>{(p) => <Input inputMode="numeric" maxLength={6} placeholder="410210" {...p} {...register('pincode')} />}</FormField>
    </div>
  );
}

export function OwnerFields({ form: { register, formState: { errors } }, focus }: { form: Form; focus?: boolean }) {
  return (
    <div className={GRID}>
      <FormField label="Asking price (₹ lakh)" error={errors.priceLakh?.message} className={WIDE}>{(p) => <Input autoFocus={focus} type="number" inputMode="decimal" step="any" placeholder="85" {...p} {...register('priceLakh', { valueAsNumber: true })} />}</FormField>
      <FormField label="Owner’s name" error={errors.ownerName?.message}>{(p) => <Input autoComplete="off" {...p} {...register('ownerName')} />}</FormField>
      <FormField label="Owner’s phone" error={errors.ownerPhone?.message}>{(p) => <Input type="tel" autoComplete="off" placeholder="98765 43210" {...p} {...register('ownerPhone')} />}</FormField>
      <FormField label="Private note" optional error={errors.ownerNote?.message} hint="Flat number, keys, best time to call. Only admins and managers see the owner’s details and this note." className={WIDE}>{(p) => <Textarea {...p} {...register('ownerNote')} />}</FormField>
    </div>
  );
}

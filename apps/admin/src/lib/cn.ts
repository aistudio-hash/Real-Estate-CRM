import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Teach tailwind-merge our custom font-size step (text-md) so it is not mistaken for a colour. */
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['md'] } } });
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

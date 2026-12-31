/**
 * Demo: the website a client gets with its package. For now it opens inside this site, under /website/<client>. On the client's own
 * domain only the front part changes: the page addresses after it stay the same, so links and shared posts keep working.
 * Names, prices and homes left are not written here: the pages read them from the client's projects in the CRM.
 */
import type { ID } from './types';
import companyHero from '../../public/saffron-photos/modern.jpg';
import aaranyaHero from '../../public/saffron-photos/balconies.jpg';
import aaranyaLiving from '../../public/horizon-photos/family-room.jpg';
import aaranyaKitchen from '../../public/saffron-photos/kitchen.jpg';
import aaranyaBedroom from '../../public/saffron-photos/bedroom.jpg';
import crestHero from '../../public/demo-projects/crest.jpg';
import crestLiving from '../../public/altair-photos/salon.jpg';
import crestSuite from '../../public/altair-photos/suite.jpg';
import crestPool from '../../public/altair-photos/pool.jpg';

export interface SitePhoto { src: string; width: number; height: number; alt: string }
export interface SitePage { slug: string; projectId: ID; line: string; about: string; hero: SitePhoto; photos: SitePhoto[] }
export interface ClientSite { slug: string; businessId: ID; name: string; domain: string; headline: string; intro: string; hero: SitePhoto; pages: SitePage[] }

export const CLIENT_SITES: ClientSite[] = [{
  slug: 'sahyadri-developers', businessId: 'b1', name: 'Sahyadri Developers',
  domain: 'www.sahyadri-developers.example', // ".example" belongs to nobody, so the sample can never point at a real company
  headline: 'Homes between the hills and the creek',
  intro: 'We build in Kharghar and Seawoods, two parts of Navi Mumbai where you can still see green from the balcony.',
  hero: { ...companyHero, alt: 'A new apartment building with large corner windows, sample photo' },
  pages: [
    { slug: 'aaranya-residences', projectId: 'p1', line: 'Family homes near the Kharghar hills',
      about: 'Two towers in Sector 35, with the clubhouse, the pool and the children’s play area between them. The jogging track runs round the edge, away from the cars.',
      hero: { ...aaranyaHero, alt: 'A building with rows of balconies, sample photo' },
      photos: [{ ...aaranyaLiving, alt: 'Living room, sample photo' }, { ...aaranyaKitchen, alt: 'Kitchen, sample photo' }, { ...aaranyaBedroom, alt: 'Bedroom, sample photo' }] },
    { slug: 'seawoods-crest', projectId: 'p2', line: 'One tower, four homes on a floor',
      about: 'Thirty floors a short walk from Seawoods station. With four homes on each floor, every home has windows on two sides, and the sky lounge is open to all residents.',
      hero: { ...crestHero, alt: 'A tall residential tower against the sky, sample photo' },
      photos: [{ ...crestLiving, alt: 'Living room, sample photo' }, { ...crestSuite, alt: 'Main bedroom, sample photo' }, { ...crestPool, alt: 'Pool at dusk, sample photo' }] },
  ],
}];

export const siteOf = (businessId?: ID | null) => CLIENT_SITES.find((s) => s.businessId === businessId);
/** Where a page opens now, and where it will open on the client's own domain. */
export const hereLink = (s: ClientSite, page?: SitePage) => `/website/${s.slug}${page ? `/${page.slug}` : ''}`;
export const domainLink = (s: ClientSite, page?: SitePage) => `https://${s.domain}${page ? `/${page.slug}` : ''}`;

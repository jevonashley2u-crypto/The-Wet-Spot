import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export interface SiteInfo {
  business_name: string | null;
  business_state: string | null;
  support_email: string | null;
  records_address: string | null;
  require_post_review: boolean;
}

export const EMPTY_SITE: SiteInfo = {
  business_name: null, business_state: null, support_email: null, records_address: null, require_post_review: false,
};

export const LEGAL_PAGES = [
  { slug: 'terms', label: 'Terms of Service' },
  { slug: 'privacy', label: 'Privacy Policy' },
  { slug: 'refunds', label: 'Refunds & Cancellations' },
  { slug: '2257', label: '2257 Statement' },
  { slug: 'report', label: 'Report Content' },
  { slug: 'support', label: 'Support' },
] as const;

export type LegalSlug = (typeof LEGAL_PAGES)[number]['slug'];

export const legalSlugFromPath = (path: string): LegalSlug | null => {
  const s = path.replace(/^\/+|\/+$/g, '').toLowerCase();
  return (LEGAL_PAGES.find((p) => p.slug === s)?.slug as LegalSlug) || null;
};

export async function fetchSiteInfo(): Promise<SiteInfo> {
  const { data } = await supabase
    .from('site_settings')
    .select('business_name, business_state, support_email, records_address, require_post_review')
    .eq('id', 1)
    .maybeSingle();
  return (data as SiteInfo) || EMPTY_SITE;
}

export function useSiteInfo(): SiteInfo {
  const [info, setInfo] = useState<SiteInfo>(EMPTY_SITE);
  useEffect(() => { fetchSiteInfo().then(setInfo).catch(() => {}); }, []);
  return info;
}

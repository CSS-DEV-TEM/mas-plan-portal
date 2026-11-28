'use client';
/** A page of the main MAS Automate Pick System: this portal sends you there (NEXT_PUBLIC_MAIN_URL), or back to the dashboard. */
import { useEffect } from 'react';
import { MAIN_URL } from '@/lib/portal';

export default function ToMain({ path }: { path: string }) {
  useEffect(() => { location.replace(MAIN_URL ? MAIN_URL + path + location.search + location.hash : '/'); }, [path]);
  return <p style={{ padding: 24, fontFamily: 'system-ui' }}>Opening the MAS Automate Pick System…</p>;
}

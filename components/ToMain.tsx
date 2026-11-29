'use client';
/** a main-system page address opened on the portal: the portal has no link to the main system — go to the portal's Home */
import { useEffect } from 'react';
export default function ToMain({ path }: { path: string }) {
  useEffect(() => { location.replace('/'); }, [path]);
  return <main className="page"><p className="muted">This page is not part of the MAS Plan Portal. Opening Home…</p></main>;
}

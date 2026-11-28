'use client';
import Shell from '@/components/Shell';
import Dashboard from '@/components/Dashboard';

/** The detailed Day plan dashboard (Plant summary in Simple cards and All columns) — the same as the main system */
export default function Page() {
  return <Shell><Dashboard planType="day" /></Shell>;
}

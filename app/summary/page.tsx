'use client';
/** MAS Plan Portal: the Plant summary (All columns) of one Pick (?rid=) or of all plants of a day (?day=) — opened from a Home card */
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import Dashboard from '@/components/Dashboard';
import { todayLocal } from '@/lib/smart';

export default function Page() {
  const [focus, setFocus] = useState<{ day: string; round: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const rid = q.get('rid');
    const day = q.get('day') || (rid ? rid.slice(0, 10) : '') || todayLocal();
    setFocus({ day, round: rid || null });
  }, []);
  return <Shell>{focus ? <Dashboard key={`${focus.day}|${focus.round}`} planType="day" focus={focus} /> : null}</Shell>;
}

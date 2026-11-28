'use client';
/** the old Detailed dashboard address: now the Plant summary of all plants of today */
import { useEffect } from 'react';
export default function Page() {
  useEffect(() => { location.replace('/summary/'); }, []);
  return null;
}

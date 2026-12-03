'use client';
/** portal-13: Sending Confirmation — the confirmation mails the main system saved (by date and plant), to download */
import Shell from '@/components/Shell';
import SendingConf from '@/components/SendingConf';

export default function Page() { return <Shell><SendingConf canSave={false} /></Shell>; }

'use client';
/** MAS Plan Portal — the Remark report (the same report as the main system's Data page) */
import Shell, { useShell } from '@/components/Shell';
import RemarkReport from '@/components/RemarkReport';

export default function Page() {
  return <Shell><Report /></Shell>;
}
function Report() {
  const { toast } = useShell();
  return (
    <main className="page anim">
      <div className="page-head"><div><h1>Remark report</h1></div></div>
      <RemarkReport toast={toast} />
    </main>
  );
}

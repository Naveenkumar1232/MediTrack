import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ fullScreen = false, label = 'Loading MediTrack...' }) {
  if (fullScreen) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="h-12 w-12 rounded-2xl bg-sky-600/10 flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-sky-600" />
        </div>
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-12 gap-2.5">
      <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
      <p className="text-sm text-slate-500">{label}</p>
    </div>
  );
}

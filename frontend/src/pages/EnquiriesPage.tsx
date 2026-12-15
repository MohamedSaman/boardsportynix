import { useEffect, useState } from 'react';
import type { Enquiry } from '../types';
import { StatusPill } from '../components/StatusPill';

export function EnquiriesPage({
  enquiries,
  canManageEnquiries,
  onUpdateEnquiry
}: {
  enquiries: Enquiry[];
  canManageEnquiries: boolean;
  onUpdateEnquiry: (id: string, status: string, reply: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState(enquiries[0]?.id || '');
  const activeEnq = enquiries.find((e) => e.id === selectedId) || enquiries[0];
  const [reply, setReply] = useState(activeEnq?.reply || '');

  useEffect(() => {
    setReply(activeEnq?.reply || '');
  }, [activeEnq?.id, activeEnq?.reply]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 bg-white rounded-[22px] p-4 shadow-card border border-slate-200/60 space-y-2.5">
        <div className="flex items-center justify-between px-2 py-1">
          <h2 className="text-base font-extrabold text-slate-900">Board Enquiries</h2>
          <span className="text-xs font-bold text-slate-400">{enquiries.length} Total</span>
        </div>
        {enquiries.map((enq) => (
          <div
            key={enq.id}
            onClick={() => setSelectedId(enq.id)}
            className={`p-4 rounded-2xl border cursor-pointer transition-all ${
              activeEnq && activeEnq.id === enq.id
                ? 'bg-brand-50/70 border-brand-500/40 shadow-sm'
                : 'bg-white border-slate-100 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-bold text-brand-700">{enq.category}</span>
              <StatusPill status={enq.status} />
            </div>
            <div className="text-sm font-extrabold text-slate-900">{enq.subject}</div>
            <div className="text-[11px] font-medium text-slate-400 mt-1">
              {enq.from} • {enq.date}
            </div>
          </div>
        ))}
      </div>

      <div className="lg:col-span-7 bg-white rounded-[22px] p-6 shadow-card border border-slate-200/60 flex flex-col justify-between">
        {activeEnq ? (
          <>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <span className="text-xs font-bold text-brand-600">{activeEnq.category}</span>
                  <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">{activeEnq.subject}</h2>
                  <p className="text-xs font-medium text-slate-400 mt-0.5">
                    From: {activeEnq.from} • {activeEnq.date}
                  </p>
                </div>
                <StatusPill status={activeEnq.status} />
              </div>

              <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-100 text-sm text-slate-700 leading-relaxed">
                {activeEnq.message}
              </div>

              <div className="mt-5 space-y-2">
                <label className="text-xs font-extrabold text-slate-700">
                  Sportynix Board Response / Resolution Note
                </label>
                <textarea
                  rows={4}
                  disabled={!canManageEnquiries}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write official board response..."
                  className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm text-slate-800 focus:outline-none focus:border-brand-500 disabled:bg-slate-50"
                />
              </div>
            </div>

            {canManageEnquiries && (
              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => onUpdateEnquiry(activeEnq.id, 'In Review', reply)}
                  className="h-10 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  Mark In Review
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateEnquiry(activeEnq.id, 'Resolved', reply)}
                  className="h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-sm"
                >
                  Save & Mark Resolved
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-400">Select an enquiry to view details.</p>
        )}
      </div>
    </div>
  );
}

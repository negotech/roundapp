import React, { FormEvent, useState } from 'react';
import { X, ShieldCheck, CalendarCheck2, Sparkles } from 'lucide-react';
import { Attendee } from '../types/plan';

interface AttendeeProfileModalProps {
  attendee: Attendee | null;
  onClose: () => void;
  onReport: (userId: string, category: string, details: string) => void;
}

export const AttendeeProfileModal: React.FC<AttendeeProfileModalProps> = ({
  attendee,
  onClose,
  onReport
}) => {
  const [reportOpen, setReportOpen] = useState(false);
  const [category, setCategory] = useState('harassment');
  const [details, setDetails] = useState('');
  if (!attendee) return null;

  const submitReport = (event: FormEvent) => {
    event.preventDefault();
    onReport(attendee.id, category, details);
    setReportOpen(false);
    setDetails('');
  };

  return (
    <div
      onClick={onClose}
      role="presentation"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendee-profile-title"
        className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-xl border border-slate-200 space-y-4"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-14 h-14 rounded-2xl ${attendee.color} flex items-center justify-center text-lg font-bold`}
            >
              {attendee.initials}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 id="attendee-profile-title" className="text-base font-bold text-slate-900">{attendee.name}</h2>
                {attendee.verified && (
                  <span
                    title="Phone & ID verified"
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                <CalendarCheck2 className="w-3.5 h-3.5 text-orange-500" />
                {attendee.meetupsCount} RoundUps attended
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-2xl">
          {attendee.bio || 'No profile bio yet.'}
        </p>

        {attendee.vibeTag && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-800 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5 text-orange-500" />
            Current status: {attendee.vibeTag}
          </div>
        )}

        {reportOpen ? (
          <form onSubmit={submitReport} className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-3">
            <label className="block text-xs font-semibold text-slate-800">
              Report reason
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="harassment">Harassment or unwanted contact</option>
                <option value="unsafe">Unsafe meetup behavior</option>
                <option value="impersonation">Impersonation or fake profile</option>
                <option value="other">Other concern</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-800">
              Details (optional)
              <textarea value={details} onChange={(event) => setDetails(event.target.value)} maxLength={500} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </label>
            <button type="submit" className="w-full rounded-xl bg-rose-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-rose-800">Submit report</button>
          </form>
        ) : (
          <button type="button" onClick={() => setReportOpen(true)} className="w-full py-2.5 rounded-xl border border-rose-200 text-rose-800 text-xs font-semibold hover:bg-rose-50">
            Report profile
          </button>
        )}
        <button type="button" onClick={onClose} className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
          Done
        </button>
      </div>
    </div>
  );
};

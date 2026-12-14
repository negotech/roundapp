import React, { useState } from 'react';
import { X, Sparkles, MapPin, Users, Clock, ShieldCheck } from 'lucide-react';
import { Attendee, Category, Plan, TimeWindow } from '../types/plan';
import { NAIROBI_AREAS, PLAN_TEMPLATES } from '../data/mockData';
import { VenueData } from '../api';

interface CreatePlanModalProps {
  isOpen: boolean;
  defaultNeighborhood: string;
  currentUser: Attendee;
  venues: VenueData[];
  onClose: () => void;
  onCreatePlan: (newPlan: Plan) => Promise<boolean>;
}

export const CreatePlanModal: React.FC<CreatePlanModalProps> = ({
  isOpen,
  defaultNeighborhood,
  currentUser,
  venues = [],
  onClose,
  onCreatePlan
}) => {
  const [category, setCategory] = useState<Exclude<Category, 'All'>>('Drinks');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [neighborhood, setNeighborhood] = useState(
    defaultNeighborhood === 'All Nairobi' ? 'Westlands' : defaultNeighborhood
  );
  const [venue, setVenue] = useState('');
  const [timeLabel, setTimeLabel] = useState('Starting now');
  const [timeWindow, setTimeWindow] = useState<Exclude<TimeWindow, 'All'>>('Happening Soon');
  const [maxSpots, setMaxSpots] = useState(6);
  const [hostApprovalRequired, setHostApprovalRequired] = useState(true);
  const [meetingPinNote, setMeetingPinNote] = useState('');

  if (!isOpen) return null;

  const applyTemplate = (tpl: (typeof PLAN_TEMPLATES)[number]) => {
    setCategory(tpl.category);
    setTitle(tpl.title);
    setDescription(tpl.description);
    setMaxSpots(tpl.maxSpots);
    setTimeLabel(tpl.timeLabel);
    setTimeWindow(tpl.timeWindow);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !venue.trim()) return;

    const created: Plan = {
      id: `plan-${Date.now()}`,
      category,
      title: title.trim(),
      description:
        description.trim() || 'Come through, meet new people, and have a great time.',
      timeLabel,
      timeWindow,
      neighborhood,
      venue: venue.trim(),
      distanceLabel: 'Nearby',
      host: currentUser,
      attendees: [currentUser],
      maxSpots,
      joinStatus: 'approved',
      saved: true,
      publicVenueOnly: true,
      hostApprovalRequired,
      meetingPinNote:
        meetingPinNote.trim() || `Meet near the main entrance at ${venue.trim()}.`,
      vibeTag: 'New plan'
    };

    const saved = await onCreatePlan(created);
    if (!saved) return;
    setTitle('');
    setDescription('');
    setVenue('');
    setMeetingPinNote('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white/95 backdrop-blur-xs px-5 py-4 border-b border-slate-100 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Create a plan</h2>
            <p className="text-xs text-slate-500">Pick a quick preset or customize your meetup</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create plan form"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* 1-Tap Smart Presets */}
          <div>
            <div className="block text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              1-tap quick presets
            </div>
            <div className="flex flex-wrap gap-2">
              {PLAN_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200/70 transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category */}
          <div role="group" aria-label="Plan category">
            <div className="block text-xs font-semibold text-slate-700 mb-1.5">Category</div>
            <div className="grid grid-cols-5 gap-1.5">
              {(['Drinks', 'Football', 'Games', 'Coffee', 'Nightlife'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                    category === cat
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="plan-title" className="block text-xs font-semibold text-slate-700 mb-1">Plan title *</label>
            <input
              id="plan-title"
              type="text"
              required
              placeholder="e.g., Spontaneous Friday drinks & sundowners"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Neighborhood & Venue */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="plan-neighborhood" className="block text-xs font-semibold text-slate-700 mb-1">
                Neighborhood *
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <select
                  id="plan-neighborhood"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {NAIROBI_AREAS.filter((a) => a !== 'All Nairobi').map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="plan-venue" className="block text-xs font-semibold text-slate-700 mb-1">
                Public venue *
              </label>
              <select
                id="plan-venue"
                required
                value={venue}
                onChange={(e) => {
                  setVenue(e.target.value);
                  const selectedVenue = venues.find((item) => item.name === e.target.value);
                  if (selectedVenue) setNeighborhood(selectedVenue.neighborhood);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
              >
                <option value="">Select an approved venue</option>
                {venues.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
              </select>
            </div>
          </div>

          {/* Time & Group Size */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="plan-time" className="block text-xs font-semibold text-slate-700 mb-1">When</label>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <select
                  id="plan-time"
                  value={timeLabel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTimeLabel(val);
                    if (val.includes('Starting') || val.includes('45 min')) {
                      setTimeWindow('Happening Soon');
                    } else if (val.includes('Tonight')) {
                      setTimeWindow('Today');
                    } else {
                      setTimeWindow('This Weekend');
                    }
                  }}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="Starting now">Starting now</option>
                  <option value="Starts in 45 min">Starts in 45 min</option>
                  <option value="Tonight · 8:30 PM">Tonight · 8:30 PM</option>
                  <option value="Tomorrow · 11:00 AM">Tomorrow · 11:00 AM</option>
                  <option value="Saturday · 4:00 PM">Saturday · 4:00 PM</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="plan-max-spots" className="block text-xs font-semibold text-slate-700 mb-1">
                Group size ({maxSpots} max)
              </label>
              <div className="relative flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  id="plan-max-spots"
                  type="range"
                  min={2}
                  max={12}
                  value={maxSpots}
                  onChange={(e) => setMaxSpots(Number(e.target.value))}
                  className="w-full accent-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="plan-description" className="block text-xs font-semibold text-slate-700 mb-1">Vibe / details</label>
            <textarea
              id="plan-description"
              rows={2}
              placeholder="What's the vibe? Mention if splitting bills, watching a game, etc."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Exact meeting landmark */}
          <div>
            <label htmlFor="plan-meeting-pin" className="block text-xs font-semibold text-slate-700 mb-1">
              Exact meeting pin (shown only to approved guests)
            </label>
            <input
              id="plan-meeting-pin"
              type="text"
              placeholder="e.g., Rooftop bar corner table near the DJ booth"
              value={meetingPinNote}
              onChange={(e) => setMeetingPinNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Safety toggle */}
          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-slate-800">Require host approval</div>
                <div className="text-[11px] text-slate-500">
                  Review profiles before unlocking the group chat & table pin
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={hostApprovalRequired}
              onChange={(e) => setHostApprovalRequired(e.target.checked)}
              className="w-4 h-4 accent-orange-500 rounded"
            />
          </label>

          <button
            type="submit"
            disabled={venues.length === 0}
            className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm shadow-sm transition-colors"
          >
            {venues.length === 0 ? 'Loading approved venues…' : 'Publish plan'}
          </button>
        </form>
      </div>
    </div>
  );
};

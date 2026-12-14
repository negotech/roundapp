import React, { useEffect, useState } from 'react';
import { MapPin, Navigation, ShieldAlert, ExternalLink } from 'lucide-react';
import { LiveDrinker, Plan } from '../types/plan';
import { VENUE_COORDS, NAIROBI_JOINTS } from '../data/mockData';
import { VenueData } from '../api';

interface VenueMapPanelProps {
  selectedArea: string;
  currentJoint: string;
  onSelectJoint: (joint: string) => void;
  venueData: VenueData[];
  drinkers: LiveDrinker[];
  blockedUserIds: string[];
  plans: Plan[];
  hideExactSpotUntilAccepted: boolean;
}

export const VenueMapPanel: React.FC<VenueMapPanelProps> = ({
  selectedArea,
  currentJoint,
  onSelectJoint,
  venueData,
  drinkers,
  blockedUserIds,
  plans,
  hideExactSpotUntilAccepted
}) => {
  const [selectedVenue, setSelectedVenue] = useState<string>(currentJoint);
  useEffect(() => setSelectedVenue(currentJoint), [currentJoint]);

  const venues = Array.from(
    new Set([
      currentJoint,
      ...venueData.map((venue) => venue.name),
      ...plans.map((p) => p.venue).filter((v) => NAIROBI_JOINTS.includes(v)),
      ...drinkers.filter((d) => d.inviteStatus !== 'blocked' && !blockedUserIds.includes(d.attendee.id) && (!d.expiresAt || d.expiresAt > Date.now())).map((d) => d.jointName).filter((v) => NAIROBI_JOINTS.includes(v))
    ])
  );

  const activeCoords = venueData.find((venue) => venue.name === selectedVenue) || VENUE_COORDS[selectedVenue] || {
    lat: -1.2647,
    lng: 36.8035,
    landmark: `${selectedArea}, Nairobi · Public Venue Zone`
  };

  const drinkersHere = drinkers.filter(
    (d) => d.inviteStatus !== 'blocked' && !blockedUserIds.includes(d.attendee.id) && (!d.expiresAt || d.expiresAt > Date.now()) && d.jointName === selectedVenue
  );
  const plansHere = plans.filter((p) => p.venue === selectedVenue && NAIROBI_JOINTS.includes(p.venue));

  const osmUrl = `https://www.openstreetmap.org/?mlat=${activeCoords.lat}&mlon=${activeCoords.lng}#map=16/${activeCoords.lat}/${activeCoords.lng}`;

  return (
    <section className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
            Live Venue & Joint Map
          </span>
          <h3 className="text-base font-bold text-slate-900">
            {selectedArea === 'All Nairobi' ? 'Nairobi Hubs' : `${selectedArea}, Nairobi`} · {selectedVenue}
          </h3>
          <p className="text-xs text-slate-500">{activeCoords.landmark}</p>
        </div>

        <a
          href={osmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Open map pin
        </a>
      </div>

      {/* Interactive Radar Grid */}
      <div className="relative rounded-2xl bg-gradient-to-br from-slate-100 via-orange-50/50 to-emerald-50/60 border border-slate-200 p-4 min-h-[190px] flex flex-col justify-between">
        <div className="flex flex-wrap gap-1.5">
          {venues.map((venue) => {
            const isSelected = venue === selectedVenue;
            const isCurrentJoint = venue === currentJoint;
            return (
              <button
                key={venue}
                type="button"
                onClick={() => {
                  setSelectedVenue(venue);
                  onSelectJoint(venue);
                }}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  isSelected
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white/90 text-slate-700 border border-slate-200 hover:bg-white'
                }`}
              >
                <MapPin className={`w-3 h-3 ${isSelected ? 'text-orange-400' : 'text-orange-500'}`} />
                {venue}
                {isCurrentJoint && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-300">
                    Current
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 text-slate-700">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Navigation className="w-3.5 h-3.5 text-orange-500" />
              {activeCoords.lat.toFixed(4)}, {activeCoords.lng.toFixed(4)}
            </span>
            <span>·</span>
            <span>
              <strong>{drinkersHere.length}</strong> drink check-ins · <strong>{plansHere.length}</strong> group plans
            </span>
          </div>

          {hideExactSpotUntilAccepted && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-100/80 px-2.5 py-1 rounded-full">
              <ShieldAlert className="w-3 h-3" />
              Precision table coordinates masked until accepted
            </span>
          )}
        </div>
      </div>
    </section>
  );
};


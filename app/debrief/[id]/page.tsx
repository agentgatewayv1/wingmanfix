"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getFlight, type Flight } from "@/lib/db";
import { scoreApproach, scoreAirspeed, scorePattern, scoreLanding, type Runway } from "@/lib/score";

// Default runway (user can configure later)
const DEFAULT_RUNWAY: Runway = {
  lat: 0,
  lng: 0,
  alt_ft: 0,
  heading: 0,
};

function CircularScore({ score, size = 140, label }: { score: number; size?: number; label?: string }) {
  const radius = (size - 16) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color =
    score >= 80 ? "#5DCAA5" : score >= 50 ? "#E8B931" : "#E85A5A";

  return (
    <div className="flex flex-col items-center gap-2">
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#1a2a24"
          strokeWidth={8}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute font-mono font-bold"
        style={{
          color,
          fontSize: size > 100 ? "2rem" : "1.25rem",
          lineHeight: `${size}px`,
          width: size,
          textAlign: "center",
        }}
      >
        {score}
      </span>
      {label && (
        <span className="text-xs tracking-widest opacity-60" style={{ color: "#5DCAA5" }}>
          {label}
        </span>
      )}
    </div>
  );
}

export default function DebriefPage() {
  const params = useParams();
  const id = params.id as string;
  const [flight, setFlight] = useState<Flight | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const f = await getFlight(id);
      setFlight(f ?? null);
      setLoading(false);
    })();
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: "#0d1410" }}>
        <span className="font-mono" style={{ color: "#5DCAA5" }}>Loading…</span>
      </div>
    );
  }

  if (!flight) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: "#0d1410" }}>
        <span className="font-mono" style={{ color: "#E85A5A" }}>Flight not found</span>
      </div>
    );
  }

  // Derive runway from last few points (approximate landing location)
  const lastPoints = flight.points.slice(-5);
  const runway: Runway = lastPoints.length > 0
    ? {
        lat: lastPoints[lastPoints.length - 1].lat,
        lng: lastPoints[lastPoints.length - 1].lng,
        alt_ft: lastPoints[lastPoints.length - 1].alt_ft,
        heading: lastPoints[lastPoints.length - 1].heading,
      }
    : DEFAULT_RUNWAY;

  const approach = scoreApproach(flight.points, runway);
  const airspeed = scoreAirspeed(flight.points);
  const pattern = scorePattern(flight.points);
  const landing = scoreLanding(flight.points, runway);
  const overall = Math.round((approach + airspeed + pattern + landing) / 4);

  const flightDate = new Date(flight.startTs).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const duration = Math.round((flight.endTs - flight.startTs) / 60000);

  return (
    <div className="min-h-screen flex flex-col items-center p-6 gap-8" style={{ backgroundColor: "#0d1410" }}>
      <div className="text-center">
        <h1 className="font-mono text-lg font-bold" style={{ color: "#5DCAA5" }}>
          DEBRIEF
        </h1>
        <p className="text-xs opacity-50 font-mono" style={{ color: "#5DCAA5" }}>
          {flightDate} · {duration} min · {flight.points.length} pts
        </p>
      </div>

      {/* Overall score */}
      <div className="relative flex items-center justify-center">
        <CircularScore score={overall} size={180} />
      </div>

      {/* Sub-scores 2x2 grid */}
      <div className="grid grid-cols-2 gap-6">
        <div className="relative flex items-center justify-center">
          <CircularScore score={approach} size={100} label="APPROACH" />
        </div>
        <div className="relative flex items-center justify-center">
          <CircularScore score={airspeed} size={100} label="AIRSPEED" />
        </div>
        <div className="relative flex items-center justify-center">
          <CircularScore score={pattern} size={100} label="PATTERN" />
        </div>
        <div className="relative flex items-center justify-center">
          <CircularScore score={landing} size={100} label="LANDING" />
        </div>
      </div>
    </div>
  );
}

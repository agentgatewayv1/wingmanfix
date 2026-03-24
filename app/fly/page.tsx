"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { saveFlight, type GPSPoint, type Flight } from "@/lib/db";

const M_TO_FT = 3.28084;
const MS_TO_KTS = 1.94384;

export default function FlyPage() {
  const [point, setPoint] = useState<GPSPoint | null>(null);
  const [inFlight, setInFlight] = useState(false);
  const [flightId, setFlightId] = useState<string | null>(null);
  const [status, setStatus] = useState("Waiting for GPS…");

  const pointsRef = useRef<GPSPoint[]>([]);
  const flightStartRef = useRef<number | null>(null);
  const watchRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const startFlight = useCallback(() => {
    const id = `flight-${Date.now()}`;
    setFlightId(id);
    setInFlight(true);
    flightStartRef.current = Date.now();
    setStatus("IN FLIGHT");
  }, []);

  const endFlight = useCallback(async () => {
    if (!flightStartRef.current || pointsRef.current.length === 0) return;
    const id = flightId || `flight-${flightStartRef.current}`;
    const flight: Flight = {
      id,
      startTs: flightStartRef.current,
      endTs: Date.now(),
      points: [...pointsRef.current],
    };
    await saveFlight(flight);
    setInFlight(false);
    setStatus(`Flight saved — ${flight.points.length} points`);
    pointsRef.current = [];
    flightStartRef.current = null;
  }, [flightId]);

  useEffect(() => {
    // Request wake lock
    (async () => {
      try {
        if ("wakeLock" in navigator) {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
        }
      } catch {
        // Wake lock not available
      }
    })();

    // Watch GPS
    if (!navigator.geolocation) {
      setStatus("Geolocation not supported");
      return;
    }

    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const gps: GPSPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          alt_ft: (pos.coords.altitude ?? 0) * M_TO_FT,
          speed_kts: (pos.coords.speed ?? 0) * MS_TO_KTS,
          heading: pos.coords.heading ?? 0,
          ts: pos.timestamp,
        };
        setPoint(gps);
        pointsRef.current.push(gps);

        // Auto-detect takeoff
        if (!flightStartRef.current && gps.speed_kts > 40) {
          startFlight();
        }

        // Auto-detect landing
        if (flightStartRef.current && gps.speed_kts < 30 && pointsRef.current.length > 20) {
          endFlight();
        }
      },
      (err) => setStatus(`GPS error: ${err.message}`),
      { enableHighAccuracy: true, maximumAge: 1000 }
    );

    return () => {
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
      wakeLockRef.current?.release();
    };
  }, [startFlight, endFlight]);

  const fmt = (n: number | undefined, decimals = 0) =>
    (n ?? 0).toFixed(decimals).padStart(decimals === 0 ? 5 : 6, " ");

  const fpm =
    pointsRef.current.length >= 2
      ? (() => {
          const prev = pointsRef.current[pointsRef.current.length - 2];
          const curr = pointsRef.current[pointsRef.current.length - 1];
          const dtMin = (curr.ts - prev.ts) / 60000;
          if (dtMin <= 0) return 0;
          return (curr.alt_ft - prev.alt_ft) / dtMin;
        })()
      : 0;

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: "#0d1410" }}
    >
      <div className="mb-6 text-sm" style={{ color: "#5DCAA5" }}>
        {status}
        {inFlight && (
          <span className="ml-3 inline-block w-2 h-2 rounded-full bg-green-400 animate-pulse" />
        )}
      </div>

      <div className="grid grid-cols-2 gap-8 font-mono text-center">
        <Gauge label="KIAS" value={fmt(point?.speed_kts)} />
        <Gauge label="ALT FT" value={fmt(point?.alt_ft)} />
        <Gauge label="FPM" value={fmt(fpm)} />
        <Gauge label="HDG" value={fmt(point?.heading)} />
      </div>

      <div className="mt-10 text-xs opacity-40" style={{ color: "#5DCAA5" }}>
        {pointsRef.current.length} GPS points recorded
      </div>
    </div>
  );
}

function Gauge({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs tracking-widest opacity-60" style={{ color: "#5DCAA5" }}>
        {label}
      </span>
      <span className="text-4xl font-mono font-bold tabular-nums" style={{ color: "#5DCAA5" }}>
        {value}
      </span>
    </div>
  );
}

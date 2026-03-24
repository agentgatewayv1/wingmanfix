import { openDB, type DBSchema } from "idb";

export interface GPSPoint {
  lat: number;
  lng: number;
  alt_ft: number;
  speed_kts: number;
  heading: number;
  ts: number;
}

export interface Flight {
  id: string;
  startTs: number;
  endTs: number;
  points: GPSPoint[];
}

interface WingmanDB extends DBSchema {
  flights: {
    key: string;
    value: Flight;
    indexes: { "by-start": number };
  };
}

export function getDB() {
  return openDB<WingmanDB>("wingmanfix", 1, {
    upgrade(db) {
      const store = db.createObjectStore("flights", { keyPath: "id" });
      store.createIndex("by-start", "startTs");
    },
  });
}

export async function saveFlight(flight: Flight) {
  const db = await getDB();
  await db.put("flights", flight);
}

export async function getFlight(id: string) {
  const db = await getDB();
  return db.get("flights", id);
}

export async function listFlights() {
  const db = await getDB();
  return db.getAllFromIndex("flights", "by-start");
}

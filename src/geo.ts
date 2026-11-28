export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function minDistanceKmToPolyline(lat: number, lon: number, line: [
  number,
  number
][], stepKm = 8): number {
  let min = Infinity;
  for (let i = 0; i < line.length; i++) {
    const [la, lo] = line[i];
    const d0 = haversineKm(lat, lon, la, lo);
    if (d0 < min)
      min = d0;
    if (i + 1 < line.length) {
      const [lb, lob] = line[i + 1];
      const segKm = haversineKm(la, lo, lb, lob);
      const n = Math.max(1, Math.ceil(segKm / stepKm));
      for (let j = 1; j < n; j++) {
        const t = j / n;
        const d = haversineKm(lat, lon, la + (lb - la) * t, lo + (lob - lo) * t);
        if (d < min)
          min = d;
      }
    }
  }
  return min;
}
export function destinationPointKm(lat: number, lon: number, bearingDeg: number, distanceKm: number): {
  lat: number;
  lon: number;
} {
  const R = 6371;
  const rad = Math.PI / 180;
  const delta = distanceKm / R;
  const theta = bearingDeg * rad;
  const phi1 = lat * rad;
  const lambda1 = lon * rad;
  const sinPhi2 = Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const lambda2 = lambda1 + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi1), Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2));
  return { lat: phi2 / rad, lon: lambda2 / rad };
}

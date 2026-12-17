// Readable names for every document kind the TaxiGo backend accepts
// (app/schemas/onboarding.py DocumentKind and app/schemas/document_updates.py DocumentType).
export const DOCUMENT_LABELS = {
  aadhaar: "Aadhaar",
  licence: "Driving licence",
  registration: "Registration certificate (RC)",
  insurance: "Insurance",
  fitness: "Fitness certificate",
  permit: "Permit",
  puc: "Pollution certificate (PUC)",
  police_verification: "Police verification",
  profile_photo: "Profile photo",
  business_registration: "Business registration (GST / Udyam / Shop & Est.)",
  business_pan: "Business PAN",
  address_proof: "Office address proof",
  tourist_licence: "Tourist transport licence",
  car_photos: "Car photos",
  pricing: "Pricing",
};

export const DOCUMENT_SCOPES = { personal: "Personal", agency: "Fleet agency", vehicle: "Vehicle" };

export function humanize(value) {
  const text = String(value ?? "").trim().replaceAll("_", " ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

export function documentLabel(kind) {
  if (kind === undefined || kind === null || kind === "") return "-";
  const key = String(kind).trim().toLowerCase();
  return DOCUMENT_LABELS[key] || humanize(key);
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\//gi;

// Backend submission issues look like "licence: upload required", "<vehicle uuid>/insurance: expiry missing or expired"
// or "car_photos: add at least 4 photos of DL01AB1234". Show the document name instead of the raw key.
export function readableIssue(issue) {
  const text = String(issue ?? "").replace(UUID, "").trim();
  const match = text.match(/^([a-z_]+)\s*:\s*(.*)$/i);
  if (!match) return text;
  const [, key, rest] = match;
  const name = DOCUMENT_LABELS[key.toLowerCase()] ? documentLabel(key) : humanize(key);
  return rest ? `${name}: ${rest}` : name;
}

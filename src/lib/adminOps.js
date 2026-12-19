// Pure helpers for the fleet-car queue, partner profile, booking timeline, SOS alerts and ride-request fields.
// Field names follow the TaxiGo backend responses (app/services/admin_views.py, app/api/admin.py, app/api/rides.py).
import { documentLabel, humanize, DOCUMENT_SCOPES } from "./documentLabels.js";

export const FLEET_STATUSES = ["pending_verification", "available", "maintenance", "archived"];
export const REQUIRED_CAR_PHOTOS = 4;

export function rupees(paise) {
  const amount = Number(paise);
  if (paise === null || paise === undefined || paise === "" || !Number.isFinite(amount)) return "";
  return `₹${(amount / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function rangeText(min, max) {
  const low = rupees(min);
  const high = rupees(max);
  if (low && high) return low === high ? low : `${low} – ${high}`;
  return low || high || "-";
}

// vehicle_rate_ranges: day/night charge per day and per-km, each a min–max pair in paise.
export function rateRangeLines(range) {
  if (!range || typeof range !== "object") return [];
  return [
    ["Day charge", range.day_min_paise, range.day_max_paise],
    ["Night charge", range.night_min_paise, range.night_max_paise],
    ["Per km", range.km_min_paise, range.km_max_paise],
  ].filter(([, min, max]) => min != null || max != null).map(([name, min, max]) => `${name}: ${rangeText(min, max)}`);
}

export function photoProgress(count) {
  const n = Number(count) || 0;
  return { count: n, ready: n >= REQUIRED_CAR_PHOTOS, text: `${n}/${REQUIRED_CAR_PHOTOS} car photos` };
}

export function fleetListParams({ status, page = 1, perPage = 20 }) {
  const params = { page, per_page: perPage };
  if (FLEET_STATUSES.includes(status)) params.status = status;
  return params;
}

// The backend error envelope is {"error":{"code","message"}}; 409 CAR_PHOTOS_MISSING blocks verification.
export function fleetVerifyError(error) {
  const body = error?.response?.data?.error ?? error?.response?.data?.detail ?? {};
  const code = body?.code ?? body?.message?.code;
  const message = typeof body?.message === "string" ? body.message : body?.message?.message;
  if (code === "CAR_PHOTOS_MISSING") return message || `The fleet owner must add at least ${REQUIRED_CAR_PHOTOS} car photos first.`;
  if (error?.response?.status === 409) return message || "This car is no longer awaiting verification. Refresh the list.";
  if (error?.response?.status === 404) return "This car was not found. Refresh the list.";
  return message || error?.message || "Could not verify this car.";
}

export function partnerRoles(profile) {
  if (!profile || typeof profile !== "object") return [];
  const roles = [];
  if (profile.can_drive_own_car) roles.push("Own car + driver");
  if (profile.is_acting_driver) roles.push("Acting driver");
  if (profile.is_fleet_agency) roles.push(profile.agency_name ? `Fleet agency (${profile.agency_name})` : "Fleet agency");
  return roles;
}

export function requiredDocumentRows(profile) {
  const items = Array.isArray(profile?.required_documents) ? profile.required_documents : [];
  return items.map(item => ({
    kind: item.kind,
    label: documentLabel(item.kind),
    scope: DOCUMENT_SCOPES[item.scope] || humanize(item.scope),
    required: Boolean(item.required),
  }));
}

const EVENT_LABELS = {
  sos: "SOS pressed",
  sos_sms: "SOS text messages",
  fleet_assigned: "Fleet car and driver assigned",
  payment_collected: "Payment collected",
  status_changed: "Status changed",
  cancelled: "Cancelled",
  breakdown_reported: "Breakdown reported",
  trip_reopened: "Trip reopened for new offers",
};

export function eventLabel(type) {
  return EVENT_LABELS[type] || humanize(type) || "Event";
}

function parsePayload(payload) {
  if (typeof payload !== "string") return payload && typeof payload === "object" ? payload : {};
  try {
    const parsed = JSON.parse(payload);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// One short line per event. Only known, non-sensitive keys are shown; coordinates and codes are never printed.
export function eventSummary(event) {
  const p = parsePayload(event?.payload);
  const parts = [];
  if (event?.event_type === "sos_sms") {
    if (p.configured === false) return "Not sent: SMS sender is not configured";
    if (p.sent != null) parts.push(`${p.sent} sent`);
    if (p.failed) parts.push(`${p.failed} failed`);
    return parts.join(", ");
  }
  if (p.status) parts.push(`Status: ${humanize(p.status)}`);
  if (p.reason) parts.push(`Reason: ${humanize(p.reason)}`);
  if (p.by) parts.push(`By ${String(p.by).replaceAll("_", " ")}`);
  if (p.source === "final_offer") parts.push("Named in the final offer");
  if (p.amount_paise != null) parts.push(rupees(p.amount_paise));
  if (p.odometer_km != null) parts.push(`Odometer ${p.odometer_km} km`);
  return parts.join(" · ");
}

export function sortedEvents(payload) {
  const items = Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : [];
  return [...items].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

// GET /api/v1/me/notifications returns {items:[{id,event_type,payload(JSON text),read_at,created_at}]}.
export function unreadSosAlerts(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  return items
    .filter(item => item?.event_type === "booking_sos" && !item.read_at)
    .map(item => {
      const p = parsePayload(item.payload);
      return { id: item.id, bookingId: p.booking_id || "", reference: p.public_reference || "", createdAt: item.created_at };
    });
}

const SERVICE_MODES = { car_plus_driver: "Car + driver", driver_only: "Driver only" };
const TRIP_TYPES = { local: "Local", one_way: "One way", round_trip: "Round trip" };

export function serviceModeLabel(value) {
  return SERVICE_MODES[value] || humanize(value) || "-";
}

export function tripTypeLabel(value) {
  return TRIP_TYPES[value] || humanize(value) || "-";
}

export function dispatchLevelLabel(value) {
  if (value === null || value === undefined || value === "") return "All partners";
  return `Batch ${value}`;
}

export function estimateText(row) {
  return rangeText(row?.min_estimate_paise, row?.max_estimate_paise);
}

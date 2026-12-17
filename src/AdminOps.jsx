import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CarFront, Clock3, RefreshCw, UserRound } from "lucide-react";
import { api, formatError } from "./api";
import {
  FLEET_STATUSES, eventLabel, eventSummary, fleetListParams, fleetVerifyError, partnerRoles, photoProgress,
  rateRangeLines, requiredDocumentRows, sortedEvents, unreadSosAlerts,
} from "./lib/adminOps.js";
import { formatDateTime } from "./lib/parsing.js";
import "./kyc.css";

// Same markup as AdminWorkspace's PanelTitle / Feedback / RefreshButton so the existing styles apply.
function PanelTitle({ title, subtitle, icon: Icon }) {
  return <div className="panel-title"><span className="panel-title-icon"><Icon size={18}/></span><div><h2>{title}</h2><p>{subtitle}</p></div></div>;
}
function Feedback({ message, error = false }) {
  if (!message) return null;
  return <div className={`manual-feedback ${error ? "error" : "success"}`} role="status">{message}</div>;
}
function RefreshButton({ onClick, busy }) {
  return <button type="button" className="btn secondary" onClick={onClick} disabled={busy}><RefreshCw size={15} className={busy ? "spin" : ""}/>{busy ? "Loading…" : "Refresh"}</button>;
}
const label = value => String(value ?? "").replaceAll("_", " ");

// Car photos are private: fetched with the admin token as blobs, never as public URLs.
export function VehiclePhotos({ vehicleId }) {
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    const urls = [];
    (async () => {
      try {
        const list = (await api.get(`/api/v1/admin/vehicles/${encodeURIComponent(vehicleId)}/photos`)).data?.photos || [];
        const loaded = [];
        for (const photo of list) {
          try {
            const blob = (await api.get(`/api/v1/admin/vehicles/${encodeURIComponent(vehicleId)}/photos/${encodeURIComponent(photo.id)}`, { responseType: "blob" })).data;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            loaded.push({ id: photo.id, url });
          } catch {
            loaded.push({ id: photo.id, url: "" });
          }
        }
        if (active) setPhotos(loaded);
      } catch (err) {
        if (active) setError(formatError(err));
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [vehicleId]);
  if (busy) return <div className="loading-row">Loading car photos…</div>;
  if (error) return <Feedback message={`Could not load car photos: ${error}`} error/>;
  if (!photos.length) return <p className="muted small">No car photos uploaded yet.</p>;
  return <div className="admin-car-photos">{photos.map((photo, index) => photo.url
    ? <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={`Car photo ${index + 1}`}/></a>
    : <span key={photo.id} className="muted small">Photo {index + 1} unavailable</span>)}</div>;
}

function RateRange({ range }) {
  const lines = rateRangeLines(range);
  return lines.length ? <span>{lines.join(" · ")}</span> : <span className="muted">Not set</span>;
}

// Fleet agency cars waiting for the platform check (GET /admin/agency-vehicles, POST .../verify).
export function FleetVehiclesPanel() {
  const [status, setStatus] = useState("pending_verification");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState({ text: "", error: false });
  const [open, setOpen] = useState("");
  const [verifying, setVerifying] = useState("");
  const perPage = 20;
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setData((await api.get("/api/v1/admin/agency-vehicles", { params: fleetListParams({ status, page, perPage }) })).data);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }, [status, page]);
  useEffect(() => { load(); }, [load]);
  async function verify(car) {
    setVerifying(car.id);
    setMessage({ text: "", error: false });
    try {
      await api.post(`/api/v1/admin/agency-vehicles/${encodeURIComponent(car.id)}/verify`);
      setMessage({ text: `${car.registration_number} is verified and can now be assigned to trips.`, error: false });
      await load();
    } catch (err) {
      setMessage({ text: fleetVerifyError(err), error: true });
    } finally {
      setVerifying("");
    }
  }
  const items = data?.items || [];
  const total = data?.total ?? items.length;
  return <section className="panel kyc-queue-panel" aria-label="Fleet cars">
    <div className="manual-panel-head kyc-queue-head"><PanelTitle title="Fleet cars" subtitle="Cars added by fleet agencies. Verify after checking the 4–6 car photos." icon={CarFront}/><RefreshButton onClick={load} busy={busy}/></div>
    <div className="kyc-queue-toolbar">
      <label className="manual-field"><span>Status</span><select value={status} onChange={e => { setStatus(e.target.value); setPage(1); setOpen(""); }}><option value="">All</option>{FLEET_STATUSES.map(s => <option key={s} value={s}>{label(s)}</option>)}</select></label>
      <div className="kyc-queue-result"><strong>{total}</strong><span>{total === 1 ? "car" : "cars"}</span></div>
    </div>
    <Feedback message={message.text} error={message.error}/>
    {error && <Feedback message={`Could not load fleet cars: ${error}`} error/>}
    {busy && !data ? <div className="loading-row">Loading fleet cars…</div> : items.length === 0 ? <div className="kyc-empty-state"><span><CarFront size={20}/></span><b>No fleet cars here</b><p>{status === "pending_verification" ? "No fleet car is waiting for verification." : "Try another status."}</p></div>
      : <div className="kyc-table-wrap"><table className="kyc-table">
        <thead><tr><th>Car</th><th>Fleet agency</th><th>Category</th><th>Status</th><th>Photos</th><th>Charges</th><th className="kyc-action-col">Action</th></tr></thead>
        <tbody>{items.map(car => {
          const photos = photoProgress(car.photo_count);
          const pending = car.fleet_status === "pending_verification";
          return <React.Fragment key={car.id}>
            <tr>
              <td><strong>{car.registration_number}</strong><br/><small>{car.make_model}{car.fuel_type ? ` · ${label(car.fuel_type)}` : ""}{car.transmission ? ` · ${label(car.transmission)}` : ""}</small></td>
              <td>{car.agency_name || car.owner_name || "-"}</td>
              <td>{car.taxi_category_name || label(car.category) || "-"}</td>
              <td><span className={`driver-document-status ${pending ? "pending" : car.fleet_status === "available" ? "approved" : ""}`}>{label(car.fleet_status)}</span></td>
              <td><span className={photos.ready ? "" : "required-missing"}>{photos.text}</span></td>
              <td><RateRange range={car.rate_range}/></td>
              <td><div className="queue-pagination">
                <button type="button" className="btn secondary" onClick={() => setOpen(open === car.id ? "" : car.id)}>{open === car.id ? "Hide photos" : "View photos"}</button>
                {pending && <button type="button" className="btn primary" disabled={verifying === car.id} onClick={() => verify(car)}>{verifying === car.id ? "Verifying…" : "Verify"}</button>}
              </div></td>
            </tr>
            {open === car.id && <tr><td colSpan={7}><VehiclePhotos vehicleId={car.id}/></td></tr>}
          </React.Fragment>;
        })}</tbody>
      </table></div>}
    <div className="kyc-pagination"><span>Page {page}</span><div className="queue-pagination"><button className="btn secondary" type="button" disabled={busy || page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</button><button className="btn secondary" type="button" disabled={busy || page * perPage >= total} onClick={() => setPage(p => p + 1)}>Next</button></div></div>
  </section>;
}

// GET /admin/drivers/{id} → partner_profile and vehicles.
export function PartnerProfilePanels({ detail }) {
  const profile = detail?.partner_profile;
  const vehicles = Array.isArray(detail?.vehicles) ? detail.vehicles : null;
  const [openPhotos, setOpenPhotos] = useState("");
  if (!profile && !vehicles) return null;
  const roles = partnerRoles(profile);
  const docs = requiredDocumentRows(profile);
  return <>
    {profile && <section className="panel" aria-label="Partner profile">
      <PanelTitle title="Partner profile" subtitle="Roles, Base City and the documents this partner needs" icon={UserRound}/>
      <dl className="profile-grid driver-detail-grid">
        <div className="profile-field"><dt>Roles</dt><dd>{roles.length ? roles.join(", ") : "Not chosen yet"}</dd></div>
        <div className="profile-field"><dt>Base City</dt><dd>{profile.base_city || profile.base_city_code || "Not set"}</dd></div>
        <div className="profile-field"><dt>Email</dt><dd>{profile.email || "-"}</dd></div>
        <div className="profile-field"><dt>Age</dt><dd>{profile.age ?? "-"}</dd></div>
        {profile.is_acting_driver && <div className="profile-field"><dt>Drives (acting)</dt><dd>{[...(profile.acting_car_categories || []), ...(profile.acting_transmissions || [])].map(label).join(", ") || "-"}</dd></div>}
        {profile.bio && <div className="profile-field"><dt>About</dt><dd>{profile.bio}</dd></div>}
      </dl>
      {docs.length > 0 && <div className="kyc-table-wrap"><table className="kyc-table"><thead><tr><th>Document</th><th>Group</th><th>Needed</th></tr></thead>
        <tbody>{docs.map(doc => <tr key={`${doc.scope}-${doc.kind}`}><td>{doc.label}</td><td>{doc.scope}</td><td>{doc.required ? "Required" : "Optional"}</td></tr>)}</tbody></table></div>}
    </section>}
    {vehicles && <section className="panel" aria-label="Partner cars">
      <PanelTitle title="Cars" subtitle="Own car and fleet cars with photos and charges" icon={CarFront}/>
      {vehicles.length === 0 ? <p className="muted small">No cars on this account.</p> : <div className="kyc-table-wrap"><table className="kyc-table">
        <thead><tr><th>Car</th><th>Type</th><th>Category</th><th>Photos</th><th>Charges</th><th>Action</th></tr></thead>
        <tbody>{vehicles.map(car => <React.Fragment key={car.id}>
          <tr>
            <td><strong>{car.registration_number}</strong><br/><small>{car.make_model}</small></td>
            <td>{car.is_fleet_vehicle ? `Fleet car (${label(car.fleet_status)})` : "Own car"}</td>
            <td>{car.taxi_category_name || label(car.category) || "-"}</td>
            <td>{photoProgress(car.photo_count).text}</td>
            <td><RateRange range={car.rate_range}/></td>
            <td><button type="button" className="btn secondary" onClick={() => setOpenPhotos(openPhotos === car.id ? "" : car.id)}>{openPhotos === car.id ? "Hide photos" : "View photos"}</button></td>
          </tr>
          {openPhotos === car.id && <tr><td colSpan={6}><VehiclePhotos vehicleId={car.id}/></td></tr>}
        </React.Fragment>)}</tbody>
      </table></div>}
    </section>}
  </>;
}

// GET /admin/bookings/{id}/events.
export function BookingTimeline({ bookingId }) {
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setEvents(sortedEvents((await api.get(`/api/v1/admin/bookings/${encodeURIComponent(bookingId)}/events`)).data));
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }, [bookingId]);
  useEffect(() => { load(); }, [load]);
  return <section className="panel" aria-label="Booking timeline">
    <div className="manual-panel-head"><PanelTitle title="Trip timeline" subtitle="Status changes, SOS, cancellations, breakdowns and fleet assignment" icon={Clock3}/><RefreshButton onClick={load} busy={busy}/></div>
    {error && <Feedback message={`Could not load the timeline: ${error}`} error/>}
    {busy && !events.length ? <div className="loading-row">Loading timeline…</div> : events.length === 0 ? <p className="muted small">No events recorded for this booking yet.</p>
      : <ol className="booking-timeline">{events.map(event => <li key={event.id} className={event.event_type?.startsWith("sos") ? "sos" : ""}>
        <b>{eventLabel(event.event_type)}</b>
        <span className="muted small"> · {formatDateTime(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ""}</span>
        {eventSummary(event) && <div className="small">{eventSummary(event)}</div>}
      </li>)}</ol>}
  </section>;
}

// Unread booking_sos notifications for the signed-in admin (GET /me/notifications, PATCH .../read).
export function SosAlertBanner({ onOpenBooking }) {
  const [alerts, setAlerts] = useState([]);
  const [error, setError] = useState("");
  const timer = useRef(null);
  const load = useCallback(async () => {
    try {
      setAlerts(unreadSosAlerts((await api.get("/api/v1/me/notifications", { params: { page: 1, per_page: 50 } })).data));
      setError("");
    } catch (err) {
      setError(formatError(err));
    }
  }, []);
  useEffect(() => {
    load();
    timer.current = window.setInterval(load, 30000);
    return () => window.clearInterval(timer.current);
  }, [load]);
  async function acknowledge(alert) {
    try {
      await api.patch(`/api/v1/me/notifications/${encodeURIComponent(alert.id)}/read`);
      setAlerts(current => current.filter(item => item.id !== alert.id));
    } catch (err) {
      setError(formatError(err));
    }
  }
  if (!alerts.length) return null;
  return <div className="notice warning-notice sos-alert" role="alert">
    <AlertTriangle size={18}/>
    <div>
      <b>{alerts.length === 1 ? "A customer pressed SOS" : `${alerts.length} SOS alerts`}</b>
      {alerts.map(alert => <p key={alert.id}>
        Booking {alert.reference || alert.bookingId} · {formatDateTime(alert.createdAt)}{" "}
        {alert.bookingId && <button type="button" className="text-button" onClick={() => onOpenBooking?.(alert.bookingId)}>Open booking</button>}{" "}
        <button type="button" className="text-button" onClick={() => acknowledge(alert)}>Mark handled</button>
      </p>)}
      {error && <p className="small">{error}</p>}
    </div>
  </div>;
}


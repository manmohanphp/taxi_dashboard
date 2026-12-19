import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_LABELS, documentLabel, readableIssue } from "../src/lib/documentLabels.js";
import { DOCUMENT_TYPES } from "../src/lib/documentUpdates.js";
import { driverDocumentPresentation } from "../src/lib/driverDocuments.js";
import {
  dispatchLevelLabel, estimateText, eventLabel, eventSummary, fleetListParams, fleetVerifyError, partnerRoles, photoProgress,
  rateRangeLines, requiredDocumentRows, serviceModeLabel, sortedEvents, tripTypeLabel, unreadSosAlerts,
} from "../src/lib/adminOps.js";

// Backend DocumentType (app/schemas/document_updates.py) at mysql_0034.
const BACKEND_TYPES = ["aadhaar", "licence", "registration", "insurance", "fitness", "permit", "police_verification", "puc", "profile_photo",
  "business_registration", "business_pan", "address_proof", "tourist_licence"];

test("every backend document type has a readable label and is filterable", () => {
  assert.deepEqual([...DOCUMENT_TYPES].sort(), [...BACKEND_TYPES].sort());
  for (const kind of BACKEND_TYPES) {
    assert.ok(DOCUMENT_LABELS[kind], kind);
    assert.doesNotMatch(documentLabel(kind), /_/);
  }
  assert.equal(documentLabel("puc"), "Pollution certificate (PUC)");
  assert.equal(documentLabel("unknown_kind"), "Unknown kind");
  assert.equal(documentLabel(null), "-");
  assert.equal(driverDocumentPresentation({ kind: "business_pan" }, "documents").label, "Business PAN");
  assert.equal(driverDocumentPresentation({}, "aadhaar").label, "Aadhaar submission");
});

test("submission issues read as document names without vehicle ids", () => {
  assert.equal(readableIssue("licence: upload required"), "Driving licence: upload required");
  assert.equal(readableIssue("3f2504e0-4f89-41d3-9a0c-0305e82c3301/insurance: expiry missing or expired"), "Insurance: expiry missing or expired");
  assert.equal(readableIssue("car_photos: add at least 4 photos of DL01AB1234"), "Car photos: add at least 4 photos of DL01AB1234");
  assert.equal(readableIssue("business_registration: upload required"), "Business registration (GST / Udyam / Shop & Est.): upload required");
  assert.equal(readableIssue("Something plain"), "Something plain");
});

test("fleet queue params, photo progress and verify errors", () => {
  assert.deepEqual(fleetListParams({ status: "pending_verification", page: 2 }), { page: 2, per_page: 20, status: "pending_verification" });
  assert.deepEqual(fleetListParams({ status: "bogus" }), { page: 1, per_page: 20 });
  assert.deepEqual(photoProgress(3), { count: 3, ready: false, text: "3/4 car photos" });
  assert.equal(photoProgress(6).ready, true);
  const missing = { response: { status: 409, data: { error: { code: "CAR_PHOTOS_MISSING", message: "The fleet owner has added 2 of the 4–6 car photos needed" } } } };
  assert.match(fleetVerifyError(missing), /added 2 of the 4/);
  assert.match(fleetVerifyError({ response: { status: 409, data: { error: { code: "http_409", message: "Vehicle is not awaiting verification" } } } }), /not awaiting/);
  assert.match(fleetVerifyError({ response: { status: 404, data: {} } }), /not found/);
});

test("charges show as rupee ranges", () => {
  assert.deepEqual(rateRangeLines({ day_min_paise: 50000, day_max_paise: 80000, night_min_paise: null, night_max_paise: null, km_min_paise: 1200, km_max_paise: 1200 }),
    ["Day charge: ₹500 – ₹800", "Per km: ₹12"]);
  assert.deepEqual(rateRangeLines(null), []);
  assert.equal(estimateText({ min_estimate_paise: 250000, max_estimate_paise: 310000 }), "₹2,500 – ₹3,100");
  assert.equal(estimateText({}), "-");
});

test("partner roles and the role-based document checklist", () => {
  const profile = { can_drive_own_car: false, is_acting_driver: true, is_fleet_agency: true, agency_name: "Shiv Tours",
    required_documents: [{ kind: "aadhaar", scope: "personal", required: true }, { kind: "tourist_licence", scope: "agency", required: false }] };
  assert.deepEqual(partnerRoles(profile), ["Acting driver", "Fleet agency (Shiv Tours)"]);
  assert.deepEqual(requiredDocumentRows(profile), [
    { kind: "aadhaar", label: "Aadhaar", scope: "Personal", required: true },
    { kind: "tourist_licence", label: "Tourist transport licence", scope: "Fleet agency", required: false },
  ]);
  assert.deepEqual(partnerRoles(null), []);
});

test("booking timeline labels and summaries", () => {
  const events = sortedEvents([
    { id: "2", event_type: "sos_sms", payload: { configured: true, sent: 2, failed: 1 }, created_at: "2026-12-17T10:01:00Z" },
    { id: "1", event_type: "sos", payload: '{"status":"in_progress"}', created_at: "2026-12-17T10:00:00Z" },
  ]);
  assert.deepEqual(events.map(e => e.id), ["1", "2"]);
  assert.equal(eventLabel("sos"), "SOS pressed");
  assert.equal(eventLabel("replacement_proposed"), "Replacement proposed");
  assert.equal(eventSummary(events[0]), "Status: In progress");
  assert.equal(eventSummary(events[1]), "2 sent, 1 failed");
  assert.equal(eventSummary({ event_type: "sos_sms", payload: { configured: false, sent: 0, failed: 0 } }), "Not sent: SMS sender is not configured");
  assert.equal(eventSummary({ event_type: "cancelled", payload: { reason: "customer_no_show", by: "driver" } }), "Reason: Customer no show · By driver");
  assert.equal(eventSummary({ event_type: "fleet_assigned", payload: { vehicle_id: "v", agency_driver_id: "d" } }), "");
  assert.equal(eventSummary({ event_type: "x", payload: "not json" }), "");
});

test("only unread SOS notifications become alerts", () => {
  const alerts = unreadSosAlerts({ items: [
    { id: "a", event_type: "booking_sos", payload: '{"booking_id":"b1","public_reference":"TG123"}', read_at: null, created_at: "t1" },
    { id: "b", event_type: "booking_sos", payload: '{"booking_id":"b2"}', read_at: "2026-12-17T10:00:00Z", created_at: "t2" },
    { id: "c", event_type: "trip_assigned", payload: '{"booking_id":"b3"}', read_at: null, created_at: "t3" },
  ] });
  assert.deepEqual(alerts, [{ id: "a", bookingId: "b1", reference: "TG123", createdAt: "t1" }]);
  assert.deepEqual(unreadSosAlerts(null), []);
});

test("ride request service, trip type and dispatch labels", () => {
  assert.equal(serviceModeLabel("driver_only"), "Driver only");
  assert.equal(tripTypeLabel("round_trip"), "Round trip");
  assert.equal(dispatchLevelLabel(null), "All partners");
  assert.equal(dispatchLevelLabel(2), "Batch 2");
});

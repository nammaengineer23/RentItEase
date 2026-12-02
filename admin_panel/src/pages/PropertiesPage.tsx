import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  deleteProperty,
  approveProperty,
  getProperties,
  getProperty,
  hideProperty,
  unhideProperty,
  type AdminPropertyDetails,
  type AdminPropertyListItem,
} from "../api/propertiesApi";
import { Pagination } from "../components/Pagination";

type StatusFilter = "ALL" | "PENDING" | "AVAILABLE" | "HIDDEN";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function formatPrice(value: number | string): string {
  const amount = Number(value);
  return Number.isNaN(amount) ? String(value) : `₹${amount.toLocaleString("en-IN")}`;
}

function PropertyDetailsPanel({ property, onClose }: { property: AdminPropertyDetails; onClose: () => void }) {
  const amenities = property.amenities
    ?.map((item) => item.amenity?.name)
    .filter((name): name is string => Boolean(name)) ?? [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card user-details-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{property.title}</h2>
            <p>{property.city}{property.locality ? `, ${property.locality}` : ""}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>

        {property.primaryImage && <img className="property-detail-image" src={property.primaryImage} alt={property.title} />}

        <div className="user-detail-grid">
          <div><span>Owner</span><strong>{property.owner.fullName}</strong></div>
          <div><span>Owner email</span><strong>{property.owner.email}</strong></div>
          <div><span>Rent</span><strong>{formatPrice(property.price)}</strong></div>
          <div><span>Security deposit</span><strong>{property.securityDeposit !== undefined ? formatPrice(property.securityDeposit) : "—"}</strong></div>
          <div><span>Status</span><strong>{!property.isVerified ? "Pending approval" : property.isAvailable ? "Available" : "Hidden / Unavailable"}</strong></div>
          <div><span>Property type</span><strong>{property.propertyType ?? "—"}</strong></div>
          <div><span>Furnishing</span><strong>{property.furnishing ?? "—"}</strong></div>
          <div><span>Bedrooms</span><strong>{property.bedrooms ?? "—"}</strong></div>
          <div><span>Bathrooms</span><strong>{property.bathrooms ?? "—"}</strong></div>
          <div><span>Area</span><strong>{property.area !== undefined ? `${property.area} sq.ft` : "—"}</strong></div>
          <div><span>Parking</span><strong>{property.parking === undefined ? "—" : property.parking ? "Yes" : "No"}</strong></div>
          <div><span>Pet friendly</span><strong>{property.petFriendly === undefined ? "—" : property.petFriendly ? "Yes" : "No"}</strong></div>
          <div><span>Daily rental</span><strong>{property.dailyRentEnabled ? property.dailyRent != null ? formatPrice(property.dailyRent) : "Enabled" : "No"}</strong></div>
          <div><span>Coordinates</span><strong>{property.latitude != null && property.longitude != null ? `${property.latitude}, ${property.longitude}` : "—"}</strong></div>
          <div><span>Favorites</span><strong>{property.totalFavorites}</strong></div>
          <div><span>Visits</span><strong>{property.totalVisits}</strong></div>
          <div><span>Reviews</span><strong>{property.totalReviews}</strong></div>
          <div><span>Created</span><strong>{formatDate(property.createdAt)}</strong></div>
        </div>

        {property.description && <div className="detail-section"><h3>Description</h3><p>{property.description}</p></div>}

        {(property.address || property.landmark) && (
          <div className="detail-section">
            <h3>Address</h3>
            <p>{property.address}{property.locality ? `, ${property.locality}` : ""}{property.city ? `, ${property.city}` : ""}{property.state ? `, ${property.state}` : ""}{property.country ? `, ${property.country}` : ""}{property.pincode ? ` - ${property.pincode}` : ""}</p>
            {property.landmark && <p><strong>Landmark:</strong> {property.landmark}</p>}
          </div>
        )}

        {amenities.length > 0 && <div className="detail-section"><h3>Amenities</h3><p>{amenities.join(", ")}</p></div>}

        {property.images && property.images.length > 0 && (
          <div className="detail-section">
            <h3>All property photos ({property.images.length})</h3>
            <div className="property-image-list">
              {property.images.map((image) => <img key={image.id} src={image.imageUrl} alt={property.title} />)}
            </div>
          </div>
        )}

        {property.videoUrl && (
          <div className="detail-section">
            <h3>Property video tour</h3>
            <video controls preload="metadata" style={{ width: "100%", maxHeight: 480, borderRadius: 12 }}>
              <source src={property.videoUrl} />
              Your browser does not support video playback.
            </video>
          </div>
        )}
      </div>
    </div>
  );
}

export function PropertiesPage() {
  const [searchParams] = useSearchParams();
  const [properties, setProperties] = useState<AdminPropertyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedProperty, setSelectedProperty] = useState<AdminPropertyDetails | null>(null);
  const [propertyToApprove, setPropertyToApprove] = useState<AdminPropertyListItem | null>(null);
  const [approveForSocialMedia, setApproveForSocialMedia] = useState(false);
  const [approvalNotice, setApprovalNotice] = useState("");
  const [busyPropertyId, setBusyPropertyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  async function loadProperties() {
    setLoading(true);
    setError("");
    try { setProperties(await getProperties()); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to load properties."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadProperties(); }, []);

  useEffect(() => {
    const query = searchParams.get("search");
    if (query) setSearch(query);
  }, [searchParams]);

  useEffect(() => {
    const recordId = searchParams.get("record");
    if (!recordId || loading) return;
    void handleViewProperty(recordId);
  }, [searchParams, loading]);

  const filteredProperties = useMemo(() => {
    const query = search.trim().toLowerCase();
    return properties.filter((property) => {
      const matchesSearch = !query || property.title.toLowerCase().includes(query) || property.city.toLowerCase().includes(query) || (property.locality ?? "").toLowerCase().includes(query) || property.owner.fullName.toLowerCase().includes(query) || property.owner.email.toLowerCase().includes(query);
      const matchesStatus = statusFilter === "ALL" || (statusFilter === "PENDING" && !property.isVerified) || (statusFilter === "AVAILABLE" && property.isVerified && property.isAvailable) || (statusFilter === "HIDDEN" && !property.isAvailable);
      return matchesSearch && matchesStatus;
    });
  }, [properties, search, statusFilter]);

  useEffect(() => { setPage(1); }, [search, statusFilter]);
  const paginatedProperties = filteredProperties.slice((page - 1) * pageSize, page * pageSize);

  async function handleViewProperty(id: string) {
    try { setSelectedProperty(await getProperty(id)); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to load property details."); }
  }

  async function handleToggleVisibility(property: AdminPropertyListItem) {
    const action = property.isAvailable ? "hide" : "unhide";
    if (!window.confirm(`Are you sure you want to ${action} "${property.title}"?`)) return;
    setBusyPropertyId(property.id); setError("");
    try {
      const updated = property.isAvailable ? await hideProperty(property.id) : await unhideProperty(property.id);
      setProperties((current) => current.map((item) => item.id === property.id ? { ...item, ...updated } : item));
      if (selectedProperty?.id === property.id) setSelectedProperty((current) => current ? { ...current, ...updated } : current);
    } catch (err) { setError(err instanceof Error ? err.message : `Unable to ${action} property.`); }
    finally { setBusyPropertyId(null); }
  }

  async function handleApprove(property: AdminPropertyListItem, includeSocialMedia: boolean) {
    setBusyPropertyId(property.id); setError(""); setApprovalNotice("");
    try {
      const updated = await approveProperty(property.id, includeSocialMedia);
      setProperties((current) => current.map((item) => item.id === property.id ? { ...item, ...updated } : item));
      if (selectedProperty?.id === property.id) setSelectedProperty((current) => current ? { ...current, ...updated } : current);

      const preparation = updated.socialMediaPreparation;
      if (includeSocialMedia && preparation?.skipped) {
        setApprovalNotice(`"${property.title}" was approved. Social-media preparation was skipped: ${preparation.reason ?? "Owner consent is required."}`);
      } else if (includeSocialMedia && preparation?.reviewRequired) {
        setApprovalNotice(preparation.message ?? `"${property.title}" was approved and a reel was prepared for admin review. Nothing was published.`);
      } else {
        setApprovalNotice(`"${property.title}" was approved.`);
      }

      setPropertyToApprove(null);
      setApproveForSocialMedia(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to approve property.");
    } finally {
      setBusyPropertyId(null);
    }
  }

  async function handleDelete(property: AdminPropertyListItem) {
    if (!window.confirm(`Delete "${property.title}"? This action cannot be undone.`)) return;
    setBusyPropertyId(property.id); setError("");
    try {
      await deleteProperty(property.id);
      setProperties((current) => current.filter((item) => item.id !== property.id));
      if (selectedProperty?.id === property.id) setSelectedProperty(null);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to delete property."); }
    finally { setBusyPropertyId(null); }
  }

  if (loading) return <section className="page-section"><div className="content-card">Loading properties…</div></section>;

  return (
    <section className="page-section">
      <div className="page-heading">
        <div><h2>Property Management</h2><p>Review complete listing details and media before approving RentItEase properties.</p></div>
        <button className="secondary-button" onClick={() => void loadProperties()}>Refresh</button>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {approvalNotice && <div className="success-banner" role="status">{approvalNotice}</div>}

      <div className="content-card">
        <div className="users-toolbar">
          <input className="search-input" type="search" placeholder="Search property, city or owner..."
            maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
          <select className="filter-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
            <option value="ALL">All properties</option><option value="PENDING">Pending approval</option><option value="AVAILABLE">Available</option><option value="HIDDEN">Hidden / unavailable</option>
          </select>
        </div>
        <div className="table-summary">Showing {filteredProperties.length} of {properties.length} properties</div>

        {filteredProperties.length === 0 ? <div className="empty-state"><h3>No properties found</h3><p>Try changing the search or filter criteria.</p></div> : (
          <div className="table-container"><table className="data-table">
            <thead><tr><th>Property</th><th>Owner</th><th>Location</th><th>Rent</th><th>Status</th><th>Activity</th><th>Created</th><th>Actions</th></tr></thead>
            <tbody>{paginatedProperties.map((property) => {
              const busy = busyPropertyId === property.id;
              return <tr key={property.id}>
                <td><div className="user-cell">{property.primaryImage && <img className="property-table-image" src={property.primaryImage} alt="" />}<div><strong>{property.title}</strong><span>{property.id}</span></div></div></td>
                <td><div className="user-cell"><strong>{property.owner.fullName}</strong><span>{property.owner.email}</span></div></td>
                <td>{property.city}{property.locality ? `, ${property.locality}` : ""}</td>
                <td>{formatPrice(property.price)}</td>
                <td><span className={!property.isVerified ? "status-badge status-pending" : property.isAvailable ? "status-badge status-active" : "status-badge status-inactive"}>{!property.isVerified ? "Pending approval" : property.isAvailable ? "Available" : "Hidden"}</span></td>
                <td><div className="property-activity"><span>{property.totalFavorites} favorites</span><span>{property.totalVisits} visits</span><span>{property.totalReviews} reviews</span></div></td>
                <td>{formatDate(property.createdAt)}</td>
                <td><div className="table-actions">
                  <button className="table-button" onClick={() => void handleViewProperty(property.id)} disabled={busy}>Review details</button>
                  {!property.isVerified && <button className="table-button" onClick={() => { setPropertyToApprove(property); setApproveForSocialMedia(false); setApprovalNotice(""); }} disabled={busy}>{busy ? "..." : "Approve"}</button>}
                  <button className="table-button" onClick={() => void handleToggleVisibility(property)} disabled={busy}>{busy ? "..." : property.isAvailable ? "Hide" : "Unhide"}</button>
                  <button className="table-button danger-button" onClick={() => void handleDelete(property)} disabled={busy}>Delete</button>
                </div></td>
              </tr>;
            })}</tbody>
          </table></div>
        )}
      <Pagination page={page} pageSize={pageSize} total={filteredProperties.length} onChange={setPage} />
      </div>

      {propertyToApprove && (
        <div className="modal-overlay" onClick={() => { if (busyPropertyId !== propertyToApprove.id) setPropertyToApprove(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="approve-property-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 id="approve-property-title">Approve property</h2>
                <p>{propertyToApprove.title}</p>
              </div>
              <button className="icon-button" onClick={() => setPropertyToApprove(null)} disabled={busyPropertyId === propertyToApprove.id} aria-label="Close">×</button>
            </div>
            <p>Confirm that you have reviewed the property's details and photos before approving it.</p>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, margin: "18px 0", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={approveForSocialMedia}
                onChange={(event) => setApproveForSocialMedia(event.target.checked)}
                disabled={busyPropertyId === propertyToApprove.id}
                style={{ marginTop: 4 }}
              />
              <span>
                <strong>Approve for social media promotion</strong>
                <span style={{ display: "block", color: "#6b7280", fontSize: 13, marginTop: 4 }}>
                  If selected, prepare a reel only when the owner has already provided social-marketing consent. Admin review is still required before anything is published.
                </span>
              </span>
            </label>
            <div className="table-actions" style={{ justifyContent: "flex-end" }}>
              <button className="secondary-button" onClick={() => setPropertyToApprove(null)} disabled={busyPropertyId === propertyToApprove.id}>Cancel</button>
              <button className="table-button" onClick={() => void handleApprove(propertyToApprove, approveForSocialMedia)} disabled={busyPropertyId === propertyToApprove.id}>
                {busyPropertyId === propertyToApprove.id ? "Approving…" : "Confirm approval"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedProperty && <PropertyDetailsPanel property={selectedProperty} onClose={() => setSelectedProperty(null)} />}
    </section>
  );
}

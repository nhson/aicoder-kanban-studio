"use client";

import { useState } from "react";
import { updateProfile, type ApiUserProfile } from "@/lib/api";

interface Props {
  profile: ApiUserProfile;
  onClose: () => void;
  onUpdate: (p: ApiUserProfile) => void;
}

export const UserSettings = ({ profile, onClose, onUpdate }: Props) => {
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPw && newPw !== confirmPw) {
      setError("New passwords do not match.");
      return;
    }

    const updates: Parameters<typeof updateProfile>[0] = {};
    if (displayName !== (profile.display_name ?? "")) {
      updates.display_name = displayName;
    }
    if (newPw) {
      updates.current_password = currentPw;
      updates.new_password = newPw;
    }

    if (Object.keys(updates).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProfile(updates);
      onUpdate(updated);
      setSuccess("Settings saved.");
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 401) setError("Current password is incorrect.");
      else if (status === 422) setError("Password must be at least 6 characters.");
      else setError("Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onPointerDown={onClose}
    >
      <div
        className="mx-4 w-full max-w-sm rounded-[24px] border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-display text-lg font-semibold text-[var(--navy-dark)]">
            Account Settings
          </h3>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
            aria-label="Close settings"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M11 3L3 11M3 3l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Avatar */}
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary-blue)]/15 text-lg font-bold text-[var(--primary-blue)]">
            {(profile.display_name || profile.username)[0].toUpperCase()}
          </span>
          <div>
            <p className="font-semibold text-sm text-[var(--navy-dark)]">
              {profile.display_name || profile.username}
            </p>
            <p className="text-xs text-[var(--gray-text)]">@{profile.username}</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {/* Display name */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={profile.username}
              className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="Display name"
            />
          </div>

          <hr className="border-[var(--stroke)]" />

          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Change Password
          </p>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-[var(--gray-text)]">Current Password</label>
            <input
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="••••••••"
              className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="Current password"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-[var(--gray-text)]">New Password</label>
            <input
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="Min 6 characters"
              className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="New password"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-[var(--gray-text)]">Confirm New Password</label>
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="Repeat new password"
              className="rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              aria-label="Confirm new password"
            />
          </div>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
          {success && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-600">{success}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-[var(--primary-blue)] py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[var(--stroke)] py-2.5 text-sm font-semibold text-[var(--gray-text)] hover:border-[var(--navy-dark)]"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

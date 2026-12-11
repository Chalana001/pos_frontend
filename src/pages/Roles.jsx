import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "react-hot-toast";

import { rolesAPI } from "../api/roles.api";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import useUnsavedWork from "../hooks/useUnsavedWork";

import Button from "../components/common/Button";
import Card from "../components/common/Card";
import LoadingSpinner from "../components/common/LoadingSpinner";
import SharedModal from "../components/common/Modal";

const emptyCreateForm = { displayName: "", roleRank: "250" };

const Roles = () => {
    const { user } = useAuth();
    const [roles, setRoles] = useState([]);
    const [permissionCatalog, setPermissionCatalog] = useState([]);
    const [selectedRoleId, setSelectedRoleId] = useState(null);
    const [draft, setDraft] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [staleVersion, setStaleVersion] = useState(false);
    const [createOpen, setCreateOpen] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    const [createForm, setCreateForm] = useState(emptyCreateForm);
    const [editForm, setEditForm] = useState({ displayName: "", roleRank: "" });

    const selectedRole = roles.find((role) => role.roleId === selectedRoleId) || null;
    const isOwner = Boolean(user?.authorization?.owner);
    const canCreateRoles = hasPermission(user, "roles.create");
    const canEditGrant = Boolean(selectedRole?.canEditGrants);
    const sortedDraftPermissions = useMemo(
        () => [...(draft?.permissionKeys || [])].sort(),
        [draft?.permissionKeys]
    );
    const currentPermissions = useMemo(
        () => [...(selectedRole?.permissionKeys || [])].sort(),
        [selectedRole?.permissionKeys]
    );
    const grantsDirty = Boolean(selectedRole && draft
        && JSON.stringify(sortedDraftPermissions) !== JSON.stringify(currentPermissions));
    const draftPayload = useMemo(() => draft && selectedRole ? ({
        roleId: selectedRole.roleId,
        permissionKeys: sortedDraftPermissions,
    }) : null, [draft, selectedRole, sortedDraftPermissions]);
    const {
        pendingDraft,
        discardDraft,
        clearDraft,
        saveNow,
        lastSavedAt,
    } = useUnsavedWork({
        kind: "role-grants",
        entityId: selectedRoleId,
        schemaVersion: 1,
        isDirty: grantsDirty,
        payload: draftPayload,
    });

    const load = useCallback(async (preferredRoleId = null) => {
        setLoading(true);
        try {
            const [roleResult, permissionResult] = await Promise.all([
                rolesAPI.list(),
                rolesAPI.permissions(),
            ]);
            const nextRoles = roleResult.data || [];
            setRoles(nextRoles);
            setPermissionCatalog(permissionResult.data || []);
            const next = nextRoles.find((role) => role.roleId === preferredRoleId) || nextRoles[0] || null;
            setSelectedRoleId(next?.roleId || null);
            setDraft(next ? {
                permissionKeys: [...(next.permissionKeys || [])],
            } : null);
            setStaleVersion(false);
        } catch (error) {
            console.error(error);
            toast.error(error?.response?.data?.detail || "Failed to load roles");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const groupedPermissions = useMemo(() => {
        const groups = new Map();
        for (const permission of permissionCatalog) {
            if (!groups.has(permission.area)) groups.set(permission.area, []);
            groups.get(permission.area).push(permission);
        }
        return Array.from(groups, ([area, permissions]) => ({ area, permissions }));
    }, [permissionCatalog]);

    const selectRole = async (role) => {
        if (grantsDirty) await saveNow();
        setSelectedRoleId(role.roleId);
        setDraft({ permissionKeys: [...(role.permissionKeys || [])] });
        setStaleVersion(false);
    };

    const togglePermission = (permissionKey, checked) => {
        setDraft((current) => {
            if (!current) return current;
            const permissions = new Set(current.permissionKeys);
            if (checked) permissions.add(permissionKey);
            else permissions.delete(permissionKey);
            return { ...current, permissionKeys: [...permissions].sort() };
        });
    };

    const savePermissions = async () => {
        if (!selectedRole || !draft || !grantsDirty || !canEditGrant) return;
        setSaving(true);
        try {
            const result = await rolesAPI.updatePermissions(selectedRole.roleId, {
                expectedVersion: selectedRole.version,
                permissionKeys: sortedDraftPermissions,
            });
            setRoles((current) => current.map((role) => role.roleId === result.data.roleId ? result.data : role));
            setDraft({ permissionKeys: [...result.data.permissionKeys] });
            setStaleVersion(false);
            await clearDraft();
            toast.success("Role permissions saved for every user with this role");
        } catch (error) {
            console.error(error);
            if (error?.response?.status === 409) {
                setStaleVersion(true);
                toast.error("This role changed elsewhere. Reload and review the latest grants.");
            } else {
                toast.error(error?.response?.data?.detail || "Failed to save role permissions");
            }
        } finally {
            setSaving(false);
        }
    };

    const reloadAfterConflict = async () => {
        if (grantsDirty && !window.confirm("Discard these unsaved changes and reload the current role?")) return;
        await discardDraft();
        setEditOpen(false);
        await load(selectedRoleId);
    };

    const refreshRoles = async () => {
        if (grantsDirty && !window.confirm("Discard these unsaved grant changes and refresh roles?")) return;
        if (grantsDirty) await discardDraft();
        await load(selectedRoleId);
    };

    const restoreDraft = async () => {
        if (!pendingDraft?.payload || pendingDraft.payload.roleId !== selectedRoleId) return;
        setDraft({ permissionKeys: [...pendingDraft.payload.permissionKeys] });
        await discardDraft();
    };

    const createRole = async () => {
        const displayName = createForm.displayName.trim();
        const roleRank = Number(createForm.roleRank);
        if (!displayName || !Number.isInteger(roleRank) || roleRank < 1 || roleRank > 999) {
            toast.error("Enter a role name and a rank from 1 to 999");
            return;
        }
        setSaving(true);
        try {
            const result = await rolesAPI.create({ displayName, roleRank });
            setCreateOpen(false);
            setCreateForm(emptyCreateForm);
            await load(result.data.roleId);
            toast.success("Custom role created");
        } catch (error) {
            console.error(error);
            toast.error(error?.response?.data?.detail || "Failed to create role");
        } finally {
            setSaving(false);
        }
    };

    const openEditRole = () => {
        if (!selectedRole?.canChangeRank) return;
        setEditForm({ displayName: selectedRole.displayName, roleRank: String(selectedRole.roleRank) });
        setEditOpen(true);
    };

    const updateRole = async () => {
        if (!selectedRole?.canChangeRank) return;
        const displayName = editForm.displayName.trim();
        const roleRank = Number(editForm.roleRank);
        if (!displayName || !Number.isInteger(roleRank) || roleRank < 1 || roleRank > 999) {
            toast.error("Enter a role name and a rank from 1 to 999");
            return;
        }
        setSaving(true);
        try {
            const result = await rolesAPI.update(selectedRole.roleId, {
                expectedVersion: selectedRole.version,
                displayName,
                roleRank,
            });
            setRoles((current) => current.map((role) => role.roleId === result.data.roleId ? result.data : role)
                .sort((left, right) => right.roleRank - left.roleRank));
            setDraft({ permissionKeys: [...result.data.permissionKeys] });
            setEditOpen(false);
            setStaleVersion(false);
            toast.success("Role details updated");
        } catch (error) {
            console.error(error);
            if (error?.response?.status === 409) {
                setStaleVersion(true);
                setEditOpen(false);
                toast.error("This role changed elsewhere. Reload and review the latest details.");
            } else {
                toast.error(error?.response?.data?.detail || "Failed to update role");
            }
        } finally {
            setSaving(false);
        }
    };

    if (loading && roles.length === 0) {
        return <div className="py-12"><LoadingSpinner size="lg" text="Loading roles..." /></div>;
    }

    return (
        <div className="page-enter space-y-6">
            <div className="page-section-enter flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-800">Roles & Permissions</h1>
                    <p className="mt-1 text-sm text-slate-500">Role grants apply to every user assigned to that role.</p>
                </div>
                {canCreateRoles && (
                    <Button onClick={() => setCreateOpen(true)}>
                        <Plus size={18} className="mr-2" /> Create Role
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(240px,320px)_1fr]">
                <Card title="Role hierarchy">
                    <div className="space-y-2">
                        {roles.map((role) => (
                            <button key={role.roleId} type="button"
                                onClick={() => selectRole(role)}
                                className={`w-full rounded-lg border px-3 py-3 text-left transition-colors ${selectedRoleId === role.roleId
                                    ? "border-accent bg-accent-soft"
                                    : "border-slate-200 hover:border-slate-300"}`}>
                                <span className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-slate-800">{role.displayName}</span>
                                    <span className="text-xs text-slate-500">Rank {role.roleRank}</span>
                                </span>
                                <span className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                                    {role.roleKey === "OWNER" && <ShieldCheck size={14} className="text-accent" />}
                                    {role.protectedRole ? "Protected" : role.roleType === "CUSTOM" ? "Custom" : "Predefined"}
                                </span>
                            </button>
                        ))}
                    </div>
                </Card>

                <Card title={selectedRole?.displayName || "Select a role"}
                    action={selectedRole?.canChangeRank ? (
                        <Button size="sm" variant="secondary" disabled={grantsDirty} onClick={openEditRole}>Edit role</Button>
                    ) : null}>
                    {!selectedRole || !draft ? (
                        <p className="text-sm text-slate-500">No role is available for this tenant.</p>
                    ) : (
                        <div className="space-y-5">
                            {selectedRole.protectedRole && (
                                <div className="rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning">
                                    Owner is protected and always retains full tenant authorization.
                                </div>
                            )}
                            {pendingDraft && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent-soft p-3">
                                    <p className="text-sm text-slate-700">Unsaved permission edits were saved on this device.</p>
                                    <div className="flex gap-2">
                                        <Button size="sm" onClick={restoreDraft}>Restore</Button>
                                        <Button size="sm" variant="secondary" onClick={discardDraft}>Discard</Button>
                                    </div>
                                </div>
                            )}
                            {lastSavedAt && grantsDirty && (
                                <p className="text-xs text-slate-500">Draft saved locally {new Date(lastSavedAt).toLocaleTimeString()}.</p>
                            )}
                            <div className="space-y-6">
                                {groupedPermissions.map(({ area, permissions }) => (
                                    <section key={area} className="space-y-2">
                                        <h2 className="border-b border-slate-100 pb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">{area}</h2>
                                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                            {permissions.map((permission) => {
                                                const granted = draft.permissionKeys.includes(permission.key);
                                                const canAdd = isOwner || (permission.delegable && hasPermission(user, permission.key));
                                                return (
                                                    <label key={permission.key}
                                                        className={`flex items-start gap-3 rounded-lg border p-3 ${canEditGrant && (granted || canAdd)
                                                            ? "border-slate-200"
                                                            : "border-slate-100 bg-slate-50 text-slate-400"}`}>
                                                        <input type="checkbox" className="mt-1"
                                                            checked={granted}
                                                            disabled={!canEditGrant || (!granted && !canAdd) || selectedRole.protectedRole}
                                                            onChange={(event) => togglePermission(permission.key, event.target.checked)} />
                                                        <span>
                                                            <span className="block text-sm font-medium text-slate-800">{permission.label}</span>
                                                            <span className="block text-xs text-slate-500">{permission.key}</span>
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </section>
                                ))}
                            </div>
                            {staleVersion && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-soft p-3">
                                    <p className="text-sm text-warning">The role changed elsewhere. Review the latest version before saving.</p>
                                    <Button size="sm" variant="secondary" onClick={reloadAfterConflict}>Reload latest role</Button>
                                </div>
                            )}
                            {selectedRole.canEditGrants && !selectedRole.protectedRole && (
                                <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                                    <p className="text-xs text-slate-500">Changes apply tenant-wide to all users with this role.</p>
                                    <Button disabled={!grantsDirty || saving} onClick={savePermissions}>
                                        <Save size={16} className="mr-2" /> Save grants
                                    </Button>
                                </div>
                            )}
                        </div>
                    )}
                </Card>
            </div>

            <div className="flex justify-end">
                <Button variant="secondary" onClick={refreshRoles} disabled={loading}>
                    <RefreshCw size={16} className="mr-2" /> Refresh roles
                </Button>
            </div>

            <SharedModal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create custom role">
                <div className="space-y-3">
                    <div>
                        <label htmlFor="role-name" className="text-sm font-medium text-slate-700">Role name</label>
                        <input id="role-name" className="input mt-1" value={createForm.displayName}
                            onChange={(event) => setCreateForm({ ...createForm, displayName: event.target.value })}
                            maxLength={80} />
                    </div>
                    <div>
                        <label htmlFor="role-rank" className="text-sm font-medium text-slate-700">Rank (1–999)</label>
                        <input id="role-rank" type="number" min="1" max="999" className="input mt-1"
                            value={createForm.roleRank}
                            onChange={(event) => setCreateForm({ ...createForm, roleRank: event.target.value })} />
                    </div>
                    <p className="text-xs text-slate-500">The role starts with no grants. Set its permissions after creation.</p>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
                    <Button disabled={saving} onClick={createRole}>Create role</Button>
                </div>
            </SharedModal>

            <SharedModal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Edit role details">
                <div className="space-y-3">
                    <div>
                        <label htmlFor="edit-role-name" className="text-sm font-medium text-slate-700">Role name</label>
                        <input id="edit-role-name" className="input mt-1" value={editForm.displayName}
                            onChange={(event) => setEditForm({ ...editForm, displayName: event.target.value })}
                            maxLength={80} />
                    </div>
                    <div>
                        <label htmlFor="edit-role-rank" className="text-sm font-medium text-slate-700">Rank (1–999)</label>
                        <input id="edit-role-rank" type="number" min="1" max="999" className="input mt-1"
                            value={editForm.roleRank}
                            onChange={(event) => setEditForm({ ...editForm, roleRank: event.target.value })} />
                    </div>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
                    <Button disabled={saving} onClick={updateRole}>Save role</Button>
                </div>
            </SharedModal>
        </div>
    );
};

export default Roles;

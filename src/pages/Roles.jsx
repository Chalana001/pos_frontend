import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "react-hot-toast";

import { rolesAPI } from "../api/roles.api";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import useUnsavedWork from "../hooks/useUnsavedWork";

import Button from "../components/common/Button";
import Card from "../components/common/Card";
import LoadingSpinner from "../components/common/LoadingSpinner";
import SharedModal from "../components/common/Modal";

const moves = [
    { direction: "UP", offset: -1, Icon: ArrowUp, label: "up" },
    { direction: "DOWN", offset: 1, Icon: ArrowDown, label: "down" },
];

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
    const [createName, setCreateName] = useState("");
    const [editName, setEditName] = useState("");
    const [draggedRoleId, setDraggedRoleId] = useState(null);
    const [dropTarget, setDropTarget] = useState(null);
    const roleDrag = useRef(null);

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
        const displayName = createName.trim();
        if (!displayName) {
            toast.error("Enter a role name");
            return;
        }
        setSaving(true);
        try {
            const result = await rolesAPI.create({ displayName });
            setCreateOpen(false);
            setCreateName("");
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
        setEditName(selectedRole.displayName);
        setEditOpen(true);
    };

    const updateRole = async () => {
        if (!selectedRole?.canChangeRank) return;
        const displayName = editName.trim();
        if (!displayName) {
            toast.error("Enter a role name");
            return;
        }
        setSaving(true);
        try {
            const result = await rolesAPI.update(selectedRole.roleId, {
                expectedVersion: selectedRole.version,
                displayName,
            });
            setRoles((current) => current.map((role) => role.roleId === result.data.roleId ? result.data : role));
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

    const moveRole = async (role, anchor, direction) => {
        if (saving || loading || staleVersion || grantsDirty || !role.canChangeRank || !anchor
            || (anchor.protectedRole && direction === "UP")) return;
        setSaving(true);
        try {
            const result = await rolesAPI.move(role.roleId, {
                anchorRoleId: anchor.roleId,
                direction,
                expectedVersion: role.version,
                expectedAnchorVersion: anchor.version,
            });
            setRoles(result.data);
            toast.success("Role hierarchy updated");
        } catch (error) {
            if (error?.response?.status === 409) {
                setStaleVersion(true);
                toast.error("The hierarchy changed elsewhere. Reload it before moving a role.");
            } else {
                toast.error(error?.response?.data?.detail || "Failed to move role");
            }
        } finally {
            setSaving(false);
        }
    };

    const targetAtPointer = (event, roleId) => {
        const row = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-hierarchy-role]");
        const anchor = roles.find((role) => role.roleId === row?.dataset.hierarchyRole);
        if (!anchor || anchor.roleId === roleId) return null;
        const bounds = row.getBoundingClientRect();
        const direction = event.clientY < bounds.top + bounds.height / 2 ? "UP" : "DOWN";
        return anchor.protectedRole && direction === "UP" ? null : { anchor, direction };
    };

    const startRoleDrag = (event, role) => {
        if (event.button !== 0 || roleDrag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        roleDrag.current = { role, pointerId: event.pointerId };
        setDraggedRoleId(role.roleId);
    };

    const updateRoleDrag = (event) => {
        const drag = roleDrag.current;
        if (drag?.pointerId !== event.pointerId) return;
        setDropTarget(targetAtPointer(event, drag.role.roleId));
    };

    const clearRoleDrag = (event) => {
        if (roleDrag.current?.pointerId !== event.pointerId) return;
        roleDrag.current = null;
        setDraggedRoleId(null);
        setDropTarget(null);
    };

    const dropRole = (event) => {
        const drag = roleDrag.current;
        if (drag?.pointerId !== event.pointerId) return;
        const target = targetAtPointer(event, drag.role.roleId);
        clearRoleDrag(event);
        if (target) moveRole(drag.role, target.anchor, target.direction);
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
                    <Button disabled={saving || grantsDirty} onClick={() => setCreateOpen(true)}>
                        <Plus size={18} className="mr-2" /> Create Role
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(240px,320px)_1fr]">
                <Card title="Role hierarchy">
                    {isOwner && <p className="mb-3 text-xs text-slate-500">Drag a role to a new position or use the arrows. Changes save immediately.</p>}
                    <div className="space-y-2">
                        {roles.map((role, index) => (
                            <div key={role.roleId} data-hierarchy-role={role.roleId}
                                className={`relative flex items-center rounded-lg border transition-colors ${draggedRoleId === role.roleId ? "opacity-50" : ""} ${selectedRoleId === role.roleId
                                    ? "border-accent bg-accent-soft"
                                    : "border-slate-200 hover:border-slate-300"}`}>
                                {dropTarget?.anchor.roleId === role.roleId && (
                                    <span aria-hidden="true" className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded bg-accent ${dropTarget.direction === "UP" ? "-top-1" : "-bottom-1"}`} />
                                )}
                                {role.canChangeRank && (
                                    <button type="button" aria-label={`Drag ${role.displayName}`}
                                        disabled={saving || loading || staleVersion || grantsDirty}
                                        onPointerDown={(event) => startRoleDrag(event, role)}
                                        onPointerMove={updateRoleDrag} onPointerUp={dropRole}
                                        onPointerCancel={clearRoleDrag} onLostPointerCapture={clearRoleDrag}
                                        className="ml-1 grid h-10 w-8 shrink-0 touch-none select-none place-items-center rounded-md text-slate-500 enabled:cursor-grab enabled:hover:bg-slate-200 disabled:opacity-30">
                                        <GripVertical size={17} aria-hidden="true" />
                                    </button>
                                )}
                                <button type="button" onClick={() => selectRole(role)} disabled={saving}
                                    className="min-w-0 flex-1 rounded-lg px-3 py-3 text-left">
                                    <span className="font-medium text-slate-800">{index + 1}. {role.displayName}</span>
                                    <span className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                                        {role.roleKey === "OWNER" && <ShieldCheck size={14} className="text-accent" />}
                                        {role.protectedRole ? "Protected" : role.roleType === "CUSTOM" ? "Custom" : "Predefined"}
                                    </span>
                                </button>
                                {role.canChangeRank && (
                                    <div className="flex shrink-0 gap-0.5 pr-1">
                                        {moves.map(({ direction, offset, Icon, label }) => {
                                            const anchor = roles[index + offset];
                                            return (
                                                <button key={direction} type="button" aria-label={`Move ${role.displayName} ${label}`}
                                                    disabled={saving || loading || staleVersion || grantsDirty || !anchor?.canChangeRank}
                                                    onClick={() => moveRole(role, anchor, direction)}
                                                    className="grid h-10 w-10 place-items-center rounded-md text-slate-600 hover:bg-slate-200 disabled:opacity-30">
                                                    <Icon size={16} aria-hidden="true" />
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </Card>

                <Card title={selectedRole?.displayName || "Select a role"}
                    action={selectedRole?.canChangeRank ? (
                        <Button size="sm" variant="secondary" disabled={grantsDirty || saving} onClick={openEditRole}>Rename role</Button>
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
                        <input id="role-name" className="input mt-1" value={createName}
                            onChange={(event) => setCreateName(event.target.value)}
                            maxLength={80} />
                    </div>
                    <p className="text-xs text-slate-500">The role starts at the lowest level with no grants.</p>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
                    <Button disabled={saving} onClick={createRole}>Create role</Button>
                </div>
            </SharedModal>

            <SharedModal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Rename role">
                <div className="space-y-3">
                    <div>
                        <label htmlFor="edit-role-name" className="text-sm font-medium text-slate-700">Role name</label>
                        <input id="edit-role-name" className="input mt-1" value={editName}
                            onChange={(event) => setEditName(event.target.value)}
                            maxLength={80} />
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

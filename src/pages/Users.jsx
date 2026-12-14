import React, { useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import { Search, UserPlus, Shield, KeyRound, Crown, ToggleLeft, ToggleRight } from "lucide-react";

import { usersAPI } from "../api/users.api";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import { useBranch } from "../context/BranchContext";

import Card from "../components/common/Card";
import Table from "../components/common/Table";
import Button from "../components/common/Button";
import LoadingSpinner from "../components/common/LoadingSpinner";
import CustomSelect from "../components/common/CustomSelect";
import SharedModal from "../components/common/Modal";

const Users = () => {
    const { user, refreshCurrentUser } = useAuth();
    const { branches } = useBranch(); // for display / assign branch

    const [users, setUsers] = useState([]);
    const [assignableRoles, setAssignableRoles] = useState([]);
    const [accountUsage, setAccountUsage] = useState(null);
    const [loading, setLoading] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");

    // Filters
    const [roleFilter, setRoleFilter] = useState("ALL");
    const [statusFilter, setStatusFilter] = useState("ALL"); // ALL / ENABLED / DISABLED

    // Modals
    const [createOpen, setCreateOpen] = useState(false);
    const [resetOpen, setResetOpen] = useState(false);
    const [assignBranchOpen, setAssignBranchOpen] = useState(false);
    const [ownershipTransferOpen, setOwnershipTransferOpen] = useState(false);
    const [ownershipTargetId, setOwnershipTargetId] = useState("");
    const [ownershipTransferBusy, setOwnershipTransferBusy] = useState(false);

    const [selectedUser, setSelectedUser] = useState(null);

    // Forms
    const [createForm, setCreateForm] = useState({
        username: "",
        password: "",
        roleId: "",
        branchScopeMode: "SELECTED",
        branchIds: [],
    });

    const [resetForm, setResetForm] = useState({
        newPassword: "",
    });

    const [assignForm, setAssignForm] = useState({ roleId: "", branchScopeMode: "SELECTED", branchIds: [] });

    const canReadUsers = hasPermission(user, "users.read");
    const canAssignRoles = hasPermission(user, "users.assign-role");
    const canAssignBranches = hasPermission(user, "users.assign-branch");
    const canCreateUsers = hasPermission(user, "users.create") && canAssignBranches;
    const canManageStatus = hasPermission(user, "users.manage-status");
    const canResetPassword = hasPermission(user, "users.reset-password");
    const canTransferOwnership = Boolean(user?.authorization?.owner)
        && hasPermission(user, "owner.transfer");
    const branchScopeOptions = [{ value: "SELECTED", label: "Selected branches" }];
    if (user?.authorization?.owner) branchScopeOptions.push({ value: "ALL", label: "All branches" });
    const ownershipCandidates = users.filter((candidate) => candidate.enabled
        && candidate.id !== user?.id
        && candidate.roleKey !== "OWNER");
    const selectedOwnershipCandidate = ownershipCandidates.find(
        (candidate) => String(candidate.id) === ownershipTargetId
    );
    const roleFilters = new Map(users.filter((u) => u.roleKey || u.role)
        .map((u) => [u.roleKey || u.role, u.roleName || u.role]));
    assignableRoles.forEach((role) => roleFilters.set(role.roleKey, role.displayName));
    const roleFilterOptions = [
        { value: "ALL", label: "All Roles" },
        ...Array.from(roleFilters, ([value, label]) => ({ value, label })),
    ];
    const statusFilterOptions = [
        { value: "ALL", label: "All Status" },
        { value: "ENABLED", label: "Enabled" },
        { value: "DISABLED", label: "Disabled" },
    ];
    const userRoleOptions = assignableRoles.map((role) => ({
        value: role.roleId,
        label: role.displayName,
        roleKey: role.roleKey,
    }));
    const branchOptions = (branches || [])
        .filter((branch) => Number(branch.id) !== 0)
        .map((branch) => ({
            value: String(branch.id),
            label: branch.name,
        }));

    const fetchUsers = async () => {
        setLoading(true);
        try {
            const res = await usersAPI.list();
            setUsers(res.data || []);
        } catch (err) {
            console.error(err);
            toast.error("Failed to fetch users");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!canReadUsers) return;
        fetchUsers();
        if (canCreateUsers) {
            usersAPI.accountUsage().then((res) => setAccountUsage(res.data)).catch((err) => {
                console.error(err);
                toast.error("Failed to load account usage");
            });
        }
        if (canAssignRoles) {
            usersAPI.assignableRoles().then((res) => setAssignableRoles(res.data || [])).catch((err) => {
                console.error(err);
                toast.error("Failed to load assignable roles");
            });
        }
    }, [canReadUsers, canCreateUsers, canAssignRoles]);

    const branchNameById = useMemo(() => {
        const map = new Map();
        (branches || []).forEach((b) => map.set(Number(b.id), b.name));
        return map;
    }, [branches]);

    const filteredUsers = useMemo(() => {
        let data = [...users];

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            data = data.filter((u) => u.username?.toLowerCase().includes(q));
        }

        if (roleFilter !== "ALL") {
            data = data.filter((u) => (u.roleKey || u.role) === roleFilter);
        }

        if (statusFilter !== "ALL") {
            const enabled = statusFilter === "ENABLED";
            data = data.filter((u) => u.enabled === enabled);
        }

        // sort: active first, then admin/manager/cashier
        data.sort((a, b) => Number(b.enabled) - Number(a.enabled));

        return data;
    }, [users, searchQuery, roleFilter, statusFilter]);

    // ---------- Actions ----------
    const handleCreateUser = async () => {
        if (!createForm.username || !createForm.password || !createForm.roleId) {
            toast.error("Please fill username, password and role");
            return;
        }
        const selectedRole = assignableRoles.find((role) => role.roleId === createForm.roleId);
        if (createForm.branchScopeMode === "SELECTED" && !createForm.branchIds.length) {
            toast.error("Select at least one branch");
            return;
        }
        if (selectedRole?.roleKey === "CASHIER" && createForm.branchIds.length !== 1) {
            toast.error("Cashier accounts require exactly one branch");
            return;
        }

        try {
            await usersAPI.create({
                username: createForm.username.trim(),
                password: createForm.password,
                roleId: createForm.roleId,
                branchScopeMode: createForm.branchScopeMode,
                branchIds: createForm.branchScopeMode === "ALL" ? [] : createForm.branchIds.map(Number),
            });
            toast.success("User created");
            setCreateOpen(false);
            setCreateForm({ username: "", password: "", roleId: "", branchScopeMode: "SELECTED", branchIds: [] });
            fetchUsers();
            usersAPI.accountUsage().then((res) => setAccountUsage(res.data)).catch((err) => {
                console.error(err);
                setAccountUsage(null);
                toast.error("Account usage is unavailable");
            });
        } catch (err) {
            console.error(err);
            usersAPI.accountUsage().then((res) => setAccountUsage(res.data)).catch(() => setAccountUsage(null));
            toast.error(err?.response?.data?.message || "Failed to create user");
        }
    };

    const toggleUserStatus = async (u) => {
        try {
            await usersAPI.updateStatus(u.id, { enabled: !u.enabled });
            toast.success("User status updated");
            fetchUsers();
        } catch (err) {
            console.error(err);
            toast.error("Failed to update status");
        }
    };

    const openReset = (u) => {
        setSelectedUser(u);
        setResetForm({ newPassword: "" });
        setResetOpen(true);
    };

    const handleResetPassword = async () => {
        if (!selectedUser) return;
        if (!resetForm.newPassword || resetForm.newPassword.length < 6) {
            toast.error("Password must be at least 6 characters");
            return;
        }

        try {
            await usersAPI.resetPassword(selectedUser.id, {
                newPassword: resetForm.newPassword,
            });
            toast.success("Password reset successfully");
            setResetOpen(false);
        } catch (err) {
            console.error(err);
            toast.error("Failed to reset password");
        }
    };

    const openAssignBranch = (u) => {
        setSelectedUser(u);
        setAssignForm({
            roleId: u.roleId || "",
            branchScopeMode: u.branchScopeMode === "ALL" ? "ALL" : "SELECTED",
            branchIds: u.branchIds || (u.branchId ? [u.branchId] : []),
        });
        setAssignBranchOpen(true);
    };

    const handleAssignBranch = async () => {
        if (!selectedUser) return;
        const selectedRole = assignableRoles.find((role) => role.roleId === assignForm.roleId);
        if (canAssignRoles && !assignForm.roleId) {
            toast.error("Select a role");
            return;
        }
        if (assignForm.branchScopeMode === "SELECTED" && !assignForm.branchIds.length) {
            toast.error("Select at least one branch");
            return;
        }
        if (selectedRole?.roleKey === "CASHIER" && assignForm.branchIds.length !== 1) {
            toast.error("Cashier accounts require exactly one branch");
            return;
        }

        try {
            if (canAssignRoles) {
                await usersAPI.assignRole(selectedUser.id, {
                    roleId: assignForm.roleId,
                    branchScopeMode: assignForm.branchScopeMode,
                    branchIds: assignForm.branchScopeMode === "ALL" ? [] : assignForm.branchIds.map(Number),
                });
            } else {
                if (assignForm.branchIds.length !== 1) {
                    toast.error("Choose exactly one branch when changing branch access only");
                    return;
                }
                await usersAPI.assignBranch(selectedUser.id, { branchId: Number(assignForm.branchIds[0]) });
            }
            toast.success(canAssignRoles ? "Role and branch scope updated" : "Branch access updated");
            setAssignBranchOpen(false);
            fetchUsers();
        } catch (err) {
            console.error(err);
            toast.error(err?.response?.data?.message || "Failed to update role and branch scope");
        }
    };

    const openOwnershipTransfer = () => {
        setOwnershipTargetId("");
        setOwnershipTransferOpen(true);
    };

    const handleOwnershipTransfer = async () => {
        const target = selectedOwnershipCandidate;
        if (!target) {
            toast.error("Choose an enabled account to receive ownership");
            return;
        }
        setOwnershipTransferBusy(true);
        try {
            const result = await usersAPI.transferOwnership({
                targetUserId: Number(target.id),
                expectedOwnerUserId: Number(user.id),
            });
            toast.success(`${result.data.newOwnerUsername} is now the Owner. Your account is now Admin.`);
            setOwnershipTransferOpen(false);
            await refreshCurrentUser();
            const rolesResult = await usersAPI.assignableRoles();
            setAssignableRoles(rolesResult.data || []);
            fetchUsers();
        } catch (err) {
            console.error(err);
            toast.error(err?.response?.data?.message || "Ownership transfer failed. Your selection was kept.");
        } finally {
            setOwnershipTransferBusy(false);
        }
    };

    // ---------- Table ----------
    const columns = [
        { header: "ID", accessor: "id" },
        { header: "Username", accessor: "username" },
        {
            header: "Role",
            render: (u) => (
                <span
                    className={`px-2 py-1 rounded-full text-xs font-medium ${u.role === "ADMIN"
                        ? "bg-info-soft text-info"
                        : u.role === "MANAGER"
                            ? "bg-slate-100 text-slate-800"
                            : "bg-slate-100 text-slate-800"
                        }`}
                >
                    {u.roleName || u.role}
                </span>
            ),
        },
        {
            header: "Branch",
            render: (u) => (
                <span className="text-sm text-slate-700">
                    {u.branchScopeMode === "ALL"
                        ? "All branches"
                        : (u.branchIds || (u.branchId ? [u.branchId] : []))
                            .map((id) => branchNameById.get(Number(id)) || `Branch ${id}`)
                            .join(", ") || "Unassigned"}
                </span>
            ),
        },
        {
            header: "Status",
            render: (u) => (
                <span
                    className={`px-2 py-1 rounded-full text-xs font-medium ${u.enabled ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
                        }`}
                >
                    {u.enabled ? "Enabled" : "Disabled"}
                </span>
            ),
        },
        {
            header: "Actions",
            render: (u) => {
                const protectedAccount = u.roleKey === "OWNER" || u.id === user?.id;
                return (
                    <div className="flex flex-wrap gap-2">
                        {canManageStatus && !protectedAccount && (
                            <Button size="sm" variant="outline" onClick={() => toggleUserStatus(u)}>
                                {u.enabled ? <><ToggleRight size={16} className="mr-1" /> Disable</>
                                    : <><ToggleLeft size={16} className="mr-1" /> Enable</>}
                            </Button>
                        )}
                        {(canAssignRoles || canAssignBranches) && !protectedAccount && (
                            <Button size="sm" variant="secondary" onClick={() => openAssignBranch(u)}>
                                <Shield size={16} className="mr-1" /> Role & Branches
                            </Button>
                        )}
                        {canResetPassword && !protectedAccount && (
                            <Button size="sm" variant="secondary" onClick={() => openReset(u)}>
                                <KeyRound size={16} className="mr-1" /> Reset Password
                            </Button>
                        )}
                    </div>
                );
            },
        },
    ];

    // ---------- Permission gate ----------
    if (!canReadUsers) {
        return (
            <div className="page-enter space-y-6">
                <h1 className="text-3xl font-bold text-slate-800">User Management</h1>
                <Card className="ops-alert-card" style={{ animationDelay: "70ms" }}>
                    <div className="p-4 bg-warning-soft border border-warning-border rounded-lg">
                        <p className="text-sm text-warning">
                            You do not have permission to view staff accounts.
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="page-enter space-y-6">
            <div className="page-section-enter flex flex-wrap items-center justify-between gap-4" style={{ animationDelay: "40ms" }}>
                <h1 className="text-3xl font-bold text-slate-800">User Management</h1>
                <div className="flex flex-wrap gap-2">
                    {canTransferOwnership && (
                        <Button variant="secondary" onClick={openOwnershipTransfer}>
                            <Crown size={18} className="mr-2" /> Transfer Ownership
                        </Button>
                    )}
                    {canCreateUsers && (
                        <Button disabled={!accountUsage || accountUsage.remaining === 0} onClick={() => setCreateOpen(true)}>
                            <UserPlus size={18} className="mr-2" />
                            Add User
                        </Button>
                    )}
                </div>
            </div>

            {canCreateUsers && (
                <Card className="admin-panel-card" style={{ animationDelay: "70ms" }}>
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-slate-700">Tenant accounts</p>
                            <p className="text-xs text-slate-500">
                                {accountUsage ? "Disabled accounts count toward the limit." : "Account management is paused until tenant authorization is ready."}
                            </p>
                        </div>
                        <p className="text-lg font-semibold text-slate-800">
                            {accountUsage ? `${accountUsage.currentCount} / ${accountUsage.limit}` : "Unavailable"}
                        </p>
                    </div>
                </Card>
            )}

            <Card className="admin-panel-card" style={{ animationDelay: "90ms" }}>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
                    {/* Search */}
                    <div className="relative md:col-span-2">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
                        <input aria-label="Search by username..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
                            placeholder="Search by username..."
                        />
                    </div>

                    {/* Role filter */}
                    <CustomSelect
                        value={roleFilter}
                        onChange={setRoleFilter}
                        options={roleFilterOptions}
                        valueKey="value"
                        labelKey="label"
                        buttonClassName="input"
                    />

                    {/* Status filter */}
                    <CustomSelect
                        value={statusFilter}
                        onChange={setStatusFilter}
                        options={statusFilterOptions}
                        valueKey="value"
                        labelKey="label"
                        buttonClassName="input"
                    />
                </div>

                {loading ? (
                    <div className="py-12">
                        <LoadingSpinner size="lg" text="Loading users..." />
                    </div>
                ) : (
                    <Table columns={columns} data={filteredUsers} emptyMessage="No users match - clear the search or add a user to give a colleague access." />
                )}
            </Card>

            {/* Create Modal */}
            <SharedModal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create User">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                        <label htmlFor="users-username" className="text-sm font-medium text-slate-700">Username</label>
                        <input id="users-username"
                            className="input mt-1"
                            value={createForm.username}
                            onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                            placeholder="username"
                        />
                    </div>

                    <div>
                        <label htmlFor="users-password" className="text-sm font-medium text-slate-700">Password</label>
                        <input id="users-password"
                            type="password"
                            className="input mt-1"
                            value={createForm.password}
                            onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                            placeholder="password"
                        />
                    </div>

                    <div>
                        <label className="text-sm font-medium text-slate-700">Role</label>
                        <CustomSelect
                            value={createForm.roleId}
                            onChange={(value) => {
                                const role = assignableRoles.find((option) => option.roleId === value);
                                setCreateForm({
                                    ...createForm,
                                    roleId: value,
                                    branchScopeMode: role?.roleKey === "CASHIER" ? "SELECTED" : createForm.branchScopeMode,
                                    branchIds: role?.roleKey === "CASHIER" ? createForm.branchIds.slice(0, 1) : createForm.branchIds,
                                });
                            }}
                            options={userRoleOptions}
                            valueKey="value"
                            labelKey="label"
                            placeholder="Select role"
                            className="mt-1"
                            buttonClassName="input"
                        />
                    </div>

                    <div>
                        <label htmlFor="create-user-branch-scope" className="text-sm font-medium text-slate-700">Branch scope</label>
                        <CustomSelect id="create-user-branch-scope" className="mt-1" buttonClassName="input"
                            value={createForm.branchScopeMode} options={branchScopeOptions}
                            valueKey="value" labelKey="label"
                            disabled={!user?.authorization?.owner}
                            onChange={(value) => setCreateForm({ ...createForm, branchScopeMode: value })} />
                    </div>
                    {createForm.branchScopeMode === "SELECTED" && (
                        <fieldset className="md:col-span-2 space-y-2">
                            <legend className="text-sm font-medium text-slate-700">Branches</legend>
                            {branchOptions.map((branch) => (
                                <label key={branch.value} className="flex items-center gap-2 text-sm text-slate-700">
                                    <input type="checkbox" checked={createForm.branchIds.includes(branch.value)}
                                        onChange={(event) => {
                                            const checked = event.target.checked;
                                            const role = assignableRoles.find((option) => option.roleId === createForm.roleId);
                                            const ids = checked
                                                ? [...createForm.branchIds, branch.value]
                                                : createForm.branchIds.filter((id) => id !== branch.value);
                                            setCreateForm({ ...createForm, branchIds: role?.roleKey === "CASHIER" ? ids.slice(-1) : ids });
                                        }} />
                                    {branch.label}
                                </label>
                            ))}
                        </fieldset>
                    )}
                </div>

                <div className="flex justify-end gap-2 mt-4">
                    <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                        Cancel
                    </Button>
                    <Button onClick={handleCreateUser}>Create</Button>
                </div>

                <p className="text-xs text-slate-500 mt-3">
                    Note: Branch is required for CASHIER/MANAGER.
                </p>
            </SharedModal>

            {/* Role and branch scope modal */}
            <SharedModal isOpen={assignBranchOpen} onClose={() => setAssignBranchOpen(false)}
                title={`Manage Access - ${selectedUser?.username || ""}`}>
                <div className="space-y-4">
                    {canAssignRoles && (
                        <div>
                            <label className="text-sm font-medium text-slate-700">Role</label>
                            <CustomSelect value={assignForm.roleId}
                                onChange={(value) => setAssignForm({ ...assignForm, roleId: value })}
                                options={userRoleOptions} valueKey="value" labelKey="label"
                                placeholder="Select role" className="mt-1" buttonClassName="input" />
                        </div>
                    )}
                    {canAssignBranches && (
                        <>
                            <div>
                                <label htmlFor="assign-user-branch-scope" className="text-sm font-medium text-slate-700">Branch scope</label>
                                <CustomSelect id="assign-user-branch-scope" className="mt-1" buttonClassName="input"
                                    value={assignForm.branchScopeMode} options={branchScopeOptions}
                                    valueKey="value" labelKey="label"
                                    disabled={!user?.authorization?.owner}
                                    onChange={(value) => setAssignForm({ ...assignForm, branchScopeMode: value })} />
                            </div>
                            {assignForm.branchScopeMode === "SELECTED" && branchOptions.map((branch) => (
                                <label key={branch.value} className="flex items-center gap-2 text-sm text-slate-700">
                                    <input type="checkbox" checked={assignForm.branchIds.map(String).includes(branch.value)}
                                        onChange={(event) => {
                                            const checked = event.target.checked;
                                            const ids = assignForm.branchIds.map(String);
                                            const next = checked ? [...ids, branch.value] : ids.filter((id) => id !== branch.value);
                                            const role = assignableRoles.find((option) => option.roleId === assignForm.roleId);
                                            setAssignForm({ ...assignForm, branchIds: (!canAssignRoles || role?.roleKey === "CASHIER") ? next.slice(-1) : next });
                                        }} />
                                    {branch.label}
                                </label>
                            ))}
                        </>
                    )}
                </div>
                <div className="flex justify-end gap-2 mt-4">
                    <Button variant="secondary" onClick={() => setAssignBranchOpen(false)}>Cancel</Button>
                    <Button onClick={handleAssignBranch}>Save</Button>
                </div>
            </SharedModal>

            {/* Reset Password Modal */}
            <SharedModal
                isOpen={resetOpen}
                onClose={() => setResetOpen(false)}
                title={`Reset Password - ${selectedUser?.username || ""}`}
            >
                <div>
                    <label htmlFor="users-new-password" className="text-sm font-medium text-slate-700">New Password</label>
                    <input id="users-new-password"
                        type="password"
                        className="input mt-1"
                        value={resetForm.newPassword}
                        onChange={(e) => setResetForm({ newPassword: e.target.value })}
                        placeholder="new password"
                    />
                </div>

                <div className="flex justify-end gap-2 mt-4">
                    <Button variant="secondary" onClick={() => setResetOpen(false)}>
                        Cancel
                    </Button>
                    <Button onClick={handleResetPassword}>Reset</Button>
                </div>
            </SharedModal>

            {/* Ownership transfer modal */}
            <SharedModal isOpen={ownershipTransferOpen} onClose={() => setOwnershipTransferOpen(false)}
                title="Transfer tenant ownership">
                <div className="space-y-4">
                    <p className="text-sm text-slate-600">
                        The selected enabled account becomes Owner. Your account becomes Admin, and both changes take effect on the next request.
                    </p>
                    <fieldset aria-labelledby="ownership-recipient-label" className="space-y-2">
                        <legend id="ownership-recipient-label" className="text-sm font-medium text-slate-700">New Owner</legend>
                        {ownershipCandidates.length === 0 ? (
                            <p className="text-xs text-warning">No other enabled tenant account can receive ownership.</p>
                        ) : (
                            <div className="space-y-2">
                                {ownershipCandidates.map((candidate) => {
                                    const candidateId = String(candidate.id);
                                    const isSelected = candidateId === ownershipTargetId;
                                    return (
                                        <label key={candidateId}
                                            className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors focus-within:ring-2 focus-within:ring-accent/30 ${isSelected
                                                ? "border-accent bg-accent-soft/50"
                                                : "border-slate-200 bg-white hover:bg-slate-50"
                                                } ${ownershipTransferBusy ? "cursor-not-allowed opacity-60" : ""}`}>
                                            <input type="radio" name="ownershipTargetId" value={candidateId}
                                                checked={isSelected} disabled={ownershipTransferBusy}
                                                onChange={(event) => {
                                                    if (event.target.checked) setOwnershipTargetId(candidateId);
                                                }}
                                                className="mt-0.5 h-4 w-4 shrink-0 accent-accent focus:ring-2 focus:ring-accent" />
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-medium text-slate-800">{candidate.username}</span>
                                                <span className="block truncate text-xs text-slate-500">{candidate.roleName || candidate.role}</span>
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </fieldset>
                    <p className="text-xs text-slate-500">
                        This does not create an account and does not change the five-account limit.
                    </p>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                    <Button variant="secondary" disabled={ownershipTransferBusy}
                        onClick={() => setOwnershipTransferOpen(false)}>Cancel</Button>
                    <Button disabled={ownershipTransferBusy || !selectedOwnershipCandidate}
                        onClick={handleOwnershipTransfer}>Transfer ownership</Button>
                </div>
            </SharedModal>
        </div>
    );
};

export default Users;

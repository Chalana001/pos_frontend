import React, { useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import { Search, UserPlus, Shield, KeyRound, ToggleLeft, ToggleRight } from "lucide-react";

import { usersAPI } from "../api/users.api";
import { useAuth } from "../context/AuthContext";
import { useBranch } from "../context/BranchContext";

import Card from "../components/common/Card";
import Table from "../components/common/Table";
import Button from "../components/common/Button";
import LoadingSpinner from "../components/common/LoadingSpinner";
import CustomSelect from "../components/common/CustomSelect";
import SharedModal from "../components/common/Modal";
import { isAssignableOperationalRole } from "../utils/rbacUi";

const Users = () => {
    const { user, can, rbacState, refreshRbac } = useAuth();
    const { branches } = useBranch(); // for display / assign branch
    const { selectedBranchId } = useBranch();

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");

    // Filters
    const [roleFilter, setRoleFilter] = useState("ALL");
    const [statusFilter, setStatusFilter] = useState("ALL"); // ALL / ENABLED / DISABLED

    // Modals
    const [createOpen, setCreateOpen] = useState(false);
    const [resetOpen, setResetOpen] = useState(false);
    const [assignBranchOpen, setAssignBranchOpen] = useState(false);
    const [roleOptions, setRoleOptions] = useState([]);
    const [roleOpen, setRoleOpen] = useState(false);

    const [selectedUser, setSelectedUser] = useState(null);

    // Forms
    const [createForm, setCreateForm] = useState({
        username: "",
        password: "",
        role: "CASHIER",
        branchId: "",
    });

    const [resetForm, setResetForm] = useState({
        newPassword: "",
    });

    const [assignForm, setAssignForm] = useState({
        branchId: "",
    });
    const [roleForm, setRoleForm] = useState({ roleId: "" });

    const isAdmin = user?.role === "ADMIN";
    const canManageUsers = isAdmin || (rbacState.loaded && (can("users.manage") || rbacState.owner));
    const roleFilterOptions = [
        { value: "ALL", label: "All Roles" },
        { value: "ADMIN", label: "ADMIN" },
        { value: "MANAGER", label: "MANAGER" },
        { value: "CASHIER", label: "CASHIER" },
    ];
    const statusFilterOptions = [
        { value: "ALL", label: "All Status" },
        { value: "ENABLED", label: "Enabled" },
        { value: "DISABLED", label: "Disabled" },
    ];
    const userRoleOptions = [
        { value: "CASHIER", label: "CASHIER" },
        { value: "MANAGER", label: "MANAGER" },
        { value: "ADMIN", label: "ADMIN" },
    ];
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
        if (!isAdmin && !(rbacState.loaded && (can("users.manage") || rbacState.owner))) return;
        fetchUsers();
        usersAPI.roles().then((response) => setRoleOptions((response.data || []).filter(isAssignableOperationalRole))).catch((error) => {
            toast.error(error?.response?.data?.detail || "Failed to fetch operational roles");
        });
    }, [isAdmin, can, rbacState]);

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
            data = data.filter((u) => u.role === roleFilter);
        }

        if (statusFilter !== "ALL") {
            const enabled = statusFilter === "ENABLED";
            data = data.filter((u) => u.enabled === enabled);
        }

        // ✅ main branch dropdown filter (selectedBranchId)
        if (selectedBranchId !== 0) {
            data = data.filter((u) =>
                u.role === "ADMIN" || Number(u.branchId) === Number(selectedBranchId)
            );
        }

        // sort: active first, then admin/manager/cashier
        data.sort((a, b) => Number(b.enabled) - Number(a.enabled));

        return data;
    }, [users, searchQuery, roleFilter, statusFilter, selectedBranchId]);

    // ---------- Actions ----------
    const handleCreateUser = async () => {
        if (!createForm.username || !createForm.password || !createForm.role) {
            toast.error("Please fill username, password and role");
            return;
        }

        const payload = {
            username: createForm.username.trim(),
            password: createForm.password,
            role: createForm.role,
            branchId: createForm.branchId ? Number(createForm.branchId) : null,
        };

        try {
            await usersAPI.create(payload);
            toast.success("User created");
            setCreateOpen(false);
            setCreateForm({ username: "", password: "", role: "CASHIER", branchId: "" });
            fetchUsers();
        } catch (err) {
            console.error(err);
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
        setAssignForm({ branchId: u.branchId ?? "" });
        setAssignBranchOpen(true);
    };

    const openRoleAssignment = (u) => {
        setSelectedUser(u);
        setRoleForm({ roleId: u.roleId ? String(u.roleId) : "" });
        setRoleOpen(true);
    };

    const assignRole = async () => {
        if (!selectedUser || !roleForm.roleId) return;
        try {
            const role = roleOptions.find((candidate) => Number(candidate.id) === Number(roleForm.roleId));
            if (!isAssignableOperationalRole(role)) {
                toast.error("Only active operational roles can be assigned here");
                return;
            }
            if (selectedUser.rbacVersion == null) {
                toast.error("User role version is unavailable; refresh and retry");
                return;
            }
            await usersAPI.assignRole(selectedUser.id, {
                roleId: Number(roleForm.roleId),
                expectedVersion: selectedUser.rbacVersion,
            });
            toast.success("Role assigned");
            setRoleOpen(false);
            await fetchUsers();
            await refreshRbac();
        } catch (err) {
            if (err?.response?.status === 409) toast.error("User changed elsewhere; refresh and retry");
            else toast.error(err?.response?.data?.detail || "Failed to assign role");
        }
    };

    const handleAssignBranch = async () => {
        if (!selectedUser) return;
        if (!assignForm.branchId) {
            toast.error("Select a branch");
            return;
        }

        try {
            await usersAPI.assignBranch(selectedUser.id, {
                branchId: Number(assignForm.branchId),
            });
            toast.success("Branch assigned");
            setAssignBranchOpen(false);
            fetchUsers();
        } catch (err) {
            console.error(err);
            toast.error("Failed to assign branch");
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
                    {u.role}
                </span>
            ),
        },
        {
            header: "Branch",
            render: (u) => (
                <span className="text-sm text-slate-700">
                    {u.branchId ? branchNameById.get(Number(u.branchId)) || `Branch ${u.branchId}` : "-"}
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
                const isAdminUser = u.role === "ADMIN";

                return (
                    <div className="flex flex-wrap gap-2">
                        {/* ✅ Enable/Disable */}
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={isAdminUser} // ✅ prevent disabling ADMIN
                            onClick={() => toggleUserStatus(u)}
                            title={isAdminUser ? "Admin cannot be disabled" : ""}
                        >
                            {u.enabled ? (
                                <>
                                    <ToggleRight size={16} className="mr-1" /> Disable
                                </>
                            ) : (
                                <>
                                    <ToggleLeft size={16} className="mr-1" /> Enable
                                </>
                            )}
                        </Button>

                        {/* ✅ Assign branch */}
                        <Button
                            size="sm"
                            variant="secondary"
                            disabled={isAdminUser} // ✅ prevent assigning branch to ADMIN
                            onClick={() => openAssignBranch(u)}
                            title={isAdminUser ? "Admin cannot be assigned to a branch" : ""}
                        >
                            <Shield size={16} className="mr-1" />
                            Assign Branch
                        </Button>

                        <Button size="sm" variant="outline" onClick={() => openRoleAssignment(u)}>
                            <Shield size={16} className="mr-1" /> Assign Role
                        </Button>

                        {/* ✅ Reset password (allowed) */}
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openReset(u)}
                        >
                            <KeyRound size={16} className="mr-1" />
                            Reset Password
                        </Button>
                    </div>
                );
            },
        },
    ];

    // ---------- Non Admin ----------
    if (!canManageUsers) {
        return (
            <div className="page-enter space-y-6">
                <h1 className="text-3xl font-bold text-slate-800">User Management</h1>
                <Card className="ops-alert-card" style={{ animationDelay: "70ms" }}>
                    <div className="p-4 bg-warning-soft border border-warning-border rounded-lg">
                        <p className="text-sm text-warning">
                            ⚠️ Operational role-manager or tenant OWNER authority required.
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="page-enter space-y-6">
            <div className="page-section-enter flex items-center justify-between gap-4" style={{ animationDelay: "40ms" }}>
                <h1 className="text-3xl font-bold text-slate-800">User Management</h1>
                <Button onClick={() => setCreateOpen(true)}>
                    <UserPlus size={18} className="mr-2" />
                    Add User
                </Button>
            </div>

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
                            value={createForm.role}
                            onChange={(value) => setCreateForm({ ...createForm, role: value })}
                            options={userRoleOptions}
                            valueKey="value"
                            labelKey="label"
                            className="mt-1"
                            buttonClassName="input"
                        />
                    </div>

                    <div>
                        <label className="text-sm font-medium text-slate-700">Branch</label>
                        <CustomSelect
                            value={createForm.branchId}
                            onChange={(value) => setCreateForm({ ...createForm, branchId: value })}
                            options={branchOptions}
                            valueKey="value"
                            labelKey="label"
                            placeholder="Select branch"
                            className="mt-1"
                            buttonClassName="input"
                        />
                    </div>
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

            <SharedModal isOpen={roleOpen} onClose={() => setRoleOpen(false)} title="Assign Operational Role">
                <div className="space-y-4">
                    <p className="text-sm text-slate-600">OWNER is managed separately and cannot be assigned here.</p>
                    <CustomSelect value={roleForm.roleId} onChange={(value) => setRoleForm({ roleId: value })} options={roleOptions.map((role) => ({ value: String(role.id), label: role.displayName }))} />
                    <Button onClick={assignRole} disabled={!roleForm.roleId}>Assign Role</Button>
                </div>
            </SharedModal>

            {/* Assign Branch Modal */}
            <SharedModal
                isOpen={assignBranchOpen}
                onClose={() => setAssignBranchOpen(false)}
                title={`Assign Branch - ${selectedUser?.username || ""}`}
            >
                <div>
                    <label className="text-sm font-medium text-slate-700">Branch</label>
                    <CustomSelect
                        value={assignForm.branchId}
                        onChange={(value) => setAssignForm({ branchId: value })}
                        options={branchOptions}
                        valueKey="value"
                        labelKey="label"
                        placeholder="Select branch"
                        className="mt-1"
                        buttonClassName="input"
                    />
                </div>

                <div className="flex justify-end gap-2 mt-4">
                    <Button variant="secondary" onClick={() => setAssignBranchOpen(false)}>
                        Cancel
                    </Button>
                    <Button onClick={handleAssignBranch}>Assign</Button>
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
        </div>
    );
};

export default Users;

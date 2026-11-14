import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, ShieldCheck, ToggleLeft, ToggleRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { usersAPI } from '../api/users.api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import SharedModal from '../components/common/Modal';
import { apiErrorMessage, isAssignableOperationalRole, PROTECTED_OPERATIONAL_ROLE_KEYS } from '../utils/rbacUi';

const EMPTY_FORM = { roleKey: '', displayName: '', templateRoleId: '', permissionKeys: [] };

const RoleManagementPage = () => {
  const { can, rbacState, refreshRbac } = useAuth();
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [rolesResponse, catalogResponse] = await Promise.all([usersAPI.roles(), usersAPI.permissions()]);
      const nextRoles = rolesResponse.data || [];
      setRoles(nextRoles);
      setCatalog(catalogResponse.data || []);
      setSelected((current) => current ? nextRoles.find((role) => role.id === current.id) || null : nextRoles[0] || null);
    } catch (error) {
      setLoadError(apiErrorMessage(error, 'Unable to load role management'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const groupedCatalog = useMemo(() => catalog.reduce((groups, permission) => {
    (groups[permission.category] ||= []).push(permission);
    return groups;
  }, {}), [catalog]);

  const customTemplateRoles = useMemo(() => roles.filter((role) => !role.protectedRole && !PROTECTED_OPERATIONAL_ROLE_KEYS.has(String(role.roleKey || '').toUpperCase())), [roles]);
  const canManageRoles = rbacState.loaded && (can('users.manage') || rbacState.owner);

  const togglePermission = (permissionKey) => {
    setForm((current) => ({
      ...current,
      permissionKeys: current.permissionKeys.includes(permissionKey)
        ? current.permissionKeys.filter((key) => key !== permissionKey)
        : [...current.permissionKeys, permissionKey],
    }));
  };

  const createRole = async () => {
    const roleKey = form.roleKey.trim().toUpperCase();
    const displayName = form.displayName.trim();
    if (!/^[A-Z][A-Z0-9_]{1,79}$/.test(roleKey) || !displayName) {
      toast.error('Use a valid role key and display name');
      return;
    }
    if (PROTECTED_OPERATIONAL_ROLE_KEYS.has(roleKey)) {
      toast.error('OWNER and SUPER_ADMIN are not operational roles');
      return;
    }
    setSaving(true);
    try {
      await usersAPI.createRole({
        roleKey,
        displayName,
        templateRoleId: form.templateRoleId ? Number(form.templateRoleId) : null,
        permissionKeys: form.permissionKeys,
      });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      await load();
      toast.success('Role created');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Role could not be created'));
    } finally {
      setSaving(false);
    }
  };

  const saveRole = async () => {
    if (!selected || !isAssignableOperationalRole({ ...selected, active: true })) return;
    setSaving(true);
    try {
      await usersAPI.updateRole(selected.id, {
        displayName: selected.displayName,
        permissionKeys: selected.permissionKeys,
        expectedVersion: selected.version,
      });
      await load();
      await refreshRbac();
      toast.success('Role updated');
    } catch (error) {
      toast.error(apiErrorMessage(error, error?.response?.status === 409 ? 'Role changed elsewhere; refresh and retry' : 'Role could not be updated'));
    } finally {
      setSaving(false);
    }
  };

  const setRoleStatus = async (role) => {
    if (!role || role.system || role.protectedRole) return;
    const nextActive = !role.active;
    if (!window.confirm(`${nextActive ? 'Activate' : 'Deactivate'} ${role.displayName}?`)) return;
    setSaving(true);
    try {
      await usersAPI.setRoleStatus(role.id, nextActive, role.version);
      await load();
      toast.success(`Role ${nextActive ? 'activated' : 'deactivated'}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, error?.response?.status === 409 ? 'Role changed elsewhere or assigned users prevent this change' : 'Role status could not be changed'));
    } finally {
      setSaving(false);
    }
  };

  if (!rbacState.loaded || loading) return <LoadingSpinner />;
  if (!canManageRoles) return <div className="p-6 text-slate-600">Access denied.</div>;
  if (loadError) return <div className="p-6 space-y-4"><h1 className="text-2xl font-semibold text-slate-900">Operational roles</h1><Card><p className="text-sm text-red-700">{loadError}</p><Button className="mt-4" onClick={load}>Retry</Button></Card></div>;

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Operational roles</h1>
          <p className="text-sm text-slate-500">Reusable permission bundles. Ownership stays separate.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><Plus size={16} className="mr-2" />Create role</Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <Card>
          {roles.length === 0 ? <p className="text-sm text-slate-500">No roles found.</p> : (
            <div className="divide-y divide-slate-100">
              {roles.map((role) => (
                <button key={role.id} type="button" onClick={() => setSelected(role)} className={`w-full px-3 py-3 text-left hover:bg-slate-50 ${selected?.id === role.id ? 'bg-slate-50' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">{role.displayName}</span>
                    {role.system || role.protectedRole ? <ShieldCheck size={15} className="text-slate-400" /> : null}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{role.roleKey} · {role.active ? 'Active' : 'Inactive'} · v{role.version}</div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card>
          {!selected ? <div className="text-sm text-slate-500">Select a role to inspect permissions.</div> : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div><h2 className="text-lg font-semibold text-slate-900">{selected.displayName}</h2><p className="text-xs text-slate-500">{selected.roleKey} · {selected.roleType}</p></div>
                <div className="flex gap-2">
                  {!selected.system && !selected.protectedRole && <Button variant="outline" disabled={saving} onClick={() => setRoleStatus(selected)}>{selected.active ? <ToggleRight size={16} className="mr-2" /> : <ToggleLeft size={16} className="mr-2" />}{selected.active ? 'Deactivate' : 'Activate'}</Button>}
                  {isAssignableOperationalRole({ ...selected, active: true }) && <Button disabled={saving} onClick={saveRole}><Save size={16} className="mr-2" />Save changes</Button>}
                </div>
              </div>
              {Object.entries(groupedCatalog).map(([category, permissions]) => (
                <section key={category}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{category}</h3>
                  <div className="grid gap-2 md:grid-cols-2">
                    {permissions.map((permission) => {
                      const checked = (selected.permissionKeys || []).includes(permission.key);
                      const disabled = selected.system || selected.protectedRole || permission.protectedPermission;
                      return (
                        <label key={permission.key} className={`flex items-start gap-3 rounded border p-3 ${disabled ? 'bg-slate-50' : 'bg-white'}`}>
                          <input type="checkbox" checked={checked} disabled={disabled} onChange={() => setSelected((current) => ({ ...current, permissionKeys: checked ? current.permissionKeys.filter((key) => key !== permission.key) : [...current.permissionKeys, permission.key] }))} />
                          <span><span className="block text-sm font-medium text-slate-800">{permission.label}</span><span className="block text-xs text-slate-500">{permission.description}</span></span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </Card>
      </div>

      <SharedModal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create operational role">
        <div className="space-y-4">
          <input className="w-full rounded border p-2" placeholder="Role key e.g. HEAD_CASHIER" value={form.roleKey} onChange={(event) => setForm({ ...form, roleKey: event.target.value })} />
          <input className="w-full rounded border p-2" placeholder="Display name" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
          <select className="w-full rounded border p-2" value={form.templateRoleId} onChange={(event) => setForm({ ...form, templateRoleId: event.target.value })}>
            <option value="">Start empty</option>
            {customTemplateRoles.map((role) => <option key={role.id} value={role.id}>Clone {role.displayName}</option>)}
          </select>
          <div className="max-h-64 space-y-3 overflow-y-auto rounded border p-3">
            {Object.entries(groupedCatalog).map(([category, permissions]) => (
              <section key={category}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{category}</h3>
                <div className="grid gap-2 md:grid-cols-2">
                  {permissions.filter((permission) => permission.tenantGrantable && !permission.protectedPermission).map((permission) => (
                    <label key={permission.key} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.permissionKeys.includes(permission.key)} onChange={() => togglePermission(permission.key)} />{permission.label}</label>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <Button disabled={saving} onClick={createRole}>{saving ? 'Creating...' : 'Create role'}</Button>
        </div>
      </SharedModal>
    </div>
  );
};

export default RoleManagementPage;

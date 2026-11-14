import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { usersAPI } from '../api/users.api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';

const TenantOwnershipPage = () => {
  const { rbacState, isOfflineSession, logout } = useAuth();
  const { t } = useLanguage();
  const [ownership, setOwnership] = useState(null);
  const [users, setUsers] = useState([]);
  const [targetUserId, setTargetUserId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [ownershipResponse, usersResponse] = await Promise.all([usersAPI.ownership(), usersAPI.list()]);
      setOwnership(ownershipResponse.data);
      setUsers((usersResponse.data || []).filter((candidate) => candidate.enabled && candidate.id !== ownershipResponse.data?.ownerUserId && !["OWNER", "SUPER_ADMIN"].includes(String(candidate.role || "").toUpperCase())));
    } catch (error) {
      toast.error(t('Unable to load tenant ownership'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (!isOfflineSession) load(); }, [isOfflineSession]);

  const transfer = async () => {
    if (!ownership || !targetUserId || !password || submitting) return;
    setSubmitting(true);
    try {
      const reauth = await usersAPI.reauthenticateOwnerTransfer({ password });
      await usersAPI.transferOwnership({
        targetUserId: Number(targetUserId),
        expectedVersion: ownership.version,
        reauthenticationChallenge: reauth.data.challenge,
      });
      setTargetUserId('');
      setPassword('');
      toast.success(t('Ownership transferred. Please sign in again.'));
      await logout();
    } catch (error) {
      toast.error(error.response?.data?.detail || error.response?.data?.message || t('Ownership changed elsewhere; refresh and retry'));
    } finally {
      setSubmitting(false);
    }
  };

  if (isOfflineSession) return <div className="p-6 text-slate-600">{t('Ownership management requires an online session.')}</div>;
  if (loading) return <LoadingSpinner />;
  if (!rbacState.owner || !rbacState.ownerPermissionKeys?.includes('tenant.owner.transfer')) return <div className="p-6 text-slate-600">{t('Tenant owner authority required.')}</div>;

  return (
    <div className="p-6 space-y-5">
      <div><h1 className="text-2xl font-semibold text-slate-900">{t('Tenant ownership')}</h1><p className="text-sm text-slate-500">{t('Ownership is separate from operational roles.')}</p></div>
      <Card>
        <div className="flex items-center gap-3"><ShieldCheck className="text-accent" size={22} /><div><div className="font-medium text-slate-900">{ownership?.status === 'RESOLVED' ? t('Owner resolved') : t('Ownership unresolved')}</div><div className="text-sm text-slate-500">{ownership?.ownerUserId ? `${t('Current owner user')} ${ownership.ownerUserId}` : t('Manual resolution required')}</div></div></div>
      </Card>
      {ownership?.status === 'RESOLVED' && (
        <Card>
          <h2 className="mb-3 font-semibold text-slate-900">{t('Transfer ownership')}</h2>
          <div className="flex flex-wrap gap-3">
            <input className="rounded border p-2" type="password" placeholder={t('Confirm password')} value={password} onChange={(event) => setPassword(event.target.value)} />
            <select className="min-w-64 rounded border p-2" value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)}>
              <option value="">{t('Select enabled employee')}</option>
              {users.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.username} ({candidate.role})</option>)}
            </select>
            <Button disabled={!targetUserId || !password || submitting} onClick={() => { if (window.confirm(t('Transfer ownership to selected employee?'))) transfer(); }}><RefreshCw size={16} className="mr-2" />{submitting ? t('Transferring...') : t('Transfer')}</Button>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t('Transfer invalidates affected sessions and uses the current ownership version.')}</p>
        </Card>
      )}
    </div>
  );
};

export default TenantOwnershipPage;

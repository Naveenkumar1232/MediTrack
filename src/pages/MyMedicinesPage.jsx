import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Pill,
  Search,
  PlusCircle,
  Edit3,
  Trash2,
  Eye,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { updateMedicine, deleteMedicine } from '../services/medicineService';
import { formatDisplayDate } from '../utils/dateUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';

export default function MyMedicinesPage() {
  const { user } = useAuth();
  const { medicines, dataLoading } = useData();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedMed, setSelectedMed] = useState(null);
  const [editingMed, setEditingMed] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return medicines.filter((m) => {
      const matchesSearch =
        m.medicineName?.toLowerCase().includes(search.toLowerCase()) ||
        m.category?.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [medicines, search, statusFilter]);

  if (dataLoading) {
    return <LoadingSpinner label="Loading your medicines..." />;
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingMed) return;
    setSaving(true);
    try {
      await updateMedicine(editingMed.id, {
        medicineName: editingMed.medicineName.trim(),
        category: editingMed.category,
        dosage: `${editingMed.dosageAmount} ${editingMed.dosageUnit}`.trim(),
        dosageAmount: editingMed.dosageAmount,
        dosageUnit: editingMed.dosageUnit,
        frequency: editingMed.frequency,
        startDate: editingMed.startDate,
        endDate: editingMed.endDate || '',
        instructions: editingMed.instructions,
        stockQuantity: Math.max(0, Number(editingMed.stockQuantity) || 0),
        lowStockThreshold: Math.max(0, Number(editingMed.lowStockThreshold) || 0),
        status: editingMed.status,
      });
      toast.success('Medicine updated.');
      setEditingMed(null);
    } catch (err) {
      toast.error(err.message || 'Failed to update medicine.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteMedicine(user.uid, deleteTarget.id);
      toast.success(`${deleteTarget.medicineName} deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete medicine.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Medicines</h1>
          <p className="text-sm text-slate-500">
            Manage prescriptions, dosages, stock levels, and treatment status.
          </p>
        </div>
        <Link
          to="/add-medicine"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-xs transition"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Add Medicine</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by medicine name or category..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:border-sky-500 outline-none"
          />
        </div>
        <div className="flex rounded-xl bg-white border border-slate-200 p-1">
          {['all', 'active', 'completed'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                statusFilter === st
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Medicine Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Pill}
          title={medicines.length === 0 ? 'No medicines registered yet' : 'No matching medicines'}
          description={
            medicines.length === 0
              ? 'Add your first medicine to start scheduling reminders and tracking doses.'
              : 'Try adjusting your search query or status filter.'
          }
          action={
            medicines.length === 0 && (
              <Link
                to="/add-medicine"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700"
              >
                <PlusCircle className="h-4 w-4" /> Add Medicine
              </Link>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((med) => {
            const isLow = med.stockQuantity <= med.lowStockThreshold;
            return (
              <div
                key={med.id}
                className="bg-white rounded-2xl border border-slate-100 shadow-xs p-5 flex flex-col justify-between hover:shadow-md transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-medium text-teal-600">{med.category}</span>
                      <h3 className="text-lg font-bold text-slate-900">{med.medicineName}</h3>
                    </div>
                    <StatusBadge status={med.status} />
                  </div>

                  <div className="mt-4 space-y-1.5 text-sm text-slate-600">
                    <p>
                      <span className="font-medium text-slate-800">Dosage:</span> {med.dosage}
                    </p>
                    <p>
                      <span className="font-medium text-slate-800">Frequency:</span> {med.frequency}
                    </p>
                    <p>
                      <span className="font-medium text-slate-800">Duration:</span>{' '}
                      {formatDisplayDate(med.startDate)} →{' '}
                      {med.endDate ? formatDisplayDate(med.endDate) : 'Ongoing'}
                    </p>
                    <p className="truncate">
                      <span className="font-medium text-slate-800">Instructions:</span>{' '}
                      {med.instructions || 'None'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-100">
                    <span className="text-xs font-medium text-slate-600">Current Stock</span>
                    <span
                      className={`text-sm font-bold flex items-center gap-1 ${
                        isLow ? 'text-amber-600' : 'text-slate-900'
                      }`}
                    >
                      {isLow && <AlertTriangle className="h-3.5 w-3.5" />}
                      {med.stockQuantity} units
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    onClick={() => setSelectedMed(med)}
                    className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition"
                    title="View details"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() =>
                      setEditingMed({
                        ...med,
                        dosageAmount: med.dosageAmount || '1',
                        dosageUnit: med.dosageUnit || 'tablet(s)',
                      })
                    }
                    className="p-2 rounded-lg text-sky-600 hover:bg-sky-50 transition"
                    title="Edit medicine"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(med)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                    title="Delete medicine"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View Details Modal */}
      {selectedMed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-teal-600 uppercase">
                  {selectedMed.category}
                </span>
                <h2 className="text-xl font-bold text-slate-900">{selectedMed.medicineName}</h2>
              </div>
              <button
                onClick={() => setSelectedMed(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm text-slate-700">
              <p>
                <strong>Dosage:</strong> {selectedMed.dosage}
              </p>
              <p>
                <strong>Frequency:</strong> {selectedMed.frequency}
              </p>
              <p>
                <strong>Reminder Times:</strong> {(selectedMed.reminderTimes || []).join(', ')}
              </p>
              <p>
                <strong>Start Date:</strong> {formatDisplayDate(selectedMed.startDate)}
              </p>
              <p>
                <strong>End Date:</strong>{' '}
                {selectedMed.endDate ? formatDisplayDate(selectedMed.endDate) : 'Ongoing'}
              </p>
              <p>
                <strong>Instructions:</strong> {selectedMed.instructions || 'None'}
              </p>
              <p>
                <strong>Stock:</strong> {selectedMed.stockQuantity} (Alert at{' '}
                {selectedMed.lowStockThreshold})
              </p>
              <p>
                <strong>Status:</strong> <StatusBadge status={selectedMed.status} />
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingMed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Medicine</h2>
              <button
                type="button"
                onClick={() => setEditingMed(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
                <input
                  type="text"
                  value={editingMed.medicineName}
                  onChange={(e) =>
                    setEditingMed({ ...editingMed, medicineName: e.target.value })
                  }
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Dosage Amount</label>
                <input
                  type="text"
                  value={editingMed.dosageAmount}
                  onChange={(e) =>
                    setEditingMed({ ...editingMed, dosageAmount: e.target.value })
                  }
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                <input
                  type="text"
                  value={editingMed.dosageUnit}
                  onChange={(e) => setEditingMed({ ...editingMed, dosageUnit: e.target.value })}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <select
                  value={editingMed.status}
                  onChange={(e) => setEditingMed({ ...editingMed, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Stock</label>
                <input
                  type="number"
                  min="0"
                  value={editingMed.stockQuantity}
                  onChange={(e) =>
                    setEditingMed({ ...editingMed, stockQuantity: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
                <input
                  type="date"
                  value={editingMed.endDate || ''}
                  onChange={(e) => setEditingMed({ ...editingMed, endDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Low-Stock Threshold
                </label>
                <input
                  type="number"
                  min="0"
                  value={editingMed.lowStockThreshold}
                  onChange={(e) =>
                    setEditingMed({ ...editingMed, lowStockThreshold: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Instructions</label>
                <input
                  type="text"
                  value={editingMed.instructions || ''}
                  onChange={(e) =>
                    setEditingMed({ ...editingMed, instructions: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMed(null)}
                className="px-4 py-2 rounded-xl text-sm bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Medicine"
        message={`Are you sure you want to delete "${deleteTarget?.medicineName}" and its reminders? This action cannot be undone.`}
        confirmLabel="Delete Medicine"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

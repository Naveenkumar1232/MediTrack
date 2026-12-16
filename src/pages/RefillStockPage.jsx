import { useState } from 'react';
import { PackageCheck, AlertTriangle, RefreshCw, History, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { updateMedicineStock } from '../services/stockService';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';

export default function RefillStockPage() {
  const { user } = useAuth();
  const { medicines, stockHistory, dataLoading } = useData();
  const toast = useToast();

  const [editingMed, setEditingMed] = useState(null);
  const [newQuantity, setNewQuantity] = useState('');
  const [reason, setReason] = useState('Refill / Restock');
  const [saving, setSaving] = useState(false);

  if (dataLoading) {
    return <LoadingSpinner label="Loading stock inventory..." />;
  }

  const outOfStock = medicines.filter((m) => (m.stockQuantity || 0) === 0);
  const lowStock = medicines.filter(
    (m) => (m.stockQuantity || 0) > 0 && m.stockQuantity <= (m.lowStockThreshold || 5)
  );

  const openStockModal = (med) => {
    setEditingMed(med);
    setNewQuantity(String(med.stockQuantity ?? 0));
    setReason('Refill / Restock');
  };

  const handleSaveStock = async (e) => {
    e.preventDefault();
    const qty = Number(newQuantity);
    if (Number.isNaN(qty) || qty < 0) {
      toast.error('Stock quantity cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      await updateMedicineStock({
        userId: user.uid,
        medicineId: editingMed.id,
        newQuantity: qty,
        reason: reason.trim() || 'Manual stock update',
      });
      toast.success(`Updated stock for ${editingMed.medicineName} to ${qty}.`);
      setEditingMed(null);
    } catch (err) {
      toast.error(err.message || 'Failed to update stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Refill & Stock Management</h1>
        <p className="text-sm text-slate-500">
          Stock decrements automatically when doses are taken. Update inventory or review refill
          alerts below.
        </p>
      </div>

      {/* Summary Alert Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <p className="text-xs font-semibold uppercase text-slate-500">Total Tracked</p>
          <p className="text-2xl font-bold text-slate-900 mt-2">{medicines.length}</p>
        </div>
        <div className="bg-amber-50/70 rounded-2xl p-5 border border-amber-200 shadow-xs">
          <p className="text-xs font-semibold uppercase text-amber-800">Low-Stock Warnings</p>
          <p className="text-2xl font-bold text-amber-900 mt-2">{lowStock.length}</p>
        </div>
        <div className="bg-rose-50/70 rounded-2xl p-5 border border-rose-200 shadow-xs">
          <p className="text-xs font-semibold uppercase text-rose-800">Requires Refill (0 left)</p>
          <p className="text-2xl font-bold text-rose-900 mt-2">{outOfStock.length}</p>
        </div>
      </div>

      {/* Inventory Table */}
      {medicines.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title="No medicines to track"
          description="Add a medicine to monitor its available stock and refill alerts."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Available Stock</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-3 px-4">Medicine</th>
                  <th className="py-3 px-4">Available Stock</th>
                  <th className="py-3 px-4">Low-Stock Threshold</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {medicines.map((med) => {
                  const qty = med.stockQuantity ?? 0;
                  const threshold = med.lowStockThreshold ?? 5;
                  const badgeStatus =
                    qty === 0 ? 'out_of_stock' : qty <= threshold ? 'low_stock' : 'active';
                  const badgeLabel =
                    qty === 0 ? 'Refill Needed' : qty <= threshold ? 'Low Stock' : 'In Stock';

                  return (
                    <tr key={med.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{med.medicineName}</p>
                        <p className="text-xs text-slate-500">{med.dosage}</p>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{qty} units</td>
                      <td className="py-3.5 px-4 text-slate-600">{threshold} units</td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={badgeStatus} customLabel={badgeLabel} />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => openStockModal(med)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Update Stock</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock History */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6">
        <div className="flex items-center gap-2 mb-4">
          <History className="h-5 w-5 text-sky-600" />
          <h2 className="text-base font-bold text-slate-900">Stock History</h2>
        </div>
        {stockHistory.length === 0 ? (
          <p className="text-sm text-slate-500">No stock changes recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {stockHistory.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">{item.medicineName}</p>
                  <p className="text-xs text-slate-500">{item.reason}</p>
                </div>
                <span
                  className={`font-bold ${
                    item.quantityChanged >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {item.quantityChanged > 0 ? `+${item.quantityChanged}` : item.quantityChanged}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Update Stock Modal */}
      {editingMed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveStock}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Update Stock: {editingMed.medicineName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMed(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                New Stock Quantity *
              </label>
              <input
                type="number"
                min="0"
                value={newQuantity}
                onChange={(e) => setNewQuantity(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            {Number(newQuantity) <= (editingMed.lowStockThreshold || 5) && (
              <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Quantity is at or below low-stock threshold ({editingMed.lowStockThreshold}).</span>
              </div>
            )}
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
                {saving ? 'Updating...' : 'Save Stock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

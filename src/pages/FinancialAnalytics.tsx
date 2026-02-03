import { useState, useEffect } from 'react';
import {
    Wallet,
    Package,
    TrendingUp
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { format } from 'date-fns';
import { type Medicine, type Bill, type Return } from '../types';

// Extended Interfaces for UI State
interface PendingInvestment extends Medicine {
    selected?: boolean;
}

interface PendingBill extends Bill {
    selected?: boolean;
}

interface PendingReturn extends Return {
    selected?: boolean;
}

const FinancialAnalytics = () => {
    const [activeTab, setActiveTab] = useState<'pending' | 'reports'>('pending');
    const [loading, setLoading] = useState(true);

    // Pending State
    const [pendingInvestments, setPendingInvestments] = useState<PendingInvestment[]>([]);
    const [pendingBills, setPendingBills] = useState<PendingBill[]>([]);
    const [pendingReturns, setPendingReturns] = useState<PendingReturn[]>([]);

    // Report Metrics
    const [lifetimeInvestment, setLifetimeInvestment] = useState(0);
    const [approvedSalesCost, setApprovedSalesCost] = useState(0);
    const [approvedReturnsCost, setApprovedReturnsCost] = useState(0);
    const [totalSalesProfit, setTotalSalesProfit] = useState(0);
    const [totalReturnImpact, setTotalReturnImpact] = useState(0);

    useEffect(() => {
        fetchData();
    }, [activeTab]);

    const fetchData = async () => {
        setLoading(true);
        try {
            if (activeTab === 'pending') {
                await Promise.all([
                    fetchPendingInvestments(),
                    fetchPendingBills(),
                    fetchPendingReturns()
                ]);
            } else {
                await fetchReportMetrics();
            }
        } catch (error) {
            console.error('Error fetching financial data:', error);
        } finally {
            setLoading(false);
        }
    };

    // --- FETCHING LOGIC ---

    const fetchPendingInvestments = async () => {
        const { data } = await supabase.from('medicines').select('*').eq('investment_status', 'pending');
        setPendingInvestments(data || []);
    };

    const fetchPendingBills = async () => {
        // We process bills where profit_status is pending
        const { data } = await supabase.from('bills').select('*').eq('profit_status', 'pending');
        setPendingBills(data || []);
    };

    const fetchPendingReturns = async () => {
        const { data } = await supabase.from('returns').select('*').eq('financial_status', 'pending');
        setPendingReturns(data || []);
    };

    const fetchReportMetrics = async () => {
        // 1. Lifetime Investment (Approved only)
        // Formula: Sum of (purchase_price * total_quantity_added) WHERE investment_status = 'approved' NOT rejected
        // Note: "rejected" items are excluded entirely from math.
        const { data: invData } = await supabase
            .from('medicines')
            .select('purchase_price, total_quantity_added')
            .eq('investment_status', 'approved'); // Explicitly approved

        const totalInv = (invData || []).reduce((acc, curr) => acc + (curr.purchase_price * (curr.total_quantity_added || 0)), 0);
        setLifetimeInvestment(totalInv);

        // 2. Approved Sales Cost (COGS) - Simple: total_amount - total_profit
        const { data: approvedBills } = await supabase
            .from('bills')
            .select('total_amount, total_profit')
            .eq('profit_status', 'approved');

        const totalCOGS = (approvedBills || []).reduce((acc, curr) => {
            return acc + (curr.total_amount - curr.total_profit);
        }, 0);
        setApprovedSalesCost(totalCOGS);


        const { data: returnItems } = await supabase
            .from('returns')
            .select('purchase_price, quantity_returned_packets, quantity_returned_loose, units_per_packet')
            .select(`
            purchase_price,
            quantity_returned_packets,
            quantity_returned_loose,
            return_rate,
            financial_status,
            medicines!inner(units_per_packet)
        `)
            .eq('financial_status', 'approved');

        let returnCost = 0;
        let returnImpact = 0;

        (returnItems || []).forEach((item: any) => {
            const unitsPerPacket = item.medicines?.units_per_packet || 10;
            const totalPackets = item.quantity_returned_loose + (item.quantity_returned_packets * unitsPerPacket);

            const cost = totalPackets * (item.purchase_price || 0);
            returnCost += cost;

            const totalUnits = (item.quantity_returned_packets * unitsPerPacket) + item.quantity_returned_loose;

            const impact = (item.return_rate - item.purchase_price) * totalUnits;

            returnImpact += impact;
            // setApprovedReturnsCost(acc => acc + cost); // Removed accumulation bug
        });
        setApprovedReturnsCost(returnCost);
        setTotalReturnImpact(returnImpact);

        // 4. Sales Profit (Approved)
        const { data: billsProfit } = await supabase
            .from('bills')
            .select('total_profit')
            .eq('profit_status', 'approved');

        const totalProfit = (billsProfit || []).reduce((acc, curr) => acc + curr.total_profit, 0);
        setTotalSalesProfit(totalProfit);
    };

    // --- ACTIONS ---

    const handleBulkAction = async (type: 'investments' | 'bills' | 'returns', action: 'approve' | 'reject') => {
        setLoading(true);
        try {
            const status = action === 'approve' ? 'approved' : 'rejected';

            if (type === 'investments') {
                const selected = pendingInvestments.filter(i => i.selected).map(i => i.id);
                if (!selected.length) return;
                await supabase.from('medicines').update({ investment_status: status }).in('id', selected);
                fetchPendingInvestments();
            }
            else if (type === 'bills') {
                const selected = pendingBills.filter(i => i.selected).map(i => i.id);
                if (!selected.length) return;
                await supabase.from('bills').update({ profit_status: status }).in('id', selected);
                fetchPendingBills();
            }
            else if (type === 'returns') {
                const selected = pendingReturns.filter(i => i.selected).map(i => i.id);
                if (!selected.length) return;
                await supabase.from('returns').update({ financial_status: status }).in('id', selected);
                fetchPendingReturns();
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const toggleSelectAll = (type: 'investments' | 'bills' | 'returns', check: boolean) => {
        if (type === 'investments') {
            setPendingInvestments(prev => prev.map(i => ({ ...i, selected: check })));
        } else if (type === 'bills') {
            setPendingBills(prev => prev.map(i => ({ ...i, selected: check })));
        } else {
            setPendingReturns(prev => prev.map(i => ({ ...i, selected: check })));
        }
    };

    const toggleSelectOne = (type: 'investments' | 'bills' | 'returns', id: string) => {
        if (type === 'investments') {
            setPendingInvestments(prev => prev.map(i => i.id === id ? { ...i, selected: !i.selected } : i));
        } else if (type === 'bills') {
            setPendingBills(prev => prev.map(i => i.id === id ? { ...i, selected: !i.selected } : i));
        } else {
            setPendingReturns(prev => prev.map(i => i.id === id ? { ...i, selected: !i.selected } : i));
        }
    };

    // --- RENDER HELPERS ---

    const renderSection = (title: string, data: any[], type: 'investments' | 'bills' | 'returns', renderRow: (item: any) => React.ReactNode) => (
        <Card className="mb-6 overflow-hidden">
            <div className="p-4 bg-gray-50 border-b border-gray-100 flex justify-between items-center">
                <div className="flex items-center gap-3">
                    <input
                        type="checkbox"
                        onChange={(e) => toggleSelectAll(type, e.target.checked)}
                        className="rounded border-gray-300 w-4 h-4"
                    />
                    <h3 className="font-semibold text-gray-700">{title} <span className="text-gray-400 text-sm font-normal">({data.length})</span></h3>
                </div>
                <div className="flex gap-2">
                    <Button
                        size="sm"
                        variant="outline"
                        className="text-red-600 hover:bg-red-50 border-red-200"
                        onClick={() => handleBulkAction(type, 'reject')}
                        disabled={!data.some(i => i.selected)}
                    >
                        Reject
                    </Button>
                    <Button
                        size="sm"
                        className="bg-green-600 hover:bg-green-700 text-white"
                        onClick={() => handleBulkAction(type, 'approve')}
                        disabled={!data.some(i => i.selected)}
                    >
                        Approve Selected
                    </Button>
                </div>
            </div>
            <div className="divide-y divide-gray-100 max-h-[300px] overflow-y-auto">
                {data.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-sm">No pending items</div>
                ) : (
                    data.map(item => (
                        <div key={item.id} className={`p-4 flex items-center gap-3 hover:bg-gray-50/50 ${item.selected ? 'bg-blue-50/30' : ''}`}>
                            <input
                                type="checkbox"
                                checked={!!item.selected}
                                onChange={() => toggleSelectOne(type, item.id)}
                                className="rounded border-gray-300 w-4 h-4"
                            />
                            {renderRow(item)}
                        </div>
                    ))
                )}
            </div>
        </Card>
    );

    return (
        <div className="space-y-6 pb-20">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Financial Analytics</h1>
                    <p className="text-sm text-gray-500 mt-1">Double-Entry Approval System</p>
                </div>

                <div className="bg-gray-100 p-1 rounded-lg flex items-center">
                    <button
                        onClick={() => setActiveTab('pending')}
                        className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${activeTab === 'pending' ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}
                    >
                        Pending Approvals
                    </button>
                    <button
                        onClick={() => setActiveTab('reports')}
                        className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${activeTab === 'reports' ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}
                    >
                        Live Reports
                    </button>
                </div>
            </div>

            {activeTab === 'pending' ? (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    {renderSection('Pending Investments', pendingInvestments, 'investments', (item: Medicine) => (
                        <div className="flex-1 grid grid-cols-12 gap-4 text-sm items-center">
                            <div className="col-span-4 font-medium text-gray-900">{item.name}</div>
                            <div className="col-span-3 text-gray-500">{item.batch_no}</div>
                            <div className="col-span-3 text-gray-600">Qty: {item.total_quantity_added || item.stock_packets}</div>
                            <div className="col-span-2 text-right font-mono text-gray-900">₹{item.purchase_price}</div>
                        </div>
                    ))}

                    {renderSection('Pending Bills', pendingBills, 'bills', (item: Bill) => (
                        <div className="flex-1 grid grid-cols-12 gap-4 text-sm items-center">
                            <div className="col-span-4 font-medium text-gray-900">{item.customer_name}</div>
                            <div className="col-span-3 text-gray-500">{format(new Date(item.created_at), 'dd MMM HH:mm')}</div>
                            <div className="col-span-3 text-gray-600 truncate">{item.payment_mode}</div>
                            <div className="col-span-2 text-right font-mono text-green-600">+₹{item.total_amount}</div>
                        </div>
                    ))}

                    {renderSection('Pending Wholesaler Returns', pendingReturns, 'returns', (item: Return) => (
                        <div className="flex-1 grid grid-cols-12 gap-4 text-sm items-center">
                            <div className="col-span-4 font-medium text-gray-900">{item.medicine_name}</div>
                            <div className="col-span-3 text-gray-500">{item.reason}</div>
                            <div className="col-span-3 text-gray-600">Rate: ₹{item.return_rate}</div>
                            <div className="col-span-2 text-right font-mono text-red-600">-₹{(item.total_refund_amount || 0).toFixed(2)}</div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in zoom-in duration-300">
                    {/* Metric 1 */}
                    <Card className="p-6 bg-gradient-to-br from-blue-50 to-white border-blue-100">
                        <div className="flex items-center gap-4 mb-4">
                            <div className="p-3 bg-blue-100 text-blue-600 rounded-xl">
                                <Wallet className="h-6 w-6" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-blue-600">Total Investment</p>
                                <p className="text-xs text-blue-400">Lifetime Money Out</p>
                            </div>
                        </div>
                        <h3 className="text-3xl font-bold text-gray-900">₹{lifetimeInvestment.toLocaleString()}</h3>
                    </Card>

                    {/* Metric 2 */}
                    <Card className="p-6 bg-gradient-to-br from-amber-50 to-white border-amber-100">
                        <div className="flex items-center gap-4 mb-4">
                            <div className="p-3 bg-amber-100 text-amber-600 rounded-xl">
                                <Package className="h-6 w-6" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-amber-600">Live Stock Value</p>
                                <p className="text-xs text-amber-400">Current Assets</p>
                            </div>
                        </div>
                        <h3 className="text-3xl font-bold text-gray-900">
                            ₹{(lifetimeInvestment - approvedSalesCost - approvedReturnsCost).toLocaleString()}
                        </h3>
                    </Card>

                    {/* Metric 3 */}
                    <Card className="p-6 bg-gradient-to-br from-green-50 to-white border-green-100">
                        <div className="flex items-center gap-4 mb-4">
                            <div className="p-3 bg-green-100 text-green-600 rounded-xl">
                                <TrendingUp className="h-6 w-6" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-green-600">Net Profit</p>
                                <p className="text-xs text-green-400">Real Money In</p>
                            </div>
                        </div>
                        <h3 className={`text-3xl font-bold ${totalSalesProfit + totalReturnImpact >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                            ₹{(totalSalesProfit + totalReturnImpact).toLocaleString()}
                        </h3>
                        <div className="mt-2 text-xs text-gray-500">
                            Sales: +{totalSalesProfit.toFixed(0)} | Returns: {totalReturnImpact.toFixed(0)}
                        </div>
                    </Card>
                </div>
            )}

        </div>
    );
};

export default FinancialAnalytics;

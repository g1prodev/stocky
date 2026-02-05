import { useState, useEffect } from 'react';
import {
    Wallet,
    Package,
    TrendingUp
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import DatePicker from '../components/ui/DatePicker';
import { format, startOfDay, endOfDay, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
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


    // Pending State
    const [pendingInvestments, setPendingInvestments] = useState<PendingInvestment[]>([]);
    const [pendingBills, setPendingBills] = useState<PendingBill[]>([]);
    const [pendingReturns, setPendingReturns] = useState<PendingReturn[]>([]);

    // Master Data (Fetch Once)
    const [masterInvestments, setMasterInvestments] = useState<any[]>([]);
    const [masterBills, setMasterBills] = useState<any[]>([]);
    const [masterReturns, setMasterReturns] = useState<any[]>([]);
    const [isLoadingMaster, setIsLoadingMaster] = useState(false);
    const [hasFetchedMaster, setHasFetchedMaster] = useState(false);

    // Filter Current State
    const [dateRange, setDateRange] = useState<{ start: Date | null; end: Date | null }>({
        start: startOfDay(new Date()), // Default to Today
        end: endOfDay(new Date())
    });

    // Report Metrics (Derived)

    const [liveStockValue, setLiveStockValue] = useState(0); // Static
    const [totalInvestmentFiltered, setTotalInvestmentFiltered] = useState(0); // Dynamic
    const [netProfitFiltered, setNetProfitFiltered] = useState(0); // Dynamic
    const [salesProfitFiltered, setSalesProfitFiltered] = useState(0);
    const [returnImpactFiltered, setReturnImpactFiltered] = useState(0);


    // Effect 1: Initial Data Fetch (Only when tab changes to reports and not fetched yet)
    useEffect(() => {
        if (activeTab === 'pending') {
            fetchPendingData();
        } else if (activeTab === 'reports' && !hasFetchedMaster) {
            fetchMasterData();
        }
    }, [activeTab]);

    // Effect 2: Local Filtering & Calculation (Runs when dateRange or master data changes)
    useEffect(() => {
        if (activeTab === 'reports') {
            calculateMetrics();
        }
    }, [dateRange, masterInvestments, masterBills, masterReturns, activeTab]);

    const fetchPendingData = async () => {
        await Promise.all([
            fetchPendingInvestments(),
            fetchPendingBills(),
            fetchPendingReturns()
        ]);
    };

    const fetchMasterData = async () => {
        setIsLoadingMaster(true);
        try {
            // 1. Fetch ALL Approved Investments
            const { data: investments } = await supabase
                .from('medicines')
                .select('*')
                .eq('investment_status', 'approved');

            // 2. Fetch ALL Approved Bills
            const { data: bills } = await supabase
                .from('bills')
                .select('*')
                .eq('profit_status', 'approved');

            // 3. Fetch ALL Approved Returns (with joined medicine info for units)
            const { data: returns } = await supabase
                .from('returns')
                .select(`
                    *,
                    medicines!inner(units_per_packet)
                `)
                .eq('financial_status', 'approved');

            setMasterInvestments(investments || []);
            setMasterBills(bills || []);
            setMasterReturns(returns || []);
            setHasFetchedMaster(true);

        } catch (error) {
            console.error('Error fetching master data:', error);
        } finally {
            setIsLoadingMaster(false);
        }
    };

    const calculateMetrics = () => {
        // 1. Live Stock Value (STATIC - Uses Master Data)
        // Formula: Lifetime Investment - Lifetime Sales Cost - Lifetime Return Cost

        // Lifetime Investment
        const totalInv = masterInvestments.reduce((acc, curr) => acc + (curr.purchase_price * (curr.total_quantity_added || 0)), 0);


        // Lifetime Sales Cost (COGS)
        const totalCOGS = masterBills.reduce((acc, curr) => acc + (curr.total_amount - curr.total_profit), 0);

        // Lifetime Return Cost
        let totalReturnCost = 0;
        masterReturns.forEach((item: any) => {
            const uPerPacket = item.medicines?.units_per_packet || 10;
            // Replicating original math exactly:
            const calcUnits = item.quantity_returned_loose + (item.quantity_returned_packets * uPerPacket);
            const cost = calcUnits * (item.purchase_price || 0);
            totalReturnCost += cost;
        });

        setLiveStockValue(totalInv - totalCOGS - totalReturnCost);


        // --- DYNAMIC FILTERING ---
        if (!dateRange.start || !dateRange.end) return;

        // Helper to check date
        const isInRange = (dateStr: string) => {
            const d = new Date(dateStr);
            return isWithinInterval(d, { start: dateRange.start!, end: dateRange.end! });
        };

        // Filter Lists
        const filteredInvestments = masterInvestments.filter(i => isInRange(i.created_at));
        const filteredBills = masterBills.filter(b => isInRange(b.created_at));
        const filteredReturns = masterReturns.filter(r => isInRange(r.return_date));

        // 2. Total Investment (Dynamic)
        const dynInv = filteredInvestments.reduce((acc, curr) => acc + (curr.purchase_price * (curr.total_quantity_added || 0)), 0);
        setTotalInvestmentFiltered(dynInv);

        // 3. Net Profit (Dynamic)
        // Profit from Bills
        const dynProfit = filteredBills.reduce((acc, curr) => acc + curr.total_profit, 0);

        // Return Impact
        let dynReturnImpact = 0;
        filteredReturns.forEach((item: any) => {
            const uPerPacket = item.medicines?.units_per_packet || 10;
            const totalUnits = (item.quantity_returned_packets * uPerPacket) + item.quantity_returned_loose;
            const impact = (item.return_rate - item.purchase_price) * totalUnits;
            dynReturnImpact += impact;
        });

        setSalesProfitFiltered(dynProfit);
        setReturnImpactFiltered(dynReturnImpact);
        setNetProfitFiltered(dynProfit + dynReturnImpact);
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



    // --- ACTIONS ---

    const handleBulkAction = async (type: 'investments' | 'bills' | 'returns', action: 'approve' | 'reject') => {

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

    const renderSection = (title: string, data: any[], type: 'investments' | 'bills' | 'returns', headerContent: React.ReactNode, renderRow: (item: any) => React.ReactNode) => (
        <Card className="mb-8 overflow-hidden rounded-3xl shadow-soft border-none bg-white">
            <div className="p-4 md:p-6 bg-white border-b border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3 md:gap-4 w-full md:w-auto">
                    <input
                        type="checkbox"
                        onChange={(e) => toggleSelectAll(type, e.target.checked)}
                        className="rounded-lg border-gray-300 w-5 h-5 text-brand-secondary focus:ring-brand-secondary"
                    />
                    <h3 className="font-bold text-lg md:text-xl text-gray-800 flex-1 md:flex-none">{title} <span className="text-gray-400 text-sm font-normal ml-2">({data.length})</span></h3>
                </div>
                <div className="flex gap-2 md:gap-3 w-full md:w-auto">
                    <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600 rounded-xl px-4 flex-1 md:flex-none justify-center h-10 md:h-9"
                        onClick={() => handleBulkAction(type, 'reject')}
                        disabled={!data.some(i => i.selected)}
                    >
                        Reject
                    </Button>
                    <Button
                        size="sm"
                        className="bg-brand-secondary hover:opacity-90 text-white rounded-xl shadow-md shadow-green-100 px-6 flex-1 md:flex-none justify-center h-10 md:h-9"
                        onClick={() => handleBulkAction(type, 'approve')}
                        disabled={!data.some(i => i.selected)}
                    >
                        Approve Selected
                    </Button>
                </div>
            </div>
            
            {/* Desktop Header Row */}
            {data.length > 0 && (
                <div className="hidden md:flex px-5 py-3 bg-gray-50/50 text-xs font-semibold text-gray-500 uppercase tracking-wider gap-4 border-b border-gray-50 pl-[3.25rem]">
                    {headerContent}
                </div>
            )}

            <div className="divide-y divide-gray-50 max-h-[400px] overflow-y-auto">
                {data.length === 0 ? (
                    <div className="p-12 text-center text-gray-400 text-sm bg-gray-50/50">No pending items</div>
                ) : (
                    data.map(item => (
                        <div key={item.id} className={`p-4 md:p-5 flex items-start md:items-center gap-3 md:gap-4 hover:bg-brand-bg transition-colors ${item.selected ? 'bg-orange-50' : ''}`}>
                            <input
                                type="checkbox"
                                checked={!!item.selected}
                                onChange={() => toggleSelectOne(type, item.id)}
                                className="mt-1 md:mt-0 rounded-lg border-gray-300 w-5 h-5 text-brand-secondary focus:ring-brand-secondary flex-shrink-0"
                            />
                            {renderRow(item)}
                        </div>
                    ))
                )}
            </div>
        </Card>
    );

    return (
        <div className="space-y-8 pb-20 font-sans">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
                <div>
                    <h1 className="text-3xl font-bold text-gray-800">Financial Analytics</h1>
                    <p className="text-sm text-gray-500 mt-1 font-medium">Double-Entry Approval System</p>
                </div>

                <div className="bg-white p-1.5 rounded-2xl shadow-sm border border-gray-100 flex items-center w-full sm:w-auto overflow-x-auto">
                    <button
                        onClick={() => setActiveTab('pending')}
                        className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'pending' ? 'bg-brand-primary-start text-white shadow-md' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        Pending Approvals
                    </button>
                    <button
                        onClick={() => setActiveTab('reports')}
                        className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'reports' ? 'bg-brand-primary-start text-white shadow-md' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                        Live Reports
                    </button>
                </div>
            </div>

            {activeTab === 'pending' ? (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    {renderSection(
                        'Pending Investments', 
                        pendingInvestments, 
                        'investments', 
                        (
                            <div className="flex-1 grid grid-cols-12 gap-4">
                                <div className="col-span-4">Medicine Name</div>
                                <div className="col-span-3">Batch No</div>
                                <div className="col-span-3">Quantity</div>
                                <div className="col-span-2 text-right">Price</div>
                            </div>
                        ),
                        (item: Medicine) => (
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 text-sm items-start md:items-center">
                            <div className="md:col-span-4 font-medium text-gray-900">
                                <span className="md:hidden text-xs text-gray-400 block mb-1">Name</span>
                                {item.name}
                            </div>
                            <div className="md:col-span-3 text-gray-500 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Batch:</span>
                                <span>{item.batch_no}</span>
                            </div>
                            <div className="md:col-span-3 text-gray-600 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Qty:</span>
                                <span>{item.total_quantity_added || item.stock_packets}</span>
                            </div>
                            <div className="md:col-span-2 text-right font-mono text-gray-900 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Price:</span>
                                <span>₹{item.purchase_price}</span>
                            </div>
                        </div>
                    ))}

                    {renderSection(
                        'Pending Bills', 
                        pendingBills, 
                        'bills', 
                        (
                            <div className="flex-1 grid grid-cols-12 gap-4">
                                <div className="col-span-4">Customer</div>
                                <div className="col-span-3">Date</div>
                                <div className="col-span-3">Payment</div>
                                <div className="col-span-2 text-right">Amount</div>
                            </div>
                        ),
                        (item: Bill) => (
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 text-sm items-start md:items-center">
                            <div className="md:col-span-4 font-medium text-gray-900">
                                <span className="md:hidden text-xs text-gray-400 block mb-1">Customer</span>
                                {item.customer_name}
                            </div>
                            <div className="md:col-span-3 text-gray-500 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Date:</span>
                                <span>{format(new Date(item.created_at), 'dd MMM HH:mm')}</span>
                            </div>
                            <div className="md:col-span-3 text-gray-600 truncate flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Mode:</span>
                                <span>{item.payment_mode}</span>
                            </div>
                            <div className="md:col-span-2 text-right font-mono text-green-600 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Amount:</span>
                                <span>+₹{item.total_amount}</span>
                            </div>
                        </div>
                    ))}

                    {renderSection(
                        'Pending Wholesaler Returns', 
                        pendingReturns, 
                        'returns', 
                        (
                            <div className="flex-1 grid grid-cols-12 gap-4">
                                <div className="col-span-4">Medicine</div>
                                <div className="col-span-3">Reason</div>
                                <div className="col-span-3">Rate</div>
                                <div className="col-span-2 text-right">Refund</div>
                            </div>
                        ),
                        (item: Return) => (
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 text-sm items-start md:items-center">
                            <div className="md:col-span-4 font-medium text-gray-900">
                                <span className="md:hidden text-xs text-gray-400 block mb-1">Medicine</span>
                                {item.medicine_name}
                            </div>
                            <div className="md:col-span-3 text-gray-500 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Reason:</span>
                                <span>{item.reason}</span>
                            </div>
                            <div className="md:col-span-3 text-gray-600 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Rate:</span>
                                <span>₹{item.return_rate}</span>
                            </div>
                            <div className="md:col-span-2 text-right font-mono text-red-600 flex justify-between md:block">
                                <span className="md:hidden text-xs text-gray-400">Refund:</span>
                                <span>-₹{(item.total_refund_amount || 0).toFixed(2)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (

                <div className="space-y-6 animate-in fade-in zoom-in duration-300">

                    {/* --- ENHANCED FILTER TOOLBAR --- */}
                    <div className="bg-white p-2 rounded-3xl shadow-soft border border-gray-100 mb-8 flex flex-col xl:flex-row xl:items-center justify-between gap-4">

                        {/* Left Side: Quick Buttons Pilled Group */}
                        <div className="bg-gray-50/80 p-1.5 rounded-2xl flex flex-wrap justify-center sm:justify-start gap-1 w-full xl:w-auto">
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDateRange({ start: startOfDay(new Date()), end: endOfDay(new Date()) })}
                                className={`rounded-xl px-4 ${dateRange.start?.getDate() === new Date().getDate() && dateRange.end?.getDate() === new Date().getDate() ? 'bg-white text-brand-primary-start shadow-sm font-bold ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-200/50'}`}
                            >
                                Today
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDateRange({ start: startOfMonth(new Date()), end: endOfMonth(new Date()) })}
                                className={`rounded-xl px-4 ${dateRange.start?.getDate() === 1 && dateRange.start?.getMonth() === new Date().getMonth() ? 'bg-white text-brand-primary-start shadow-sm font-bold ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-200/50'}`}
                            >
                                This Month
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDateRange({ start: new Date('2020-01-01'), end: endOfDay(new Date()) })}
                                className={`rounded-xl px-4 ${dateRange.start?.getFullYear() === 2020 ? 'bg-white text-brand-primary-start shadow-sm font-bold ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-200/50'}`}
                            >
                                Lifetime
                            </Button>
                        </div>

                        {/* Divider for Desktop */}
                        <div className="hidden xl:block h-8 w-px bg-gray-100"></div>

                        {/* Right Side: Date Range Input */}
                        <div className="flex flex-col sm:flex-row items-center gap-3 px-2 w-full xl:w-auto justify-center xl:justify-end">
                            <div className="w-full sm:w-auto">
                                <DatePicker
                                    label="From"
                                    labelAlign='left'
                                    value={dateRange.start}
                                    align="right"
                                    maxDate={dateRange.end || undefined}
                                    className="w-full [&>label]:w-12"
                                    onChange={(date) => {
                                        const newStart = startOfDay(date);
                                        if (dateRange.end && newStart > dateRange.end) {
                                            setDateRange({ start: newStart, end: endOfDay(newStart) });
                                        } else {
                                            setDateRange(prev => ({ ...prev, start: newStart }));
                                        }
                                    }}
                                />
                            </div>

                            <div className="hidden sm:block text-gray-300">→</div>

                            <div className="w-full sm:w-auto">
                                <DatePicker
                                    label="To"
                                    labelAlign='left'
                                    value={dateRange.end}
                                    minDate={dateRange.start || undefined}
                                    align="right"
                                    className="w-full [&>label]:w-12"
                                    onChange={(date) => {
                                        const newEnd = endOfDay(date);
                                        if (dateRange.start && newEnd < dateRange.start) {
                                            setDateRange({ start: startOfDay(newEnd), end: newEnd });
                                        } else {
                                            setDateRange(prev => ({ ...prev, end: newEnd }));
                                        }
                                    }}
                                />
                            </div>
                        </div>
                    </div>


                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8">
                        {/* Metric 1 - Total Investment (Dynamic) */}
                        <Card className="p-5 md:p-8 bg-white border-none shadow-soft rounded-3xl relative overflow-hidden group hover:shadow-lg transition-all duration-300">
                            {isLoadingMaster && <div className="absolute inset-0 bg-white/50 backdrop-blur-sm flex items-center justify-center z-10"><div className="animate-spin h-6 w-6 border-2 border-brand-primary-start rounded-full border-t-transparent"></div></div>}
                            <div className="flex items-center gap-4 md:gap-5 mb-4 md:mb-6">
                                <div className="p-3 md:p-4 bg-blue-50 text-blue-500 rounded-2xl group-hover:scale-110 transition-transform">
                                    <Wallet className="h-6 w-6 md:h-7 md:w-7" />
                                </div>
                                <div>
                                    <p className="text-xs md:text-sm font-bold text-gray-400 uppercase tracking-wide">Total Investment</p>
                                    <p className="text-[10px] md:text-xs text-blue-400 font-medium mt-0.5">Filtered Range</p>
                                </div>
                            </div>
                            <h3 className="text-3xl md:text-4xl font-extrabold text-gray-800 tracking-tight">₹{totalInvestmentFiltered.toLocaleString()}</h3>
                        </Card>

                        {/* Metric 2 - Live Stock Value (Static) */}
                        <Card className="p-5 md:p-8 bg-white border-none shadow-soft rounded-3xl relative overflow-hidden group hover:shadow-lg transition-all duration-300">
                            {isLoadingMaster && <div className="absolute inset-0 bg-white/50 backdrop-blur-sm flex items-center justify-center z-10"><div className="animate-spin h-6 w-6 border-2 border-amber-500 rounded-full border-t-transparent"></div></div>}
                            <div className="flex items-center gap-4 md:gap-5 mb-4 md:mb-6">
                                <div className="p-3 md:p-4 bg-orange-50 text-orange-500 rounded-2xl group-hover:scale-110 transition-transform">
                                    <Package className="h-6 w-6 md:h-7 md:w-7" />
                                </div>
                                <div>
                                    <p className="text-xs md:text-sm font-bold text-gray-400 uppercase tracking-wide">Live Stock Value</p>
                                    <p className="text-[10px] md:text-xs text-orange-400 font-medium mt-0.5">Current Assets</p>
                                </div>
                            </div>
                            <h3 className="text-3xl md:text-4xl font-extrabold text-gray-800 tracking-tight">
                                ₹{liveStockValue.toLocaleString()}
                            </h3>
                        </Card>

                        {/* Metric 3 - Net Profit (Dynamic) */}
                        <Card className="p-5 md:p-8 bg-white border-none shadow-soft rounded-3xl relative overflow-hidden group hover:shadow-lg transition-all duration-300">
                            {isLoadingMaster && <div className="absolute inset-0 bg-white/50 backdrop-blur-sm flex items-center justify-center z-10"><div className="animate-spin h-6 w-6 border-2 border-brand-secondary rounded-full border-t-transparent"></div></div>}
                            <div className="flex items-center gap-4 md:gap-5 mb-4 md:mb-6">
                                <div className="p-3 md:p-4 bg-teal-50 text-teal-500 rounded-2xl group-hover:scale-110 transition-transform">
                                    <TrendingUp className="h-6 w-6 md:h-7 md:w-7" />
                                </div>
                                <div>
                                    <p className="text-xs md:text-sm font-bold text-gray-400 uppercase tracking-wide">Net Profit</p>
                                    <p className="text-[10px] md:text-xs text-teal-400 font-medium mt-0.5">Real Money In</p>
                                </div>
                            </div>
                            <h3 className={`text-3xl md:text-4xl font-extrabold tracking-tight ${netProfitFiltered >= 0 ? 'text-brand-secondary' : 'text-red-500'}`}>
                                ₹{netProfitFiltered.toLocaleString()}
                            </h3>
                            <div className="mt-2 md:mt-3 text-[10px] md:text-xs font-medium text-gray-400 bg-gray-50 inline-block px-3 py-1 rounded-full">
                                Sales: <span className="text-gray-600">+{salesProfitFiltered.toFixed(0)}</span> | Returns: <span className="text-red-400">{returnImpactFiltered.toFixed(0)}</span>
                            </div>
                        </Card>
                    </div>
                </div>
            )}

        </div>
    );
};

export default FinancialAnalytics;

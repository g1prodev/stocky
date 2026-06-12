import { useState, useEffect } from 'react';
import { Search, Eye, Download, Trash2, Share2 } from 'lucide-react';
import { format } from 'date-fns';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '../lib/supabase';
import { type Bill, type Profile } from '../types';
import BillDetailsModal from '../components/BillDetailsModal';
import ConfirmationModal from '../components/ConfirmationModal';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

const SalesHistory = () => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [filteredBills, setFilteredBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'gst' | 'regular'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [shopDetails, setShopDetails] = useState<Profile | null>(null);

  // Delete Modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [billToDelete, setBillToDelete] = useState<string | null>(null);

  useEffect(() => {
    fetchBills();
    fetchShopDetails();
  }, []);

  useEffect(() => {
    let filtered = bills;

    if (searchTerm) {
      const lowerQuery = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (bill) =>
          bill.customer_name?.toLowerCase().includes(lowerQuery) ||
          bill.customer_phone?.includes(searchTerm) ||
          bill.invoice_number?.toLowerCase().includes(lowerQuery) ||
          bill.id.toLowerCase().includes(lowerQuery)
      );
    }

    if (filterType === 'gst') {
      filtered = filtered.filter((bill) => bill.is_gst);
    } else if (filterType === 'regular') {
      filtered = filtered.filter((bill) => !bill.is_gst);
    }

    if (dateFrom) {
      const fromDate = new Date(dateFrom);
      fromDate.setHours(0, 0, 0, 0);
      filtered = filtered.filter((bill) => new Date(bill.created_at) >= fromDate);
    }

    if (dateTo) {
      const toDate = new Date(dateTo);
      toDate.setHours(23, 59, 59, 999);
      filtered = filtered.filter((bill) => new Date(bill.created_at) <= toDate);
    }

    setFilteredBills(filtered);
  }, [searchTerm, filterType, dateFrom, dateTo, bills]);

  const fetchShopDetails = async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) return;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authData.user.id)
        .single();
      if (!error) setShopDetails(data);
    } catch (error) {
      // Handle error silently
    }
  };

  const fetchBills = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('bills')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setBills(data || []);
      setFilteredBills(data || []);
    } catch (error) {
      // Handle error silently
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (billId: string) => {
    setBillToDelete(billId);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!billToDelete) return;

    try {
        // 1. Fetch bill items to know what to restore
        const { data: billItems, error: itemsError } = await supabase
            .from('bill_items')
            .select('medicine_id, quantity')
            .eq('bill_id', billToDelete);

        if (itemsError) throw itemsError;

        // 2. Restore Stock Loop
        if (billItems && billItems.length > 0) {
            for (const item of billItems) {
                // Fetch current stock
                const { data: medData } = await supabase
                    .from('medicines')
                    .select('stock_packets, stock_loose, units_per_packet')
                    .eq('id', item.medicine_id)
                    .single();
                
                if (medData) {
                    const ratio = medData.units_per_packet || 1;
                    const currentTotalUnits = (medData.stock_packets * ratio) + medData.stock_loose;
                    // Add back the billed quantity (assuming item.quantity is in base units/loose)
                    // If item.quantity was packets, this logic would be wrong, but based on user prompt we assume base unit normalization.
                    const newTotalUnits = currentTotalUnits + item.quantity;
                    
                    const newPackets = Math.floor(newTotalUnits / ratio);
                    const newLoose = newTotalUnits % ratio;

                    // Update stock
                    await supabase
                        .from('medicines')
                        .update({ 
                            stock_packets: newPackets,
                            stock_loose: newLoose
                        })
                        .eq('id', item.medicine_id);
                }
            }
        }

        // 3. Delete the bill (cascading delete handles items)
        const { error } = await supabase.from('bills').delete().eq('id', billToDelete);
        if (error) throw error;

        const updatedBills = bills.filter((b) => b.id !== billToDelete);
        setBills(updatedBills);
        // Optional: Show more descriptive success message
    } catch (error) {
       // console.error(error);
    } finally {
      setIsDeleteModalOpen(false);
      setBillToDelete(null);
    }
  };

  // --- NEW PROFESSIONAL PDF GENERATOR ---
  const handlePdfAction = async (bill: Bill, action: 'download' | 'share' = 'download') => {
    try {
      // 0. Fetch fresh profile data to prevent stale state issues
      let currentShopDetails = shopDetails;
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authData.user.id)
          .single();
        if (profile) currentShopDetails = profile;
      }

      // 1. Fetch Items
      const { data: items, error } = await supabase
        .from('bill_items')
        .select('*, medicines(tabs_per_strip)')
        .eq('bill_id', bill.id);

      if (error) throw error;

      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // --- 1. DEFINE THE TEMPLATE DRAWING FUNCTION ---
      const drawPageTemplate = (doc: jsPDF) => {
        // --- 1. HEADER BACKGROUND ---
        doc.setFillColor(249, 250, 251);
        doc.rect(0, 0, pageWidth, 40, 'F');

        // --- 2. SHOP DETAILS (Left) ---
        doc.setFontSize(20);
        doc.setTextColor(40, 40, 40);
        doc.setFont('helvetica', 'bold');
        const finalShopName = currentShopDetails?.shop_name || 'Stocky Pharmacy';
        doc.text(finalShopName, 15, 18);

        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);

        let yPos = 23;
        const address1 = currentShopDetails?.address || (currentShopDetails ? '' : '123 Health Ave, Chemist Bazaar');
        if (address1) {
          doc.text(address1, 15, yPos);
          yPos += 4;
        }

        const address2 = currentShopDetails?.address_line_2 || '';
        if (address2) {
          doc.text(address2, 15, yPos);
          yPos += 4;
        }

        const locStr = [
          currentShopDetails?.city || (currentShopDetails ? '' : 'Mumbai'),
          currentShopDetails?.state || (currentShopDetails ? '' : 'Maharashtra'),
          (currentShopDetails?.pincode || !currentShopDetails) ? `PIN-${currentShopDetails?.pincode || '400001'}` : ''
        ].filter(Boolean).join(', ');
        
        if (locStr) {
          doc.text(locStr, 15, yPos);
          yPos += 4;
        }

        const phoneVal = currentShopDetails?.phone || (currentShopDetails ? '' : '+91 98765 43210');
        if (phoneVal) {
          doc.text(`Phone: ${phoneVal}`, 15, yPos);
          yPos += 4;
        }

        const dlVal = currentShopDetails?.dl_number || bill.seller_dl_number;
        if (dlVal) {
          doc.text(`DL No: ${dlVal}`, 15, yPos);
          yPos += 4;
        }
        
        const gstinVal = currentShopDetails?.gstin || bill.seller_gstin;
        if (bill.is_gst && gstinVal) {
          doc.setTextColor(40, 40, 40);
          doc.setFont('helvetica', 'bold');
          doc.text(`GSTIN: ${gstinVal}`, 15, yPos);
          doc.setTextColor(100, 100, 100);
          doc.setFont('helvetica', 'normal');
          yPos += 4;
        }

        // --- 3. INVOICE LABEL (Right) ---
        doc.setFontSize(22);
        doc.setTextColor(180, 180, 180);
        doc.setFont('helvetica', 'bold');
        const title = bill.is_gst ? 'TAX INVOICE' : 'BILL OF SUPPLY';
        doc.text(title, pageWidth - 15, 20, { align: 'right' });

        doc.setFontSize(10);
        doc.setTextColor(80, 80, 80);
        doc.text(`#${bill.invoice_number || bill.id.slice(0, 8)}`, pageWidth - 15, 28, { align: 'right' });
        doc.text(format(new Date(bill.created_at), 'dd MMM yyyy'), pageWidth - 15, 33, { align: 'right' });

        // --- 4. SEPARATOR ---
        doc.setDrawColor(220, 220, 220);
        doc.line(15, 45, pageWidth - 15, 45);

        // --- 5 & 6. BILL TO SECTION (Customer Box) ---
        const startY = 55;

        // Box for Customer
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(230, 230, 230);
        doc.roundedRect(15, startY, 95, 38, 2, 2, 'S');

        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('BILL TO', 20, startY + 6);

        doc.setFontSize(11);
        doc.setTextColor(40, 40, 40);
        doc.setFont('helvetica', 'bold');
        doc.text(bill.customer_name, 20, startY + 12);

        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(80, 80, 80);
        
        let custYOffset = startY + 17;
        if (bill.customer_phone) {
          doc.text(`Phone: ${bill.customer_phone}`, 20, custYOffset);
          custYOffset += 4.5;
        }

        if (bill.customer_address) {
          const addressLines = doc.splitTextToSize(`Address: ${bill.customer_address}`, 85);
          doc.text(addressLines[0] || '', 20, custYOffset);
          custYOffset += 4.5;
          if (addressLines[1] && custYOffset <= startY + 34) {
            doc.text(addressLines[1], 20, custYOffset);
            custYOffset += 4.5;
          }
        }

        if (bill.is_gst && bill.customer_gstin && custYOffset <= startY + 34) {
          doc.setFont('helvetica', 'bold');
          doc.text(`GSTIN: ${bill.customer_gstin}`, 20, custYOffset);
          doc.setFont('helvetica', 'normal');
          custYOffset += 4.5;
        }

        if (bill.doctor_name && custYOffset <= startY + 34) {
          doc.text(`Dr. Ref: ${bill.doctor_name}`, 20, custYOffset);
        }

        // --- 7. PAYMENT INFO (Right) ---
        doc.roundedRect(115, startY, pageWidth - 130, 38, 2, 2, 'S');

        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('PAYMENT INFO', 120, startY + 6);

        doc.setFontSize(9);
        doc.setTextColor(60, 60, 60);
        doc.text(`Status: Paid`, 120, startY + 14);
        doc.text(`Mode: ${bill.payment_mode || 'Cash'}`, 120, startY + 20);
        doc.text(`Time: ${format(new Date(bill.created_at), 'hh:mm a')}`, 120, startY + 26);

        // --- 8. SIGNATURE SECTION (Bottom) ---
        const signatureY = pageHeight - 40;

        doc.setDrawColor(100, 100, 100);
        doc.line(pageWidth - 65, signatureY, pageWidth - 15, signatureY);

        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('Authorized Signature', pageWidth - 40, signatureY + 5, { align: 'center' });

        // --- 9. THANK YOU MESSAGE (Bottom Center) ---
        const thankYouY = signatureY + 25;
        doc.setFontSize(10);
        doc.setTextColor(150, 150, 150);
        const footerMsg = shopDetails?.bill_footer_message || "Thank you for your business!";
        doc.text(footerMsg, pageWidth / 2, thankYouY, { align: 'center' });
      };

      // --- 2. PREPARE TABLE DATA ---
      const formatQuantity = (item: any) => {
        if (item.pack === undefined && item.strip === undefined && item.tabs === undefined) {
          return item.quantity;
        }
        const parts = [];
        if (item.pack && item.pack > 0) parts.push(`${item.pack}P`);
        if (item.strip && item.strip > 0) parts.push(`${item.strip}S`);
        if (item.tabs && item.tabs > 0) parts.push(`${item.tabs}T`);
        if (parts.length === 0) return '0';
        return parts.join(' ');
      };

      const tableColumn = bill.is_gst 
        ? ["Item Name", "HSN", "Qty", "Price", "GST Rate", "GST Amt", "Taxable Value", "Total"]
        : ["Item Name", "Qty", "Price", "Total"];

      const tableRows = items?.map((item: any) => {
        const itemTotal = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
        if (bill.is_gst) {
          return [
            item.medicine_name,
            item.hsn_code || 'N/A',
            formatQuantity(item),
            `Rs. ${item.selling_price.toFixed(2)}`,
            item.gst_rate !== undefined ? `${item.gst_rate}%` : '12%',
            `Rs. ${(item.gst_amount || 0).toFixed(2)}`,
            `Rs. ${(itemTotal - (item.gst_amount || 0)).toFixed(2)}`,
            `Rs. ${itemTotal.toFixed(2)}`
          ];
        } else {
          return [
            item.medicine_name,
            formatQuantity(item),
            `Rs. ${item.selling_price.toFixed(2)}`,
            `Rs. ${itemTotal.toFixed(2)}`
          ];
        }
      });

      // --- 3. GENERATE TABLE WITH HOOKS ---
      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        theme: 'grid',
        headStyles: {
          fillColor: [245, 245, 245],
          textColor: [60, 60, 60],
          fontStyle: 'bold',
          halign: 'center', // Center table headers
          lineColor: [200, 200, 200],
          lineWidth: 0.1
        },
        styles: {
          fontSize: 8,
          cellPadding: { top: 1.5, right: 1.5, bottom: 1.5, left: 1.5 },
          textColor: [60, 60, 60],
          lineColor: [220, 220, 220],
          lineWidth: 0.1
        },
        columnStyles: bill.is_gst ? {
          0: { cellWidth: 'auto', halign: 'left' }, // Medicine Name
          1: { cellWidth: 12, halign: 'right' }, // HSN Code
          2: { cellWidth: 10, halign: 'right' }, // Qty
          3: { cellWidth: 20, halign: 'right' }, // MRP
          4: { cellWidth: 16, halign: 'right' }, // GST %
          5: { cellWidth: 18, halign: 'right' }, // Tax Amt
          6: { cellWidth: 24, halign: 'right' }, // Taxable Value
          7: { cellWidth: 24, halign: 'right' } // Total
        } : {
          0: { cellWidth: 'auto', halign: 'left' },
          1: { cellWidth: 10, halign: 'right' }, // Qty
          2: { cellWidth: 20, halign: 'right' }, // Price
          3: { cellWidth: 24, halign: 'right' } // Total
        },
        // margins
        margin: { top: 100, bottom: 50 },

        didDrawPage: () => {
          drawPageTemplate(doc);
        },
      });

      // --- 4. DRAW GRAND TOTAL (After Table) ---
      let finalY = (doc as any).lastAutoTable.finalY + 10;
      
      // Calculate rate breakdown for totals section
      const getGstRateBreakdown = () => {
        const groups: {
          [rate: number]: {
            taxable: number;
            gst: number;
            cgst: number;
            sgst: number;
          }
        } = {};

        items?.forEach((item: any) => {
          const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
          const tax = item.gst_amount || 0;
          const total = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
          const taxable = total - tax;

          if (!groups[rate]) {
            groups[rate] = { taxable: 0, gst: 0, cgst: 0, sgst: 0 };
          }
          groups[rate].taxable += taxable;
          groups[rate].gst += tax;
          groups[rate].cgst += tax / 2;
          groups[rate].sgst += tax / 2;
        });

        return Object.entries(groups).map(([rateStr, data]) => ({
          rate: Number(rateStr),
          ...data
        })).sort((a, b) => a.rate - b.rate);
      };

      const breakdown = bill.is_gst ? getGstRateBreakdown() : [];
      const spaceNeeded = bill.is_gst && bill.total_gst ? (30 + breakdown.length * 10) : 20;

      if (finalY > pageHeight - 40 - spaceNeeded) {
        doc.addPage();
        drawPageTemplate(doc);
        finalY = 110;
      }

      // Divider Line
      doc.setDrawColor(220, 220, 220);
      doc.line(15, finalY, pageWidth - 15, finalY);

      let textY = finalY + 8;
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(80, 80, 80);

      if (bill.is_gst && bill.total_gst) {
        const taxableVal = bill.total_amount - bill.total_gst;
        doc.text(`Taxable Value: Rs. ${taxableVal.toFixed(2)}`, pageWidth - 15, textY, { align: 'right' });
        textY += 5;

        breakdown.forEach(group => {
          doc.text(`CGST (${(group.rate / 2).toFixed(1)}%): Rs. ${group.cgst.toFixed(2)}`, pageWidth - 15, textY, { align: 'right' });
          textY += 5;
          doc.text(`SGST (${(group.rate / 2).toFixed(1)}%): Rs. ${group.sgst.toFixed(2)}`, pageWidth - 15, textY, { align: 'right' });
          textY += 5;
        });

        doc.text(`Total GST: Rs. ${bill.total_gst.toFixed(2)}`, pageWidth - 15, textY, { align: 'right' });
        textY += 7;
        
        doc.setDrawColor(240, 240, 240);
        doc.line(pageWidth - 80, textY - 2, pageWidth - 15, textY - 2);
      }

      // Grand Total Text
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(40, 40, 40);
      doc.text(`Grand Total: Rs. ${bill.total_amount.toFixed(2)}`, pageWidth - 15, textY + 5, { align: 'right' });
      textY += 10;

      // --- GST Tax Summary Table in PDF ---
      if (bill.is_gst && items && items.length > 0) {
        let summaryY = textY + 10;
        
        if (summaryY > pageHeight - 55) {
          doc.addPage();
          drawPageTemplate(doc);
          summaryY = 110;
        }

        // Title for HSN Summary
        doc.setFontSize(9);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(80, 80, 80);
        doc.text('GST Tax Summary (HSN/SAC Breakdowns)', 15, summaryY - 3);

        const hsnColumns = ["HSN / SAC", "Taxable Value", "CGST Rate", "CGST Amt", "SGST Rate", "SGST Amt", "Total Tax"];
        
        const hsnSummaryMap: {
          [hsn: string]: {
            taxableValue: number;
            gstRate: number;
            gstAmount: number;
            cgstAmount: number;
            sgstAmount: number;
          }
        } = {};

        items.forEach((item: any) => {
          const hsn = item.hsn_code || 'N/A';
          const rate = item.gst_rate !== undefined && item.gst_rate !== null ? item.gst_rate : 12;
          const tax = item.gst_amount || 0;
          const total = (item.quantity / (item.medicines?.tabs_per_strip || 10)) * item.selling_price;
          const taxable = total - tax;

          if (!hsnSummaryMap[hsn]) {
            hsnSummaryMap[hsn] = {
              taxableValue: 0,
              gstRate: rate,
              gstAmount: 0,
              cgstAmount: 0,
              sgstAmount: 0
            };
          }
          hsnSummaryMap[hsn].taxableValue += taxable;
          hsnSummaryMap[hsn].gstAmount += tax;
          hsnSummaryMap[hsn].cgstAmount += tax / 2;
          hsnSummaryMap[hsn].sgstAmount += tax / 2;
        });

        const hsnRows = Object.entries(hsnSummaryMap).map(([hsn, data]) => {
          return [
            hsn,
            `Rs. ${data.taxableValue.toFixed(2)}`,
            `${(data.gstRate / 2).toFixed(1)}%`,
            `Rs. ${data.cgstAmount.toFixed(2)}`,
            `${(data.gstRate / 2).toFixed(1)}%`,
            `Rs. ${data.sgstAmount.toFixed(2)}`,
            `Rs. ${data.gstAmount.toFixed(2)}`
          ];
        });

        autoTable(doc, {
          startY: summaryY,
          head: [hsnColumns],
          body: hsnRows,
          theme: 'plain',
          headStyles: {
            fillColor: [245, 245, 245],
            textColor: [80, 80, 80],
            fontStyle: 'bold',
            halign: 'center',
            fontSize: 7
          },
          styles: {
            fontSize: 7,
            cellPadding: 1.2,
            textColor: [80, 80, 80],
            halign: 'right'
          },
          columnStyles: {
            0: { halign: 'left', fontStyle: 'bold' }
          },
          margin: { left: 15, right: 15 }
        });
      }

      if (action === 'share') {
        const pdfBlob = doc.output('blob');
        const file = new File([pdfBlob], `Invoice_${bill.invoice_number || bill.id.slice(0, 8)}.pdf`, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: `Invoice ${bill.invoice_number || bill.id.slice(0, 8)}`,
              text: 'Here is your bill from ' + (shopDetails?.shop_name || 'our shop'),
            });
          } catch (shareErr) {
            console.error('Share failed:', shareErr);
          }
        } else {
          // Fallback: WhatsApp Text + Download
          const shopName = shopDetails?.shop_name || 'Our Shop';
          const invNo = bill.invoice_number || bill.id.slice(0, 8);
          const dateStr = format(new Date(bill.created_at), 'dd MMM yyyy');
          
          let textMsg = `🧾 *INVOICE - ${shopName}*\n`;
          textMsg += `Invoice No: ${invNo}\n`;
          textMsg += `Date: ${dateStr}\n`;
          textMsg += `Customer: ${bill.customer_name}\n\n`;
          textMsg += `*Items:*\n`;
          
          items?.forEach(item => {
            textMsg += `- ${item.medicine_name} x ${item.quantity} (₹${item.selling_price})\n`;
          });
          
          textMsg += `\n*Total Amount: ₹${bill.total_amount.toFixed(2)}*\n\n`;
          textMsg += `Thank you for your visit!`;
          
          const encodedMsg = encodeURIComponent(textMsg);
          window.open(`https://wa.me/?text=${encodedMsg}`, '_blank');
          
          // Still download the PDF as a backup
          doc.save(`Invoice_${invNo}.pdf`);
        }
      } else {
        doc.save(`Invoice_${bill.invoice_number || bill.id.slice(0, 8)}.pdf`);
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
    }
  };

  const handleViewBill = (billId: string) => {
    setSelectedBillId(billId);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-8">
      <BillDetailsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        billId={selectedBillId}
      />

      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={confirmDelete}
        title="Delete Bill?"
        message="Are you sure you want to delete this bill? This action cannot be undone."
        confirmText="Delete"
        isDestructive={true}
      />

      {/* Header */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Transaction History</h1>
          <p className="text-gray-500 mt-1">View and manage your sales records</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto">
          <div className="flex-1 min-w-[200px]">
            <Input
              icon={Search}
              placeholder="Search by customer..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-white h-10"
            />
          </div>
          
          <select 
            className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-primary-start h-10"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
          >
            <option value="all">All Bills</option>
            <option value="gst">GST Only</option>
            <option value="regular">Regular Only</option>
          </select>

          <div className="flex items-center gap-2">
            <input 
              type="date"
              className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-primary-start h-10"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From Date"
            />
            <span className="text-gray-400 text-sm">to</span>
            <input 
              type="date"
              className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-primary-start h-10"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="To Date"
            />
          </div>
        </div>
      </div>

      {/* Table Card */}
      <Card className="overflow-hidden border-none p-0 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="hidden md:table-header-group bg-gray-50/50 text-gray-500 font-medium border-b border-gray-100">
              <tr>
                <th className="px-6 py-4">Invoice No</th>
                <th className="px-6 py-4">Customer</th>
                <th className="px-6 py-4">Date</th>
                <th className="px-6 py-4">Payment</th>
                <th className="px-6 py-4 text-right">Amount</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 block md:table-row-group">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500 block md:table-cell">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-brand-primary-start"></div>
                      <p>Loading transactions...</p>
                    </div>
                  </td>
                </tr>
              ) : filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500 block md:table-cell">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <p>{searchTerm ? 'No transactions match.' : 'No transactions found.'}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill) => (
                  <tr key={bill.id} className="block md:table-row hover:bg-gray-50/80 transition-colors group border-b border-gray-100 md:border-none last:border-0">
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 font-mono text-xs text-gray-400 flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Invoice No:</span>
                      {bill.invoice_number || `#${bill.id.slice(0, 8)}`}
                    </td>
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Customer:</span>
                      <div className="text-right md:text-left">
                        <div className="font-semibold text-gray-800">{bill.customer_name}</div>
                        {bill.customer_phone && (
                          <div className="text-xs text-gray-400">{bill.customer_phone}</div>
                        )}
                      </div>
                    </td>
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 text-gray-500 flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Date:</span>
                      {format(new Date(bill.created_at), 'dd MMM, hh:mm a')}
                    </td>
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Payment:</span>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-600 capitalize">
                        {bill.payment_mode}
                      </span>
                    </td>
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 text-right font-bold text-gray-800 flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Amount:</span>
                      <span>₹{bill.total_amount.toFixed(2)}</span>
                    </td>
                    <td className="block md:table-cell px-4 py-3 md:px-6 md:py-4 text-right flex justify-between md:block items-center">
                      <span className="md:hidden font-semibold text-gray-500">Actions:</span>
                      <div className="flex items-center justify-end gap-1 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleViewBill(bill.id)}
                          className="h-8 w-8 text-gray-400 hover:text-blue-600 "
                          title="View"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handlePdfAction(bill, 'download')}
                          className="h-8 w-8 text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                          title="Download Invoice"
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handlePdfAction(bill, 'share')}
                          className="h-8 w-8 text-gray-400 hover:text-green-600 hover:bg-green-50"
                          title="Share Invoice"
                        >
                          <Share2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteClick(bill.id)}
                          className="h-8 w-8 text-gray-400 hover:text-red-600 hover:bg-red-50"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default SalesHistory;
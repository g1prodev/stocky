
import React, { useState, useRef, useEffect } from 'react';
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, isToday, isAfter, isBefore, startOfDay } from 'date-fns';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, ChevronDown } from 'lucide-react';

interface DatePickerProps {
    value: Date | null;
    onChange: (date: Date) => void;
    minDate?: Date;
    maxDate?: Date;
    label?: string;
    placeholder?: string;
    className?: string;
    align?: 'left' | 'right';
    error?: string;
    labelAlign?: 'top' | 'left';
}

const DatePicker: React.FC<DatePickerProps> = ({ 
    value, 
    onChange, 
    minDate, 
    maxDate, 
    label,
    placeholder = "Select date",
    className = "",
    align = "left",
    error,
    labelAlign = "top"
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [viewDate, setViewDate] = useState(value || new Date());
    const containerRef = useRef<HTMLDivElement>(null);

    // Sync viewDate if value changes externally
    useEffect(() => {
        if (value) {
            setViewDate(value);
        }
    }, [value]);

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handlePrevMonth = () => setViewDate(subMonths(viewDate, 1));
    const handleNextMonth = () => setViewDate(addMonths(viewDate, 1));

    const handleDateClick = (date: Date) => {
        // Validation check
        if (minDate && isBefore(date, startOfDay(minDate))) return;
        if (maxDate && isAfter(date, startOfDay(maxDate))) return;

        onChange(date);
        setIsOpen(false);
    };

    const handleToday = () => {
        const today = new Date();
        onChange(today);
        setViewDate(today);
        setIsOpen(false);
    };

    const handleClear = () => {
        handleToday(); 
    };

    // Calendar Grid Generation
    const monthStart = startOfMonth(viewDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);

    // Header (Days of week)
    const weekDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

    const calendarDays = eachDayOfInterval({ start: startDate, end: endDate });

    return (
        <div className={`relative ${labelAlign === 'left' ? 'flex items-center gap-4' : ''} ${className}`} ref={containerRef}>
            {label && (
                <label className={labelAlign === 'top' 
                    ? "block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1 pl-1" 
                    : "text-sm font-medium text-gray-700 min-w-max"
                }>
                    {label}
                </label>
            )}
            
            <div className={`relative ${labelAlign === 'left' ? 'flex-1' : 'w-full'}`}>
                <div 
                    className={`flex items-center gap-2 bg-input-bg border rounded-2xl p-4 cursor-pointer transition-all bg-[#FFF5F0]
                        ${error 
                            ? 'border-red-400 focus:ring-red-400 bg-red-50' 
                            : 'border-transparent hover:border-brand-primary-end focus:ring-2 focus:ring-brand-primary-start'
                        }
                    `}
                    onClick={() => setIsOpen(!isOpen)}
                >
                    <CalendarIcon className={`w-5 h-5 ${error ? 'text-red-400' : 'text-brand-primary-start'}`} />
                    <span className={`text-sm font-medium ${value ? 'text-gray-900' : 'text-gray-400'}`}>
                        {value ? format(value, 'dd MMM yyyy') : placeholder}
                    </span>
                </div>
                
                {error && (
                    <p className="text-xs text-red-500 ml-1 mt-1">{error}</p>
                )}

                {isOpen && (
                    <div className={`absolute top-full mt-2 z-[100] bg-white rounded-2xl shadow-xl border border-gray-100 p-4 w-[280px] sm:w-[320px] animate-in fade-in zoom-in-95 duration-200 ${align === 'right' ? 'right-0' : 'left-0'}`}>
                        
                        {/* Header */}
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-gray-800 font-bold text-lg flex items-center gap-1">
                                {format(viewDate, 'MMMM yyyy')}
                                {/* Dropdown indicator (visual only for now) */}
                                <ChevronDown className="w-4 h-4 text-gray-400" />
                            </h2>
                            <div className="flex gap-1">
                                <button onClick={handlePrevMonth} className="p-1 hover:bg-gray-100 rounded-lg text-gray-600">
                                    <ChevronLeft className="w-5 h-5" />
                                </button>
                                <button onClick={handleNextMonth} className="p-1 hover:bg-gray-100 rounded-lg text-gray-600">
                                    <ChevronRight className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Week Days */}
                        <div className="grid grid-cols-7 mb-2">
                            {weekDays.map(day => (
                                <div key={day} className="text-center text-xs font-semibold text-gray-500 py-1">
                                    {day}
                                </div>
                            ))}
                        </div>

                        {/* Days Grid */}
                        <div className="grid grid-cols-7 gap-y-1 gap-x-1">
                            {calendarDays.map((dayItem) => {
                                const isSelected = value ? isSameDay(dayItem, value) : false;
                                const isCurrentMonth = isSameMonth(dayItem, monthStart);
                                const isTodayDate = isToday(dayItem);
                                
                                const isDisabled = (minDate && isBefore(dayItem, startOfDay(minDate))) || 
                                                 (maxDate && isAfter(dayItem, startOfDay(maxDate)));

                                return (
                                    <button
                                        key={dayItem.toString()}
                                        disabled={isDisabled}
                                        onClick={() => handleDateClick(dayItem)}
                                        className={`
                                            h-9 w-9 rounded-lg flex items-center justify-center text-sm font-medium transition-all
                                            ${!isCurrentMonth ? 'text-gray-300' : 'text-gray-700'}
                                            ${isSelected 
                                                ? 'bg-brand-primary-start text-white shadow-md shadow-orange-200' 
                                                : isDisabled 
                                                    ? 'opacity-30 cursor-not-allowed'
                                                    : 'hover:bg-brand-bg hover:text-brand-primary-start'
                                            }
                                            ${isTodayDate && !isSelected ? 'text-brand-primary-start font-bold' : ''}
                                        `}
                                    >
                                        {format(dayItem, 'd')}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Footer Actions */}
                        <div className="flex justify-between mt-4 pt-3 border-t border-gray-100">
                            <button 
                                onClick={handleClear} 
                                className="text-sm font-medium text-gray-500 hover:text-gray-700 px-2 py-1 rounded-lg hover:bg-gray-50"
                            >
                                Reset
                            </button>
                            <button 
                                onClick={handleToday}
                                className="text-sm font-bold text-brand-primary-start hover:text-brand-primary-end px-2 py-1 rounded-lg hover:bg-brand-bg"
                            >
                                Today
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default DatePicker;

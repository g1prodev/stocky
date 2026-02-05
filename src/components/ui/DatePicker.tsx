
import React, { useState, useRef, useEffect } from 'react';
import { 
    format, 
    addMonths, 
    subMonths, 
    startOfMonth, 
    endOfMonth, 
    startOfWeek, 
    endOfWeek, 
    eachDayOfInterval, 
    isSameMonth, 
    isSameDay, 
    isToday, 
    isAfter, 
    isBefore, 
    startOfDay,
    setMonth,
    setYear,
    addYears,
    subYears,
    startOfYear,
    endOfYear
} from 'date-fns';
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

type DatePickerView = 'dates' | 'months' | 'years';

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
    const [view, setView] = useState<DatePickerView>('dates');
    const containerRef = useRef<HTMLDivElement>(null);

    // Sync viewDate if value changes externally
    useEffect(() => {
        if (value) {
            setViewDate(value);
        }
    }, [value]);

    // Close on click outside and reset view
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                setView('dates'); // Reset view on close
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handlePrev = () => {
        if (view === 'dates') setViewDate(subMonths(viewDate, 1));
        if (view === 'months') setViewDate(subYears(viewDate, 1));
        if (view === 'years') setViewDate(subYears(viewDate, 10)); // Jump 10 years
    };

    const handleNext = () => {
        if (view === 'dates') setViewDate(addMonths(viewDate, 1));
        if (view === 'months') setViewDate(addYears(viewDate, 1));
        if (view === 'years') setViewDate(addYears(viewDate, 10)); // Jump 10 years
    };

    const handleHeaderClick = () => {
        if (view === 'dates') setView('months');
        else if (view === 'months') setView('years');
    };

    const handleDateClick = (date: Date) => {
        // Validation check for dates
         if ((minDate && isBefore(date, startOfDay(minDate))) || 
            (maxDate && isAfter(date, startOfDay(maxDate)))) return;

        onChange(date);
        setIsOpen(false);
        setView('dates');
    };

    const handleMonthClick = (monthIndex: number) => {
        const newDate = setMonth(viewDate, monthIndex);
        setViewDate(newDate);
        setView('dates');
    };

    const handleYearClick = (year: number) => {
        const newDate = setYear(viewDate, year);
        setViewDate(newDate);
        setView('months');
    };

    const handleToday = () => {
        const today = new Date();
        onChange(today);
        setViewDate(today);
        setIsOpen(false);
        setView('dates');
    };

    const handleClear = () => {
        handleToday(); 
    };

    // --- Render Helpers ---

    const renderHeader = () => {
        let title = '';
        if (view === 'dates') title = format(viewDate, 'MMMM yyyy');
        if (view === 'months') title = format(viewDate, 'yyyy');
        if (view === 'years') {
            const startYear = Math.floor(viewDate.getFullYear() / 10) * 10;
            title = `${startYear} - ${startYear + 11}`;
        }

        return (
             <div className="flex justify-between items-center mb-4">
                <button 
                    type="button"
                    onClick={handleHeaderClick}
                    className={`text-gray-800 font-bold text-lg flex items-center gap-1 hover:bg-gray-100 rounded px-2 py-1 transition-colors ${view === 'years' ? 'cursor-default hover:bg-transparent' : ''}`}
                    disabled={view === 'years'}
                >
                    {title}
                    {view !== 'years' && <ChevronDown className="w-4 h-4 text-gray-400 ml-1" />}
                </button>
                <div className="flex gap-1">
                    <button type="button" onClick={handlePrev} className="p-1 hover:bg-gray-100 rounded-lg text-gray-600">
                        <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button type="button" onClick={handleNext} className="p-1 hover:bg-gray-100 rounded-lg text-gray-600">
                        <ChevronRight className="w-5 h-5" />
                    </button>
                </div>
            </div>
        );
    };

    const renderDates = () => {
        const monthStart = startOfMonth(viewDate);
        const monthEnd = endOfMonth(monthStart);
        const startDate = startOfWeek(monthStart);
        const endDate = endOfWeek(monthEnd);
        const weekDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
        const calendarDays = eachDayOfInterval({ start: startDate, end: endDate });

        return (
            <>
                <div className="grid grid-cols-7 mb-2">
                    {weekDays.map(day => (
                        <div key={day} className="text-center text-xs font-semibold text-gray-500 py-1">
                            {day}
                        </div>
                    ))}
                </div>
                <div className="grid grid-cols-7 gap-y-1 gap-x-1">
                    {calendarDays.map((dayItem) => {
                        const isSelected = value ? isSameDay(dayItem, value) : false;
                        const isCurrentMonth = isSameMonth(dayItem, monthStart);
                        const isTodayDate = isToday(dayItem);
                        
                        const isDisabled = (minDate && isBefore(dayItem, startOfDay(minDate))) || 
                                           (maxDate && isAfter(dayItem, startOfDay(maxDate)));

                        return (
                            <button
                                type="button"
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
            </>
        );
    };

    const renderMonths = () => {
        const months = [
            'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 
            'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
        ];
        
        return (
            <div className="grid grid-cols-3 gap-3">
                {months.map((month, index) => {
                    const currentMonthDate = setMonth(viewDate, index);
                    // Check strict bounds if needed, for simplicity we trust year selection or adjust logic
                    // If we want detailed month disabling based exclusively on min/max date:
                    const isBeforeMin = minDate && isBefore(endOfMonth(currentMonthDate), startOfDay(minDate));
                    const isAfterMax = maxDate && isAfter(startOfMonth(currentMonthDate), startOfDay(maxDate));
                    const isDisabled = isBeforeMin || isAfterMax;

                    const isSelected = value && isSameMonth(currentMonthDate, value);

                    return (
                        <button
                            key={month}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleMonthClick(index)}
                            className={`
                                py-3 rounded-lg text-sm font-medium transition-all
                                ${isSelected 
                                    ? 'bg-brand-primary-start text-white shadow-md' 
                                    : isDisabled
                                        ? 'opacity-30 cursor-not-allowed text-gray-400'
                                        : 'hover:bg-brand-bg hover:text-brand-primary-start text-gray-700 bg-gray-50'
                                }
                            `}
                        >
                            {month}
                        </button>
                    );
                })}
            </div>
        );
    };

    const renderYears = () => {
        const currentYear = viewDate.getFullYear();
        const startYear = Math.floor(currentYear / 10) * 10;
        const years = Array.from({ length: 12 }, (_, i) => startYear + i); // 12 years (example 2020-2031)

        return (
            <div className="grid grid-cols-3 gap-3">
                {years.map((year) => {
                     // Simple bounds check
                    const yearDateStart = startOfYear(setYear(viewDate, year));
                    const yearDateEnd = endOfYear(yearDateStart);

                    const isBeforeMin = minDate && isBefore(yearDateEnd, startOfDay(minDate));
                    const isAfterMax = maxDate && isAfter(yearDateStart, startOfDay(maxDate));
                    const isDisabled = isBeforeMin || isAfterMax;

                    const isSelected = value && value.getFullYear() === year;

                    return (
                        <button
                            key={year}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleYearClick(year)}
                            className={`
                                py-3 rounded-lg text-sm font-medium transition-all
                                ${isSelected 
                                    ? 'bg-brand-primary-start text-white shadow-md' 
                                    : isDisabled
                                        ? 'opacity-30 cursor-not-allowed text-gray-400'
                                        : 'hover:bg-brand-bg hover:text-brand-primary-start text-gray-700 bg-gray-50'
                                }
                                ${year === new Date().getFullYear() && !isSelected ? 'border border-brand-primary-start/30' : ''}
                            `}
                        >
                            {year}
                        </button>
                    );
                })}
            </div>
        );
    };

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
                        
                        {renderHeader()}

                        {view === 'dates' && renderDates()}
                        {view === 'months' && renderMonths()}
                        {view === 'years' && renderYears()}

                        {/* Footer Actions */}
                        <div className="flex justify-between mt-4 pt-3 border-t border-gray-100">
                            <button 
                                type="button"
                                onClick={handleClear} 
                                className="text-sm font-medium text-gray-500 hover:text-gray-700 px-2 py-1 rounded-lg hover:bg-gray-50"
                            >
                                Reset
                            </button>
                            <button 
                                type="button"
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

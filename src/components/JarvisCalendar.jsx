import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const JarvisCalendar = ({ onDateSelect, onClose, isPopout = false }) => {
  const { t } = useTranslation();
  const [currentDate, setCurrentDate] = useState(new Date());

  const getDaysInMonth = (date) => {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (date) => {
    return new Date(date.getFullYear(), date.getMonth(), 1).getDay(); // 0 = Sunday
  };

  const handlePrevMonth = (e) => {
    e.stopPropagation();
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = (e) => {
    e.stopPropagation();
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const handleDayClick = (e, day) => {
    e.stopPropagation();
    // Format: YYYY-MM-DD
    const selectedDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
    // Adjust for timezone offset to ensure YYYY-MM-DD is correct locally
    const offset = selectedDate.getTimezoneOffset();
    const localDate = new Date(selectedDate.getTime() - (offset * 60 * 1000));
    const dateString = localDate.toISOString().split('T')[0];
    
    onDateSelect(dateString);
  };

  const daysInMonth = getDaysInMonth(currentDate);
  const firstDay = getFirstDayOfMonth(currentDate);

  const days = [];
  for (let i = 0; i < firstDay; i++) {
    days.push(<div key={`empty-${i}`} className="h-8"></div>);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    // Highlight today
    const isToday = 
      new Date().getDate() === i && 
      new Date().getMonth() === currentDate.getMonth() && 
      new Date().getFullYear() === currentDate.getFullYear();

    days.push(
      <div 
        key={i} 
        onClick={(e) => handleDayClick(e, i)}
        className={`
          h-8 flex items-center justify-center text-[13px] cursor-pointer rounded-md transition-colors
          ${isToday 
            ? 'bg-blue-600 text-white font-bold shadow-sm' 
            : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
          }
        `}
      >
        {i}
      </div>
    );
  }

  // ⚡ DYNAMIC TRANSLATION ARRAYS
  const monthNames = [
      t('calendar.months.jan', 'January'), t('calendar.months.feb', 'February'), t('calendar.months.mar', 'March'), 
      t('calendar.months.apr', 'April'), t('calendar.months.may', 'May'), t('calendar.months.jun', 'June'), 
      t('calendar.months.jul', 'July'), t('calendar.months.aug', 'August'), t('calendar.months.sep', 'September'), 
      t('calendar.months.oct', 'October'), t('calendar.months.nov', 'November'), t('calendar.months.dec', 'December')
  ];

  const dayNames = [
      t('calendar.days.su', 'Su'), t('calendar.days.mo', 'Mo'), t('calendar.days.tu', 'Tu'), 
      t('calendar.days.we', 'We'), t('calendar.days.th', 'Th'), t('calendar.days.fr', 'Fr'), t('calendar.days.sa', 'Sa')
  ];

  const card = (
    <div 
        className={
          isPopout
            ? "w-72 bg-zinc-950 border border-zinc-800 shadow-2xl rounded-xl p-4 font-sans"
            : "absolute bottom-[160px] left-1/2 transform -translate-x-1/2 w-72 bg-zinc-950 border border-zinc-800 shadow-2xl rounded-xl p-4 z-[150] font-sans"
        }
        onClick={(e) => e.stopPropagation()}
    >
        {/* Civic Header */}
        <div className="flex justify-between items-center mb-4 pb-3 border-b border-zinc-800">
            <button onClick={handlePrevMonth} className="text-zinc-400 hover:text-white p-1 rounded hover:bg-zinc-800 transition-colors">
              <ChevronLeft size={18} />
            </button>
            <span className="font-semibold text-zinc-100 tracking-wide text-sm">
                {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
            </span>
            <button onClick={handleNextMonth} className="text-zinc-400 hover:text-white p-1 rounded hover:bg-zinc-800 transition-colors">
              <ChevronRight size={18} />
            </button>
        </div>

        {/* Days Header */}
        <div className="grid grid-cols-7 text-center mb-2">
            {dayNames.map((d, i) => (
                <div key={i} className="text-[11px] text-zinc-500 font-semibold uppercase">{d}</div>
            ))}
        </div>

        {/* Grid */}
        <div className="grid grid-cols-7 gap-1 mb-2">
            {days}
        </div>

        {/* Close */}
        <button 
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            className="w-full mt-2 bg-transparent text-zinc-500 text-[11px] py-2 font-bold uppercase tracking-wider hover:bg-zinc-900 hover:text-zinc-300 rounded-md transition-colors"
        >
            {t('calendar.cancel', 'Cancel')}
        </button>
    </div>
  );

  if (isPopout) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-zinc-950 p-4 font-sans">
        {card}
      </div>
    );
  }

  return card;
};

export default JarvisCalendar;
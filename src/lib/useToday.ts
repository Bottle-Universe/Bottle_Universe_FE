// useToday — 오늘 0시(기기 시간, ms). 화면을 열어 둔 채 자정이 지나거나, 나갔다가 다른 날에 돌아오면 바뀌어 화면이 새 날짜로 다시 그려진다
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const midnight = (later = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + later).getTime(); };

export function useToday(): number {
  const [today, setToday] = useState(() => midnight());
  useEffect(() => {
    const look = () => setToday(midnight());
    const timer = setTimeout(look, midnight(1) - Date.now() + 500), app = AppState.addEventListener('change', (s) => { if (s === 'active') look(); }); // 앱을 나가 있는 동안에는 타이머가 멈춘다
    return () => { clearTimeout(timer); app.remove(); };
  }, [today]);
  return today;
}

import { ATTENDANCE_NOT_RECORDED } from '../../lib/format';

/** An MP with no attendance figure: said in words, never a blank or a 0. */
export default function AttendanceGap({ className = '' }) {
  return (
    <span className={`text-[12px] leading-snug text-faint ${className}`}>
      {ATTENDANCE_NOT_RECORDED}
    </span>
  );
}

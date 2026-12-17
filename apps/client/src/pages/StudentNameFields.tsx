import { matchesStudentName, type StudentNameParts } from '@kou/shared';

export function StudentNameFields({ fullName, parts, onChange, disabled }: {
  fullName: string;
  parts: StudentNameParts;
  onChange: (parts: StudentNameParts) => void;
  disabled: boolean;
}) {
  const inputClass = 'mt-2 block w-full rounded-lg border border-slate-300 p-2';
  return <fieldset className="mt-4" disabled={disabled}>
    <legend className="text-sm">Google Form için ad ve soyad</legend>
    <p className="mt-1 text-xs text-slate-500">Başvurudaki tam ad · {fullName}</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Öğrencinin adı<input className={inputClass} value={parts.givenName} maxLength={500} onChange={e => onChange({ ...parts, givenName: e.target.value })}/></label>
      <label className="text-sm">Öğrencinin soyadı<input className={inputClass} value={parts.familyName} maxLength={500} onChange={e => onChange({ ...parts, familyName: e.target.value })}/></label>
    </div>
    {parts.givenName.trim() && parts.familyName.trim() && !matchesStudentName(fullName, parts) &&
      <p className="mt-2 text-sm text-danger">Ad ve soyad, başvurudaki tam adla eşleşmelidir.</p>}
  </fieldset>;
}

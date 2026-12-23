export default function Switch({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: () => void; disabled?: boolean }) {
  return <button className="pf-switch" type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={onChange}><i/></button>;
}

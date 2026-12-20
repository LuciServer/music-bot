export default function Input({ className = "", ...props }) {
  return <input className={className || undefined} {...props} />;
}

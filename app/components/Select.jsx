export default function Select({ className = "", children, ...props }) {
  return (
    <select className={className || undefined} {...props}>
      {children}
    </select>
  );
}

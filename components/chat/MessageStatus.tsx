/** "Seen" / "sent" line under the viewer's newest message. */
export default function MessageStatus({ status }: { status: "seen" | "sent" | null }) {
  if (!status) return null
  return (
    <p role="status" className="mt-1 text-right text-[11px] font-semibold text-text-soft">
      {status === "seen" ? "ნანახია ✓✓" : "გაგზავნილია ✓"}
    </p>
  )
}

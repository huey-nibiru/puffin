import { useState, useRef } from "react";
import {
  PackageX,
  RotateCcw,
  Truck,
  PackageSearch,
  MessageCircle,
  HelpCircle,
  Paperclip,
  X,
  Check,
} from "lucide-react";

const INK = "#171512";
const CREAM = "#FAF7EF";
const YELLOW = "#F5D949";
const TICKETS_API = "/api/tickets";

const CATEGORIES = [
  { id: "damaged_item", label: "Damaged item", icon: PackageX },
  { id: "refund_request", label: "Refund request", icon: RotateCcw },
  { id: "wismo", label: "Where is my order", icon: Truck },
  { id: "missing_item", label: "Missing item", icon: PackageSearch },
  { id: "general_inquiry", label: "General inquiry", icon: MessageCircle },
  { id: "other", label: "Other", icon: HelpCircle },
];

function Drip({ n = 7 }) {
  return (
    <svg
      viewBox={`0 0 ${n * 24} 30`}
      width={n * 24}
      height="30"
      aria-hidden="true"
      className="block"
    >
      {Array.from({ length: n }).map((_, i) => (
        <path
          key={i}
          d={`M ${i * 24 + 4} 0 h 16 v 8 c 0 8 -8 8 -8 18 c 0 -10 -8 -10 -8 -18 z`}
          fill={i % 3 === 0 ? YELLOW : INK}
          opacity={i % 3 === 0 ? 1 : 0.9}
        />
      ))}
    </svg>
  );
}

export default function NoolySupportForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [category, setCategory] = useState(null);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState(null);
  const fileInputRef = useRef(null);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList).map((f) => ({
      name: f.name,
      size: f.size,
      id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 8)}`,
    }));
    setFiles((prev) => [...prev, ...incoming]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const removeFile = (id) => setFiles((prev) => prev.filter((f) => f.id !== id));

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = "Enter your name.";
    if (!email.trim()) e.email = "Enter your email.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "That email doesn't look right.";
    if (!category) e.category = "Pick a category.";
    if (!body.trim()) e.body = "Tell us what happened.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (evt) => {
    evt.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    setErrors({});
    try {
      const response = await fetch(TICKETS_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          orderNumber,
          category,
          body,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ticketNumber) {
        setErrors({ submit: data.error || "Could not send ticket. Try again." });
        return;
      }
      setTicketId(data.ticketNumber);
    } catch {
      setErrors({ submit: "Could not send ticket. Try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setName("");
    setEmail("");
    setOrderNumber("");
    setCategory(null);
    setBody("");
    setFiles([]);
    setErrors({});
    setTicketId(null);
  };

  if (ticketId) {
    return (
      <div
        className="min-h-screen w-full flex items-center justify-center px-4"
        style={{ backgroundColor: CREAM }}
      >
        <div className="w-full max-w-md text-center">
          <div
            className="mx-auto mb-6 w-16 h-16 rounded-full flex items-center justify-center"
            style={{ backgroundColor: INK }}
          >
            <Check color={YELLOW} size={28} strokeWidth={3} />
          </div>
          <h1
            className="uppercase font-black tracking-tight text-3xl mb-3"
            style={{ color: INK }}
          >
            Ticket sent
          </h1>
          <p className="text-sm mb-1" style={{ color: INK, opacity: 0.7 }}>
            A real human at Nooly will review it shortly.
          </p>
          <div
            className="inline-block mt-5 mb-8 px-5 py-2 rounded-full font-bold tracking-wide text-sm uppercase"
            style={{ backgroundColor: YELLOW, color: INK }}
          >
            {ticketId}
          </div>
          <div className="flex justify-center mb-8">
            <Drip n={5} />
          </div>
          <button
            onClick={reset}
            className="rounded-full px-6 py-3 font-bold uppercase text-sm tracking-wide"
            style={{ backgroundColor: INK, color: CREAM }}
          >
            Submit another ticket
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full" style={{ backgroundColor: CREAM }}>
      <div className="max-w-xl mx-auto px-5 py-12 sm:py-16">
        {/* Header */}
        <div className="mb-2">
          <span
            className="uppercase text-xs font-bold tracking-widest"
            style={{ color: INK, opacity: 0.55 }}
          >
            Nooly Support
          </span>
        </div>
        <h1
          className="uppercase font-black tracking-tight leading-[0.95] text-4xl sm:text-5xl mb-3"
          style={{ color: INK }}
        >
          Something
          <br />
          off with your order?
        </h1>
        <p className="text-sm mb-5" style={{ color: INK, opacity: 0.65 }}>
          Give us the details below. Most tickets get a reply within one
          business day.
        </p>
        <div className="mb-10">
          <Drip n={9} />
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {/* Name + Email */}
          <div className="grid sm:grid-cols-2 gap-4 mb-5">
            <div>
              <label
                className="block uppercase text-xs font-bold tracking-widest mb-2"
                style={{ color: INK }}
              >
                Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Kim"
                className="w-full rounded-xl px-4 py-3 text-sm outline-none border-2 bg-white"
                style={{
                  borderColor: errors.name ? "#C1443B" : "rgba(23,21,18,0.15)",
                  color: INK,
                }}
              />
              {errors.name && (
                <p className="text-xs mt-1" style={{ color: "#C1443B" }}>
                  {errors.name}
                </p>
              )}
            </div>
            <div>
              <label
                className="block uppercase text-xs font-bold tracking-widest mb-2"
                style={{ color: INK }}
              >
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@email.com"
                className="w-full rounded-xl px-4 py-3 text-sm outline-none border-2 bg-white"
                style={{
                  borderColor: errors.email ? "#C1443B" : "rgba(23,21,18,0.15)",
                  color: INK,
                }}
              />
              {errors.email && (
                <p className="text-xs mt-1" style={{ color: "#C1443B" }}>
                  {errors.email}
                </p>
              )}
            </div>
          </div>

          {/* Order number */}
          <div className="mb-5">
            <label
              className="block uppercase text-xs font-bold tracking-widest mb-2"
              style={{ color: INK }}
            >
              Order number
              <span className="normal-case font-normal opacity-50 tracking-normal">
                {" "}
                (optional — found in your confirmation email)
              </span>
            </label>
            <input
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="#NOOLY-10482"
              className="w-full rounded-xl px-4 py-3 text-sm outline-none border-2 bg-white"
              style={{
                borderColor: "rgba(23,21,18,0.15)",
                color: INK,
              }}
            />
          </div>

          {/* Category */}
          <div className="mb-5">
            <label
              className="block uppercase text-xs font-bold tracking-widest mb-2"
              style={{ color: INK }}
            >
              What's this about
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORIES.map((c) => {
                const Icon = c.icon;
                const active = category === c.id;
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => setCategory(c.id)}
                    className="flex items-center gap-2 rounded-full px-4 py-3 text-xs font-bold uppercase tracking-wide border-2 transition-colors"
                    style={{
                      backgroundColor: active ? INK : "white",
                      color: active ? YELLOW : INK,
                      borderColor: active ? INK : "rgba(23,21,18,0.15)",
                    }}
                  >
                    <Icon size={15} strokeWidth={2.5} />
                    <span className="text-left leading-tight">{c.label}</span>
                  </button>
                );
              })}
            </div>
            {errors.category && (
              <p className="text-xs mt-2" style={{ color: "#C1443B" }}>
                {errors.category}
              </p>
            )}
          </div>

          {/* Body */}
          <div className="mb-5">
            <label
              className="block uppercase text-xs font-bold tracking-widest mb-2"
              style={{ color: INK }}
            >
              Tell us what happened
            </label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              placeholder="Order number, what went wrong, anything that helps us sort it fast..."
              className="w-full rounded-xl px-4 py-3 text-sm outline-none border-2 bg-white resize-none"
              style={{
                borderColor: errors.body ? "#C1443B" : "rgba(23,21,18,0.15)",
                color: INK,
              }}
            />
            {errors.body && (
              <p className="text-xs mt-1" style={{ color: "#C1443B" }}>
                {errors.body}
              </p>
            )}
          </div>

          {/* Attachments */}
          <div className="mb-8">
            <label
              className="block uppercase text-xs font-bold tracking-widest mb-2"
              style={{ color: INK }}
            >
              Attachments
              <span className="normal-case font-normal opacity-50 tracking-normal">
                {" "}
                (optional — photos of damage, screenshots, etc)
              </span>
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed px-4 py-6 text-center cursor-pointer"
              style={{
                borderColor: dragActive ? INK : "rgba(23,21,18,0.25)",
                backgroundColor: dragActive ? "rgba(245,217,73,0.25)" : "white",
              }}
            >
              <Paperclip
                size={18}
                className="mx-auto mb-2"
                style={{ color: INK, opacity: 0.5 }}
              />
              <p className="text-xs font-bold uppercase tracking-wide" style={{ color: INK }}>
                Drop files or click to browse
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => e.target.files && addFiles(e.target.files)}
              />
            </div>

            {files.length > 0 && (
              <ul className="mt-3 space-y-2">
                {files.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-xs bg-white border"
                    style={{ borderColor: "rgba(23,21,18,0.12)", color: INK }}
                  >
                    <span className="truncate pr-2">
                      {f.name}{" "}
                      <span style={{ opacity: 0.5 }}>· {formatSize(f.size)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(f.id)}
                      aria-label={`Remove ${f.name}`}
                    >
                      <X size={14} style={{ color: INK, opacity: 0.5 }} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {errors.submit && (
            <p className="text-xs mb-3" style={{ color: "#C1443B" }}>
              {errors.submit}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto rounded-full px-8 py-4 font-bold uppercase text-sm tracking-wide disabled:opacity-60"
            style={{ backgroundColor: YELLOW, color: INK }}
          >
            {submitting ? "Sending..." : "Send ticket"}
          </button>
        </form>
      </div>
    </div>
  );
}
